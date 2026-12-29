import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { shouldOffloadMock, writeToolOutputMock, saveApiConversationHistoryMock, getGlobalStateMock, webContentsSendMock } = vi.hoisted(() => ({
  webContentsSendMock: vi.fn(),
  shouldOffloadMock: vi.fn(() => false),
  writeToolOutputMock: vi.fn(async () => ({ relativePath: 'tool/out.txt', size: 128 })),
  saveApiConversationHistoryMock: vi.fn(async () => undefined),
  getGlobalStateMock: vi.fn(async (_key?: string) => undefined as unknown)
}))

vi.mock('electron', () => ({
  app: { getAppPath: () => '' },
  BrowserWindow: { fromWebContents: () => null },
  ipcMain: { handle: vi.fn(), on: vi.fn(), once: vi.fn(), removeAllListeners: vi.fn() },
  dialog: { showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })) },
  webContents: { getAllWebContents: () => [{ send: webContentsSendMock }] }
}))

vi.mock('@storage/db/chaterm.service', () => ({
  ChatermDatabaseService: { getInstance: vi.fn(async () => ({})) }
}))
vi.mock('@storage/database', () => ({ connectAssetInfo: vi.fn(async () => undefined) }))
vi.mock('../../../../ssh/agentHandle', () => ({
  remoteSshConnect: vi.fn(),
  remoteSshDisconnect: vi.fn(),
  isWakeupSession: vi.fn().mockReturnValue(false),
  openWakeupShell: vi.fn(),
  findWakeupConnectionInfoByHost: vi.fn().mockReturnValue(null)
}))
vi.mock('@integrations/remote-terminal', () => ({
  RemoteTerminalManager: class {
    disposeAll = vi.fn()
  }
}))
vi.mock('@integrations/local-terminal', () => ({
  LocalTerminalManager: class {},
  LocalCommandProcess: class {}
}))
vi.mock('@services/telemetry/TelemetryService', () => ({ telemetryService: { captureTaskFeedback: vi.fn() } }))
vi.mock('@api/index', () => ({
  ApiHandler: class {},
  buildApiHandler: vi.fn(() => ({}))
}))
vi.mock('@core/storage/disk', () => ({
  getSavedApiConversationHistory: vi.fn(async () => []),
  getChatermMessages: vi.fn(async () => []),
  saveApiConversationHistory: saveApiConversationHistoryMock,
  saveChatermMessages: vi.fn(async () => undefined),
  touchTaskUpdatedAt: vi.fn(async () => undefined)
}))
vi.mock('@core/storage/state', () => ({
  getGlobalState: getGlobalStateMock,
  getUserConfig: vi.fn(async () => ({ language: 'en-US' }))
}))
vi.mock('../../offload', () => ({
  getOffloadDir: vi.fn(() => '/tmp/offload'),
  shouldOffload: shouldOffloadMock,
  writeToolOutput: writeToolOutputMock,
  buildOffloadPreview: vi.fn((_content: string, docPath: string) => `preview of ${docPath}`)
}))

import { Task } from '../index'
import { messagesEN } from '../messages'
import { BackgroundCommandRegistry } from '../background-commands'

describe('Task tool result helpers', () => {
  let task: any

  beforeEach(() => {
    vi.clearAllMocks()
    shouldOffloadMock.mockReturnValue(false)
    writeToolOutputMock.mockResolvedValue({ relativePath: 'tool/out.txt', size: 128 })
    getGlobalStateMock.mockResolvedValue(undefined)

    task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.taskId = 'task-tool-result'
    task.pendingToolResults = []
    task.apiConversationHistory = []
    task.chatermMessages = []
    task.userMessageContent = []
    task.messages = { userProvidedFeedback: 'feedback: {feedback}' }
    task.truncateCommandOutput = vi.fn((s: string) => s.trim())
    task.responseFormatter = {
      toolError: (msg: string) => `[ERROR] ${msg}`,
      toolDenied: () => 'The user denied this operation.',
      toolResult: (msg: string) => msg,
      toolAlreadyUsed: (name: string) => `Tool [${name}] was already used.`
    }
  })

  it('pushToolResult should store inline string result and lineCount', async () => {
    await task.pushToolResult('[grep_search]', 'line1\nline2')

    expect(task.pendingToolResults).toHaveLength(1)
    expect(task.pendingToolResults[0]).toEqual(
      expect.objectContaining({
        toolDescription: '[grep_search]',
        taskId: 'task-tool-result',
        result: 'line1\nline2',
        lineCount: 2,
        docPath: undefined
      })
    )
    expect(task.didAlreadyUseTool).toBe(true)
  })

  it('pushToolResult should offload large output when shouldOffload=true', async () => {
    shouldOffloadMock.mockReturnValue(true)

    await task.pushToolResult('[read_file]', 'a very long content')

    expect(writeToolOutputMock).toHaveBeenCalledWith('task-tool-result', '[read_file]', 'a very long content')
    expect(task.pendingToolResults[0]).toEqual(
      expect.objectContaining({
        docPath: '@offload/tool/out.txt',
        size: 128,
        result: 'preview of @offload/tool/out.txt'
      })
    )
  })

  it('pushToolResult should support content block array', async () => {
    await task.pushToolResult('[tool]', [
      { type: 'text', text: 'alpha' },
      { type: 'text', text: 'beta' }
    ])

    expect(task.pendingToolResults[0].result).toBe('alpha\nbeta')
    expect(task.pendingToolResults[0].lineCount).toBe(2)
  })

  it('clearEphemeralToolResults should replace ephemeral content and persist', async () => {
    task.apiConversationHistory = [
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            content: JSON.stringify({
              toolName: 'read_file',
              toolDescription: '[read_file]',
              taskId: 'task-tool-result',
              timestamp: 1,
              ephemeral: true,
              result: 'secret'
            })
          }
        ]
      }
    ]

    await task.clearEphemeralToolResults()

    const updated = JSON.parse(task.apiConversationHistory[0].content[0].content)
    expect(updated.result).toBe('(expired)')
    expect(saveApiConversationHistoryMock).toHaveBeenCalledWith('task-tool-result', task.apiConversationHistory)
  })

  it('askApproval should mark didRejectTool and keep user feedback when denied', async () => {
    task.ask = vi.fn().mockResolvedValue({
      response: 'noButtonClicked',
      text: 'deny reason',
      contentParts: [{ type: 'text', text: 'deny' }]
    })
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)
    task.pushAdditionalToolFeedback = vi.fn().mockResolvedValue(undefined)
    task.saveUserMessage = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)

    const approved = await task.askApproval('[execute_command]', 'command', 'ls')

    expect(approved).toBe(false)
    expect(task.didRejectTool).toBe(true)
    expect(task.pushToolResult).toHaveBeenCalledTimes(1)
    expect(task.pushAdditionalToolFeedback).toHaveBeenCalledWith('deny reason')
    expect(task.saveUserMessage).toHaveBeenCalledWith('deny reason', [{ type: 'text', text: 'deny' }])
    expect(task.saveCheckpoint).toHaveBeenCalledTimes(1)
  })

  it('askApproval should enable readOnly auto-approve when requested', async () => {
    task.ask = vi.fn().mockResolvedValue({
      response: 'autoApproveReadOnlyClicked',
      text: 'continue',
      contentParts: [{ type: 'text', text: 'continue' }]
    })
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)
    task.pushAdditionalToolFeedback = vi.fn().mockResolvedValue(undefined)
    task.saveUserMessage = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)

    const approved = await task.askApproval('[read_file]', 'command', 'cat')

    expect(approved).toBe(true)
    expect(task.readOnlyCommandsAutoApproved).toBe(true)
    expect(task.pushToolResult).not.toHaveBeenCalled()
    expect(task.pushAdditionalToolFeedback).toHaveBeenCalledWith('continue')
    expect(task.saveUserMessage).toHaveBeenCalledWith('continue', [{ type: 'text', text: 'continue' }])
  })

  it('askApproval should convert command tool results into structured tool_result payloads', async () => {
    task.ask = vi.fn().mockResolvedValue({
      response: 'yesButtonClicked',
      text: 'Terminal output:\n```\nls output\n```',
      toolResult: {
        output: 'ls output',
        toolName: 'execute_command'
      }
    })
    task.hosts = [{ host: '10.0.0.8', uuid: 'host-1', connection: 'ssh' }]
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)
    task.pushAdditionalToolFeedback = vi.fn().mockResolvedValue(undefined)
    task.saveUserMessage = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)

    const approved = await task.askApproval('[execute_command]', 'command', 'ls')

    expect(approved).toBe(true)
    expect(task.pushToolResult).toHaveBeenCalledWith(
      '[execute_command]',
      'ls output',
      expect.objectContaining({
        toolName: 'execute_command',
        hosts: task.hosts,
        isError: undefined
      })
    )
    expect(task.pushAdditionalToolFeedback).not.toHaveBeenCalled()
    expect(task.saveUserMessage).toHaveBeenCalledWith('ls output', undefined, 'command_output')
    expect(task.saveCheckpoint).toHaveBeenCalledTimes(1)
  })

  it.each([
    { mode: 'agent', nextMode: 'cmd', expectedCount: 1 },
    { mode: 'cmd', nextMode: 'agent', expectedCount: 0 }
  ])('counts an approved command using its original $mode mode', async ({ mode, nextMode, expectedCount }) => {
    getGlobalStateMock.mockResolvedValue({ mode })
    task.ask = vi.fn(async () => {
      getGlobalStateMock.mockResolvedValue({ mode: nextMode })
      return {
        response: 'yesButtonClicked',
        toolResult: { output: 'uptime output', toolName: 'execute_command' }
      }
    })
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)
    task.saveUserMessage = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)
    task.captureTargetConnectionUsageIfNeeded = vi.fn()
    task.captureExecuteCommandUsage = vi.fn()

    await expect(task.askApproval('[execute_command]', 'command', 'uptime', { command: 'uptime', toolName: 'execute_command' })).resolves.toBe(true)
    expect(task.captureExecuteCommandUsage).toHaveBeenCalledTimes(expectedCount)
  })

  it('askApproval should enqueue command tool results for tool_result persistence', async () => {
    task.ask = vi.fn().mockResolvedValue({
      response: 'yesButtonClicked',
      toolResult: {
        output: 'ls output',
        toolName: 'execute_command'
      }
    })
    task.hosts = [{ host: '10.0.0.8', uuid: 'host-1', connection: 'ssh' }]
    task.addToApiConversationHistory = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)

    const approved = await task.askApproval('[execute_command]', 'command', 'ls')

    expect(approved).toBe(true)
    expect(task.pendingToolResults).toHaveLength(1)
    expect(task.pendingToolResults[0]).toEqual(
      expect.objectContaining({
        toolName: 'execute_command',
        toolDescription: '[execute_command]',
        hosts: task.hosts,
        result: 'ls output'
      })
    )
    expect(task.chatermMessages[0]).toEqual(
      expect.objectContaining({
        type: 'say',
        say: 'command_output',
        text: 'ls output',
        hosts: task.hosts
      })
    )

    await task.flushPendingToolResults()

    expect(task.addToApiConversationHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'user',
        content: [
          expect.objectContaining({
            type: 'tool_result'
          })
        ]
      })
    )
    expect(task.pendingToolResults).toHaveLength(0)
  })

  it('handleToolError should short-circuit when task is abandoned', async () => {
    task.abandoned = true
    task.say = vi.fn().mockResolvedValue(undefined)
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)

    await task.handleToolError('[tool]', 'reading file', new Error('boom'))

    expect(task.say).not.toHaveBeenCalled()
    expect(task.pushToolResult).not.toHaveBeenCalled()
  })

  it('handleToolError should emit say and push tool error when active', async () => {
    task.abandoned = false
    task.say = vi.fn().mockResolvedValue(undefined)
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)

    await task.handleToolError('[tool]', 'reading file', new Error('boom'))

    expect(task.say).toHaveBeenCalledTimes(1)
    expect(task.say.mock.calls[0][0]).toBe('error')
    expect(task.say.mock.calls[0][1]).toContain('Error reading file')
    expect(task.pushToolResult).toHaveBeenCalledTimes(1)
  })

  it('normalizeToolResultsForApi should flatten structured tool_result block', () => {
    const normalized = task.normalizeToolResultsForApi([
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            content: JSON.stringify({
              toolDescription: '[grep_search]',
              toolName: 'grep_search',
              ip: '10.0.0.8',
              size: 222,
              lineCount: 3,
              isError: false,
              result: 'match lines'
            })
          }
        ]
      }
    ])

    const text = (normalized[0].content[0] as any).text
    expect((normalized[0].content[0] as any).type).toBe('text')
    expect(text).toContain('Tool [grep_search]')
    expect(text).toContain('on 10.0.0.8')
    expect(text).toContain('completed successfully')
    expect(text).toContain('result: match lines')
  })

  it('normalizeToolResultsForApi should return empty text when tool_result is invalid json', () => {
    const normalized = task.normalizeToolResultsForApi([
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            content: 'not-json'
          }
        ]
      }
    ])

    expect((normalized[0].content[0] as any).type).toBe('text')
    expect((normalized[0].content[0] as any).text).toBe('')
  })

  it('mergeConsecutiveSameRoleMessages should fold same-role runs into one message', () => {
    const history = [
      { role: 'user', content: 'task' },
      { role: 'assistant', content: [{ type: 'text', text: 'running' }] },
      { role: 'user', content: [{ type: 'text', text: 'tool result 1' }] },
      { role: 'user', content: [{ type: 'text', text: 'tool result 2' }] },
      { role: 'user', content: 'reminder' },
      { role: 'assistant', content: 'partial' },
      { role: 'assistant', content: [{ type: 'text', text: '[interrupted]' }] }
    ]
    const snapshot = structuredClone(history)

    const merged = task.mergeConsecutiveSameRoleMessages(history)

    expect(merged).toEqual([
      { role: 'user', content: 'task' },
      { role: 'assistant', content: [{ type: 'text', text: 'running' }] },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'tool result 1' },
          { type: 'text', text: 'tool result 2' },
          { type: 'text', text: 'reminder' }
        ]
      },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'partial' },
          { type: 'text', text: '[interrupted]' }
        ]
      }
    ])
    expect(history).toEqual(snapshot)
  })

  it('attemptApiRequest should send strictly alternating roles', async () => {
    const createMessage = vi.fn(async function* () {
      yield { type: 'text', text: 'done' }
    })
    task.api = { createMessage, getModel: () => ({ id: 'm', info: { contextWindow: 200000 } }) }
    task.buildSystemPrompt = vi.fn(async () => 'system')
    task.getUserLocale = vi.fn(async () => 'en-US')
    task.conversationHistoryDeletedRange = undefined
    task.contextManager = {
      setLanguage: vi.fn(),
      needsTruncation: vi.fn(() => false),
      getNewContextMessagesAndMetadata: vi.fn(async (history: unknown[]) => ({
        truncatedConversationHistory: history,
        updatedConversationHistoryDeletedRange: false
      }))
    }
    task.apiConversationHistory = [
      { role: 'user', content: [{ type: 'text', text: 'task' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'running' }] },
      { role: 'user', content: [{ type: 'tool_result', content: JSON.stringify({ toolName: 'execute_command', result: 'ok' }) }] },
      { role: 'user', content: [{ type: 'text', text: 'environment' }] }
    ]

    for await (const _chunk of task.attemptApiRequest(-1)) {
      // drain the stream
    }

    const sent = (createMessage.mock.calls[0] as unknown[])[1] as Array<{ role: string; content: unknown[] }>
    expect(sent.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(sent[2].content).toHaveLength(2)
  })

  it('attemptApiRequest should send nothing when the task is stopped during context management', async () => {
    const createMessage = vi.fn(async function* () {
      yield { type: 'text', text: 'done' }
    })
    task.api = { createMessage, getModel: () => ({ id: 'm', info: { contextWindow: 200000 } }) }
    task.buildSystemPrompt = vi.fn(async () => 'system')
    task.getUserLocale = vi.fn(async () => 'en-US')
    task.conversationHistoryDeletedRange = undefined
    task.apiConversationHistory = [{ role: 'user', content: [{ type: 'text', text: 'task' }] }]
    task.abort = false
    task.contextManager = {
      setLanguage: vi.fn(),
      needsTruncation: vi.fn(() => false),
      getNewContextMessagesAndMetadata: vi.fn(async (history: unknown[], ...rest: unknown[]) => {
        // The task passes a cancellation probe that reflects its abort flag.
        const shouldCancel = rest[5] as () => boolean
        expect(shouldCancel()).toBe(false)
        task.abort = true
        expect(shouldCancel()).toBe(true)
        return { truncatedConversationHistory: history, updatedConversationHistoryDeletedRange: false }
      })
    }

    const chunks: unknown[] = []
    for await (const chunk of task.attemptApiRequest(-1)) {
      chunks.push(chunk)
    }

    expect(chunks).toEqual([])
    expect(createMessage).not.toHaveBeenCalled()
  })

  describe('handleWriteToFileToolUse change tracking', () => {
    const lastFileChange = () => {
      const call = task.say.mock.calls.find((c: unknown[]) => c[0] === 'file_changed')
      return JSON.parse(call[1])
    }

    beforeEach(() => {
      task.say = vi.fn().mockResolvedValue(undefined)
      task.pushToolResult = vi.fn().mockResolvedValue(undefined)
      task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)
      task.handleToolError = vi.fn().mockResolvedValue(undefined)
      task.abort = false
    })

    it('reports the diff against the previous content of a remote file and keeps a backup for undo', async () => {
      task.executeCommandInRemoteServer = vi
        .fn()
        .mockResolvedValueOnce('CHATERM_FILE_OK\nport=80\n')
        .mockResolvedValueOnce('CHATERM_BACKUP_SAVED')
        .mockResolvedValueOnce('')
        .mockResolvedValueOnce('CHATERM_SUM 123 10')

      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/app.conf', content: 'port=8080\n', ip: '10.0.0.1' } })

      expect(task.executeCommandInRemoteServer).toHaveBeenCalledTimes(4)
      const change = lastFileChange()
      expect(change).toMatchObject({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false, added: 1, removed: 1 })
      expect(change.backup).toMatchObject({ existed: true, checksum: '123 10' })
      expect(task.executeCommandInRemoteServer.mock.calls[1][0]).toContain(change.backup.id)
      expect(task.handleToolError).not.toHaveBeenCalled()
    })

    it('still writes the remote file when the previous content cannot be read or saved', async () => {
      task.executeCommandInRemoteServer = vi.fn().mockRejectedValueOnce(new Error('read failed')).mockResolvedValue('')

      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/app.conf', content: 'port=8080\n', ip: '10.0.0.1' } })

      // read, backup, write. No checksum is taken because there is no backup to undo with.
      expect(task.executeCommandInRemoteServer).toHaveBeenCalledTimes(3)
      expect(lastFileChange()).toEqual({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false })
    })

    it('offers no undo when the written file cannot be checksummed', async () => {
      task.executeCommandInRemoteServer = vi
        .fn()
        .mockResolvedValueOnce('CHATERM_FILE_MISSING')
        .mockResolvedValueOnce('CHATERM_BACKUP_NEW')
        .mockResolvedValue('')

      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/app.conf', content: 'x\n', ip: '10.0.0.1' } })

      expect(task.executeCommandInRemoteServer).toHaveBeenCalledTimes(4)
      expect(lastFileChange().backup).toBeUndefined()
    })

    it('does not write when the task was aborted during the read', async () => {
      task.executeCommandInRemoteServer = vi.fn(async () => {
        task.abort = true
        throw new Error('Chaterm instance aborted')
      })

      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/app.conf', content: 'x', ip: '10.0.0.1' } })

      expect(task.executeCommandInRemoteServer).toHaveBeenCalledTimes(1)
      expect(task.handleToolError).toHaveBeenCalledTimes(1)
    })

    it('marks a local file that did not exist as new', async () => {
      const workspace = await mkdtemp(join(tmpdir(), 'chaterm-write-'))
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(workspace)
      task.getFileBackupDir = () => join(workspace, '.backups')
      try {
        await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: 'notes.txt', content: 'one\ntwo\n' } })
        expect(lastFileChange()).toMatchObject({ path: 'notes.txt', isNew: true, added: 2, removed: 0, backup: { existed: false } })

        task.say.mockClear()
        await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: 'notes.txt', content: 'one\n' } })
        expect(lastFileChange()).toMatchObject({ isNew: false, added: 0, removed: 1, backup: { existed: true } })
      } finally {
        cwd.mockRestore()
        await rm(workspace, { recursive: true, force: true })
      }
    })

    it('still writes a local file when its previous version cannot be saved', async () => {
      const workspace = await mkdtemp(join(tmpdir(), 'chaterm-write-'))
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(workspace)
      // A file where the backup directory should be makes the backup fail.
      await writeFile(join(workspace, 'blocked'), '')
      task.getFileBackupDir = () => join(workspace, 'blocked')
      try {
        await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: 'notes.txt', content: 'one\n' } })
        expect(lastFileChange().backup).toBeUndefined()
        expect(await readFile(join(workspace, 'notes.txt'), 'utf-8')).toBe('one\n')
      } finally {
        cwd.mockRestore()
        await rm(workspace, { recursive: true, force: true })
      }
    })
  })

  describe('revertFileChange', () => {
    const backup = { id: '123e4567-e89b-12d3-a456-426614174000', existed: true, checksum: '123 10' }
    const fileChanged = (change: Record<string, unknown>) => ({ ts: 42, type: 'say', say: 'file_changed', text: JSON.stringify(change) })
    const posted = () => task.postMessageToWebview.mock.calls.at(-1)[0]

    beforeEach(() => {
      task.isStreaming = false
      task.messages = messagesEN
      task.postMessageToWebview = vi.fn().mockResolvedValue(undefined)
      task.saveChatermMessagesAndUpdateHistory = vi.fn().mockResolvedValue(undefined)
      task.addToApiConversationHistory = vi.fn().mockResolvedValue(undefined)
      task.executeCommandInRemoteServer = vi.fn().mockResolvedValue('CHATERM_REVERT_OK')
      task.chatermMessages = [fileChanged({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false, backup })]
    })

    it('restores a remote file, marks the change reverted and tells the model', async () => {
      await task.revertFileChange(42)

      const [command, host] = task.executeCommandInRemoteServer.mock.calls[0]
      expect(command).toContain(backup.id)
      expect(host).toBe('10.0.0.1')
      expect(JSON.parse(task.chatermMessages[0].text).reverted).toBe(true)
      expect(task.saveChatermMessagesAndUpdateHistory).toHaveBeenCalledTimes(1)
      expect(task.addToApiConversationHistory.mock.calls[0][0].content[0].text).toContain('/etc/app.conf on 10.0.0.1')
      expect(posted()).toEqual({ type: 'fileChangeReverted', messageTs: 42, text: task.chatermMessages[0].text })
    })

    it.each([
      ['CHATERM_REVERT_CONFLICT', 'conflict'],
      ['bash: cksum: command not found', 'failed']
    ])('leaves the change alone when the host answers %j', async (output, error) => {
      task.executeCommandInRemoteServer.mockResolvedValue(output)

      await task.revertFileChange(42)

      expect(posted()).toEqual({ type: 'fileChangeReverted', messageTs: 42, error })
      expect(JSON.parse(task.chatermMessages[0].text).reverted).toBeUndefined()
      expect(task.addToApiConversationHistory).not.toHaveBeenCalled()
    })

    it('reports a failure when the host cannot be reached', async () => {
      task.executeCommandInRemoteServer.mockRejectedValue(new Error('Failed to connect to terminal'))

      await task.revertFileChange(42)

      expect(posted().error).toBe('failed')
    })

    it('never runs a command for a backup description that is not shell safe', async () => {
      task.chatermMessages = [fileChanged({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false, backup: { ...backup, id: 'x; rm -rf /' } })]

      await task.revertFileChange(42)

      expect(task.executeCommandInRemoteServer).not.toHaveBeenCalled()
      expect(posted().error).toBe('failed')
    })

    it('waits for the agent to stop streaming', async () => {
      task.isStreaming = true

      await task.revertFileChange(42)

      expect(task.executeCommandInRemoteServer).not.toHaveBeenCalled()
      expect(posted().error).toBe('busy')
    })

    it.each([
      ['an unknown message', []],
      ['a change without a backup', [fileChanged({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false })]],
      ['a change that was already reverted', [fileChanged({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false, backup, reverted: true })]],
      ['a malformed payload', [{ ts: 42, type: 'say', say: 'file_changed', text: '{' }]]
    ])('has nothing to undo for %s', async (_name, messages) => {
      task.chatermMessages = messages

      await task.revertFileChange(42)

      expect(task.executeCommandInRemoteServer).not.toHaveBeenCalled()
      expect(posted().error).toBe('unavailable')
    })

    it('restores a local file from the backup directory', async () => {
      const workspace = await mkdtemp(join(tmpdir(), 'chaterm-revert-'))
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(workspace)
      task.getFileBackupDir = () => join(workspace, '.backups')
      task.say = vi.fn().mockResolvedValue(undefined)
      task.pushToolResult = vi.fn().mockResolvedValue(undefined)
      task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)
      try {
        await writeFile(join(workspace, 'notes.txt'), 'old\n')
        await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: 'notes.txt', content: 'new\n' } })
        const written = task.say.mock.calls.find((c: unknown[]) => c[0] === 'file_changed')[1]
        task.chatermMessages = [{ ts: 42, type: 'say', say: 'file_changed', text: written }]

        await task.revertFileChange(42)

        expect(await readFile(join(workspace, 'notes.txt'), 'utf-8')).toBe('old\n')
        expect(posted().error).toBeUndefined()
        expect(task.addToApiConversationHistory.mock.calls[0][0].content[0].text).toContain('notes.txt on localhost')
      } finally {
        cwd.mockRestore()
        await rm(workspace, { recursive: true, force: true })
      }
    })
  })

  it('getToolDescription should format known and unknown tool names', () => {
    expect(task.getToolDescription({ name: 'execute_command', params: { command: 'ls -al' } })).toBe("[execute_command 'ls -al']")
    expect(task.getToolDescription({ name: 'use_mcp_tool', params: { server_name: 's1', tool_name: 't1' } })).toBe('[use_mcp_tool - s1/t1]')
    expect(task.getToolDescription({ name: 'unknown_tool', params: {} })).toBe('[unknown_tool]')
  })

  it('isLocalHost should recognize localhost variations', () => {
    expect(task.isLocalHost('127.0.0.1')).toBe(true)
    expect(task.isLocalHost('localhost')).toBe(true)
    expect(task.isLocalHost('::1')).toBe(true)
    expect(task.isLocalHost('10.0.0.1')).toBe(false)
  })

  it('removeClosingTag should strip trailing partial XML-like marker', () => {
    const output = task.removeClosingTag(true, 'command', 'ls -al </com')
    expect(output).toBe('ls -al')
  })

  it('removeClosingTag should return original text when not partial', () => {
    expect(task.removeClosingTag(false, 'command', 'ls </com')).toBe('ls </com')
  })

  it('executeLocalCommandTool should filter returned model result without changing displayed command output', async () => {
    const commandProcess = new EventEmitter() as EventEmitter & {
      stdin: null
      kill: ReturnType<typeof vi.fn>
    }
    commandProcess.stdin = null
    commandProcess.kill = vi.fn()

    task.messages = {
      ...task.messages,
      commandExecutedOutput: 'Command executed.',
      commandStillRunning: 'Command is still running.',
      commandHereIsOutput: '\nOutput so far:\n',
      commandUpdateFuture: '\nFuture output will be shown here.'
    }
    task.buildHostInfo = vi.fn(() => ({ host: '127.0.0.1', uuid: 'localhost', connection: 'localhost' }))
    task.localTerminalManager = {
      createTerminal: vi.fn(async () => ({ id: 1 })),
      runCommand: vi.fn(() => {
        setTimeout(() => {
          commandProcess.emit('line', 'raw command output\n')
          commandProcess.emit('completed', { code: 0, output: 'raw command output\n' })
        }, 0)
        return commandProcess
      })
    }
    task.rtkOutputFilterService = {
      filterOutput: vi.fn(async () => ({
        output: 'filtered command output\n',
        applied: true
      }))
    }

    const sayCalls: Array<{ type: string; text?: string; partial?: boolean }> = []
    task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
      sayCalls.push({ type, text, partial })
      task.chatermMessages.push({
        ts: Date.now() + sayCalls.length,
        type: 'say',
        say: type,
        text,
        partial
      })
    })

    const response = await task.executeLocalCommandTool('rg main src')

    expect(task.rtkOutputFilterService.filterOutput).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'rg main src',
        output: 'raw command output\n'
      })
    )
    expect(response).toContain('filtered command output')
    expect(response).not.toContain('raw command output')
    expect(sayCalls.filter((call) => call.type === 'command_output').map((call) => call.text)).toEqual([
      '',
      'raw command output\n',
      'raw command output\n'
    ])
  })

  it('executeLocalCommandTool should open the output block first and record the run time even without output', async () => {
    const commandProcess = new EventEmitter() as EventEmitter & { stdin: null; kill: ReturnType<typeof vi.fn> }
    commandProcess.stdin = null
    commandProcess.kill = vi.fn()

    task.messages = { ...task.messages, commandExecutedOutput: 'Command executed.' }
    task.buildHostInfo = vi.fn(() => ({ hostId: '127.0.0.1', hostName: '127.0.0.1' }))
    const order: string[] = []
    task.localTerminalManager = {
      createTerminal: vi.fn(async () => ({ id: 1 })),
      runCommand: vi.fn(() => {
        order.push('run')
        setTimeout(() => commandProcess.emit('completed', { code: 0, output: '' }), 1200)
        return commandProcess
      })
    }

    const sayCalls: Array<{ type: string; text?: string; partial?: boolean }> = []
    task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
      order.push(`say:${partial}`)
      sayCalls.push({ type, text, partial })
      task.chatermMessages.push({ ts: Date.now(), type: 'say', say: type, text, partial })
    })

    await task.executeLocalCommandTool('sleep 1')

    expect(order.slice(0, 2)).toEqual(['say:true', 'run'])
    expect(sayCalls.at(-1)).toEqual({ type: 'command_output', text: '', partial: false })
    // The real say updates the last command_output in place; this mock appends, so look up the timed one
    const timed = task.chatermMessages.filter((m: { commandDurationMs?: number }) => m.commandDurationMs !== undefined)
    expect(timed).toHaveLength(1)
    expect(timed[0].say).toBe('command_output')
    expect(timed[0].commandDurationMs).toBeGreaterThanOrEqual(1000)
    expect(timed[0].commandDurationMs).toBeLessThan(3000)
  })

  it('executeCommandTool should time a remote command from the opened output block', async () => {
    const remoteProcess = Object.assign(new EventEmitter(), {
      then: (resolve: () => void) =>
        setTimeout(() => {
          remoteProcess.emit('completed')
          resolve()
        }, 1200)
    })
    task.messages = { ...task.messages, commandExecutedOutput: 'Command executed.' }
    task.buildHostInfo = vi.fn(() => ({ hostId: '10.0.0.1', hostName: '10.0.0.1' }))
    task.connectTerminal = vi.fn(async () => ({ terminal: { show: vi.fn() } }))
    task.getUserLocale = vi.fn(async () => 'en-US')
    task.createInteractionLlmCaller = vi.fn(() => undefined)
    task.remoteTerminalManager = { runCommand: vi.fn(() => remoteProcess) }

    const sayCalls: Array<{ text?: string; partial?: boolean }> = []
    task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
      sayCalls.push({ text, partial })
      task.chatermMessages.push({ ts: Date.now(), type: 'say', say: type, text, partial })
    })

    await task.executeCommandTool('sleep 1', '10.0.0.1')

    expect(sayCalls).toEqual([
      { text: '', partial: true },
      { text: '', partial: false }
    ])
    expect(task.say.mock.invocationCallOrder[0]).toBeLessThan(task.remoteTerminalManager.runCommand.mock.invocationCallOrder[0])
    expect(task.chatermMessages[0].commandDurationMs).toBeGreaterThanOrEqual(1000)
  })

  describe('command moved to the background', () => {
    const backgroundLabels = {
      running: 'still running',
      finished: 'finished',
      stopped: 'stopped by the user',
      omitted: 'omitted {{count}}',
      noNewOutput: '(no new output)'
    }

    // A remote command that never finishes on its own; `settle` ends it the way the real process promise would
    const startBackgroundableCommand = () => {
      let settle: { resolve: () => void; reject: (error: Error) => void } | undefined
      const done = new Promise<void>((resolve, reject) => {
        settle = { resolve, reject }
      })
      const remoteProcess = Object.assign(new EventEmitter(), {
        then: done.then.bind(done),
        catch: done.catch.bind(done),
        stopBackground: vi.fn()
      })
      task.messages = { ...messagesEN }
      task.buildHostInfo = vi.fn(() => ({ hostId: '10.0.0.1', hostName: '10.0.0.1' }))
      task.connectTerminal = vi.fn(async () => ({ terminal: { show: vi.fn() } }))
      task.getUserLocale = vi.fn(async () => 'en-US')
      task.createInteractionLlmCaller = vi.fn(() => undefined)
      task.remoteTerminalManager = { runCommand: vi.fn(() => remoteProcess) }
      task.backgroundCommands = new BackgroundCommandRegistry()
      task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
        task.chatermMessages.push({ ts: Date.now(), type: 'say', say: type, text, partial })
      })
      return { remoteProcess, settle: settle! }
    }

    const moveToBackground = async (remoteProcess: EventEmitter) => {
      const pending = task.executeCommandTool('tail -f app.log', '10.0.0.1')
      await vi.waitFor(() => expect(task.currentRunningProcess).toBe(remoteProcess))
      remoteProcess.emit('line', 'first line')
      remoteProcess.emit('backgrounded')
      return (await pending) as string
    }

    it('returns the output so far and keeps collecting later output for the model', async () => {
      const { remoteProcess, settle } = startBackgroundableCommand()

      const result = await moveToBackground(remoteProcess)

      expect(result).toBe(`${messagesEN.commandMovedToBackground}${messagesEN.commandHereIsOutput}first line`)
      expect(task.currentRunningProcess).toBeNull()
      expect(task.chatermMessages.at(-1)).toEqual(expect.objectContaining({ say: 'command_output', text: 'first line\n', partial: false }))

      // Later output is no longer shown in the chat; it waits for the next report to the model
      const sayCount = task.say.mock.calls.length
      remoteProcess.emit('line', 'second line')
      expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `tail -f app.log` (10.0.0.1): still running\nsecond line')

      remoteProcess.emit('line', 'last line')
      remoteProcess.emit('completed')
      settle.resolve()
      await new Promise((resolve) => setTimeout(resolve, 150))

      expect(task.say.mock.calls.length).toBe(sayCount)
      expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `tail -f app.log` (10.0.0.1): finished\nlast line')
      expect(task.backgroundCommands.size).toBe(0)
    })

    it('reports input requested by a background SSH channel only once', async () => {
      const { remoteProcess, settle } = startBackgroundableCommand()
      task.postMessageToWebview = vi.fn()
      await moveToBackground(remoteProcess)
      remoteProcess.emit('background-input-required')
      remoteProcess.emit('completed')
      settle.resolve()
      expect(remoteProcess.stopBackground).toHaveBeenCalledOnce()
      expect(task.backgroundCommands.report(backgroundLabels)).toContain(messagesEN.backgroundCommandNeedsInput)
      expect(task.postMessageToWebview).toHaveBeenCalledOnce()
    })

    it('does not clear the command that runs next when the background command finishes', async () => {
      const { remoteProcess, settle } = startBackgroundableCommand()
      await moveToBackground(remoteProcess)

      const nextProcess = { id: 'next' }
      task.currentRunningProcess = nextProcess
      remoteProcess.emit('completed')
      settle.resolve()

      expect(task.currentRunningProcess).toBe(nextProcess)
    })

    it('marks the background command as ended when it fails later', async () => {
      const { remoteProcess, settle } = startBackgroundableCommand()
      await moveToBackground(remoteProcess)

      settle.reject(new Error('channel closed'))
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `tail -f app.log` (10.0.0.1): finished\n(no new output)')
    })

    describe('local command', () => {
      const startLocalCommand = (command = 'npm run dev') => {
        const localProcess = Object.assign(new EventEmitter(), {
          stdin: { write: vi.fn() } as { write: (input: string) => void } | null,
          sendInput: vi.fn(async (input: string, _type?: string) => {
            if (!localProcess.stdin) return { success: false, code: 'not-writable' }
            localProcess.stdin.write(input)
            return { success: true }
          }),
          kill: vi.fn()
        })
        task.messages = { ...messagesEN }
        task.buildHostInfo = vi.fn(() => ({ hostId: '127.0.0.1', hostName: '127.0.0.1' }))
        task.localTerminalManager = { createTerminal: vi.fn(async () => ({ id: 1 })), runCommand: vi.fn(() => localProcess) }
        task.backgroundCommands = new BackgroundCommandRegistry()
        task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
          task.chatermMessages.push({ ts: Date.now(), type: 'say', say: type, text, partial })
        })
        const pending = task.executeLocalCommandTool(command) as Promise<string>
        return { localProcess, pending }
      }

      // The context registered for the running command, through which the renderer acts on it
      const commandContext = async () => {
        await vi.waitFor(() => expect(webContentsSendMock).toHaveBeenCalledWith('command-activity', expect.objectContaining({ running: true })))
        const { commandId } = webContentsSendMock.mock.calls.find(([channel]) => channel === 'command-activity')![1]
        return { commandId, context: Task.getCommandContext(commandId)! }
      }

      it('shows the command as running and able to go to the background, until it finishes', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { commandId, context } = await commandContext()

        expect(webContentsSendMock).toHaveBeenLastCalledWith('command-activity', {
          commandId,
          taskId: 'task-tool-result',
          startedAt: expect.any(Number),
          lastOutputAt: null,
          canBackground: true,
          running: true
        })

        await expect(context.sendInput('y\n')).resolves.toEqual({ success: true })
        expect(localProcess.stdin!.write).toHaveBeenCalledWith('y\n')
        localProcess.stdin = null
        await expect(context.sendInput('y\n')).resolves.toEqual(expect.objectContaining({ success: false, code: 'not-writable' }))

        expect(context.cancel!()).toEqual({ success: true })
        expect(localProcess.kill).toHaveBeenCalledTimes(1)

        localProcess.emit('line', 'ready\n')
        localProcess.emit('completed', { code: 0, output: 'ready\n' })

        expect(await pending).toBe('Command executed.\nOutput:\nready\n')
        expect(Task.getCommandContext(commandId)).toBeUndefined()
        expect(webContentsSendMock).toHaveBeenLastCalledWith('command-activity', expect.objectContaining({ commandId, running: false }))
        expect(task.backgroundCommands.size).toBe(0)
      })

      it('uses automatic PTY selection for attended commands', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { commandId } = await commandContext()

        expect(task.localTerminalManager.runCommand).toHaveBeenCalledWith(expect.anything(), 'npm run dev', undefined, { mode: 'auto' })

        localProcess.emit('completed', { code: 0, output: '' })
        await pending
        expect(commandId).toBeTruthy()
      })

      it('detects a sudo password prompt and routes the dialog input to the command', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { commandId, context } = await commandContext()

        localProcess.emit('line', '[sudo] password for testuser:')

        await vi.waitFor(() =>
          expect(webContentsSendMock).toHaveBeenCalledWith(
            'interaction-needed',
            expect.objectContaining({ commandId, taskId: 'task-tool-result', interactionType: 'password' })
          )
        )
        expect(context.onInteractionSubmitted).toBeTypeOf('function')
        expect(context.onResume).toBeTypeOf('function')

        await expect(context.sendInput('secret\n')).resolves.toEqual({ success: true })
        expect(localProcess.sendInput).toHaveBeenCalledWith('secret\n', 'password')
        expect(localProcess.stdin!.write).toHaveBeenCalledWith('secret\n')

        localProcess.emit('completed', { code: 0, output: '[sudo] password for testuser:' })
        expect(await pending).toContain('[sudo] password for testuser:')
        expect(Task.getCommandContext(commandId)).toBeUndefined()
        expect(webContentsSendMock).toHaveBeenCalledWith('interaction-closed', { commandId })
      })

      it('redacts echoes before updating chat or producing the tool result', async () => {
        const { LocalTerminalManager } = await vi.importActual<typeof import('@integrations/local-terminal')>('@integrations/local-terminal')
        const manager = new LocalTerminalManager()
        const terminal = await manager.createTerminal(process.platform === 'win32' ? 'cmd.exe' : '/bin/sh')
        const secret = 'fixture$pass.987'
        // Keep inline JavaScript and quoted paths out of cmd.exe while exercising a real child process.
        const runCommand: typeof manager.runCommand = (info, command, _cwd, options) =>
          manager.runCommand(info, command, join(import.meta.dirname, '__fixtures__'), options)
        task.localTerminalManager = { createTerminal: async () => terminal, runCommand }
        task.messages = messagesEN
        task.buildHostInfo = vi.fn(() => ({ hostId: '127.0.0.1' }))
        task.say = vi.fn(async (type: string, text: string, partial: boolean) => {
          task.chatermMessages.push({ type: 'say', say: type, text, partial })
        })
        task.filterCommandOutputForModel = vi.fn(async (_command, output) => output)
        const pending = task.executeLocalCommandTool('node echo-input.mjs')
        try {
          const { context } = await commandContext()
          const [channel, payload] = await vi.waitUntil(
            () => webContentsSendMock.mock.calls.find(([name]) => name === 'interaction-needed' || name === 'interaction-closed'),
            { timeout: 3000 }
          )
          expect(channel, 'The echo fixture exited before requesting input').toBe('interaction-needed')
          expect(payload.interactionType).toBe('password')
          await expect(context.sendInput(secret + '\n', 'password')).resolves.toEqual({ success: true })
          context.onInteractionSubmitted?.('password')
          context.onResume?.()
          const result = await pending
          expect(result).toContain('***')
          expect(
            JSON.stringify([
              result,
              task.chatermMessages,
              task.say.mock.calls,
              task.filterCommandOutputForModel.mock.calls,
              webContentsSendMock.mock.calls
            ])
          ).not.toContain(secret)
        } finally {
          task.currentRunningProcess?.kill()
          manager.closeTerminal(terminal.id)
        }
      })

      it('closes the output on forced termination without waiting for exit or reopening it on late data', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { context } = await commandContext()
        localProcess.emit('line', 'partial')
        context.forceTerminate!()
        await expect(pending).resolves.toContain('aborted')
        expect(task.chatermMessages.at(-1)).toMatchObject({ text: 'partial', partial: false })
        expect(task.chatermMessages.at(-2).commandDurationMs).toEqual(expect.any(Number))
        localProcess.emit('line', 'late')
        localProcess.emit('completed')
        expect(task.say.mock.calls.filter((args: unknown[]) => args[2] === false)).toHaveLength(1)
      })

      it('persists the final state on a full abort when say can no longer be used', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { context } = await commandContext()
        task.saveChatermMessagesAndUpdateHistory = vi.fn()
        task.postMessageToWebview = vi.fn()
        localProcess.emit('line', 'last chunk')
        task.abort = true
        context.forceTerminate!()
        await pending
        localProcess.emit('completed')
        expect(task.chatermMessages.at(-1)).toMatchObject({ text: 'last chunk', partial: false, commandDurationMs: expect.any(Number) })
        expect(task.saveChatermMessagesAndUpdateHistory).toHaveBeenCalledOnce()
        expect(task.postMessageToWebview).toHaveBeenCalledWith(expect.objectContaining({ type: 'partialMessage' }))
      })

      it('keeps an outstanding password prompt in the foreground', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { context, commandId } = await commandContext()
        localProcess.emit('line', '[sudo] password for testuser: ')
        expect(context.background!().success).toBe(false)
        expect(Task.getCommandContext(commandId)).toBe(context)
        localProcess.emit('completed')
        await pending
      })

      it('stops and reports a split prompt immediately after backgrounding, without interrupting the next command', async () => {
        const { localProcess, pending } = startLocalCommand()
        task.postMessageToWebview = vi.fn()
        const { context } = await commandContext()
        context.background!()
        localProcess.emit('line', 'Pass')
        localProcess.emit('line', 'word: ')
        expect(localProcess.kill).toHaveBeenCalledOnce()
        expect(task.postMessageToWebview).toHaveBeenCalledWith({
          type: 'notification',
          notification: { type: 'warning', description: messagesEN.backgroundCommandNeedsInput }
        })
        expect(task.backgroundCommands.list()).toEqual([])
        expect(task.backgroundCommands.report(backgroundLabels)).toContain(messagesEN.backgroundCommandNeedsInput)
        expect(webContentsSendMock).not.toHaveBeenCalledWith('interaction-needed', expect.anything())
        localProcess.emit('completed')
        await pending
      })

      it('does not request a terminal or broadcast input prompts for unattended runs', async () => {
        task.unattendedRun = { allowWrites: true }
        const { localProcess, pending } = startLocalCommand('sudo id')
        const { context } = await commandContext()
        expect(context.background).toBeUndefined()
        expect(task.localTerminalManager.runCommand).toHaveBeenCalledWith(expect.anything(), 'sudo id', undefined, {
          mode: 'pipe',
          nonInteractive: true
        })
        localProcess.emit('line', 'Password: ')
        localProcess.emit('completed')
        await pending
        expect(webContentsSendMock).not.toHaveBeenCalledWith('interaction-needed', expect.anything())
      })

      it('interrupts a running local command with Ctrl+C on its stdin', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { context } = await commandContext()

        expect(context.cancel!()).toEqual({ success: true })
        expect(localProcess.stdin!.write).toHaveBeenCalledWith('\x03')
        expect(localProcess.kill).not.toHaveBeenCalled()

        localProcess.emit('completed', { code: 130, output: '' })
        await pending
      })

      it('returns the output so far and keeps collecting later output for the model', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { commandId, context } = await commandContext()
        localProcess.emit('line', 'listening on 3000\n')

        expect(context.background!()).toEqual({ success: true })

        expect(await pending).toBe(`${messagesEN.commandMovedToBackground}${messagesEN.commandHereIsOutput}listening on 3000\n`)
        expect(task.currentRunningProcess).toBeNull()
        expect(Task.getCommandContext(commandId)).toBeUndefined()
        expect(webContentsSendMock).toHaveBeenLastCalledWith('command-activity', expect.objectContaining({ commandId, running: false }))
        expect(task.chatermMessages.at(-1)).toEqual(expect.objectContaining({ say: 'command_output', text: 'listening on 3000\n', partial: false }))

        const sayCount = task.say.mock.calls.length
        const nextProcess = { id: 'next' }
        task.currentRunningProcess = nextProcess
        localProcess.emit('line', 'GET /\n')
        expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `npm run dev` (127.0.0.1): still running\nGET /')

        localProcess.emit('line', 'bye\n')
        localProcess.emit('completed', { code: 0, output: '' })
        await new Promise((resolve) => setTimeout(resolve, 150))

        expect(task.say.mock.calls.length).toBe(sayCount)
        expect(task.currentRunningProcess).toBe(nextProcess)
        expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `npm run dev` (127.0.0.1): finished\nbye')
      })

      it('marks the background command as ended when the process fails later', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { context } = await commandContext()
        context.background!()
        await pending

        localProcess.emit('error', new Error('spawn failed'))

        expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `npm run dev` (127.0.0.1): finished\n(no new output)')
      })

      it('kills the process when background commands are stopped', async () => {
        const { localProcess, pending } = startLocalCommand()
        const { context } = await commandContext()
        context.background!()
        await pending

        task.backgroundCommands.stopAll()

        expect(localProcess.kill).toHaveBeenCalledTimes(1)
      })

      it('reports a process error as the command result', async () => {
        const { localProcess, pending } = startLocalCommand()
        await commandContext()

        localProcess.emit('error', new Error('spawn failed'))

        expect(await pending).toBe('Command executed.\nOutput:\n\nError: spawn failed')
      })
    })

    it('reports a command that ends while it is being moved to the background as finished', async () => {
      const { remoteProcess, settle } = startBackgroundableCommand()
      task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
        task.chatermMessages.push({ ts: Date.now(), type: 'say', say: type, text, partial })
        // The command ends during the last update of the chat output
        if (task.backgroundCommands.size > 0 && settle) {
          remoteProcess.emit('completed')
          settle.resolve()
        }
      })

      const result = await moveToBackground(remoteProcess)

      expect(result).toContain(messagesEN.commandMovedToBackground)
      expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `tail -f app.log` (10.0.0.1): finished\n(no new output)')
    })

    it('stops one background command and keeps the list shown to the user up to date', async () => {
      const { remoteProcess } = startBackgroundableCommand()
      task.postMessageToWebview = vi.fn(async () => undefined)
      // Same wiring as the Task constructor
      task.backgroundCommands = new BackgroundCommandRegistry(() => {
        void task.postMessageToWebview({ type: 'backgroundCommandsUpdated', backgroundCommands: task.backgroundCommands.list() })
      })
      await moveToBackground(remoteProcess)

      const [{ id }] = task.backgroundCommands.list()
      expect(task.postMessageToWebview).toHaveBeenLastCalledWith({
        type: 'backgroundCommandsUpdated',
        backgroundCommands: [{ id, command: 'tail -f app.log', host: '10.0.0.1', startedAt: expect.any(Number) }]
      })

      task.stopBackgroundCommand(id)

      expect(remoteProcess.stopBackground).toHaveBeenCalledTimes(1)
      expect(task.postMessageToWebview).toHaveBeenLastCalledWith({ type: 'backgroundCommandsUpdated', backgroundCommands: [] })
      expect(task.backgroundCommands.report(backgroundLabels)).toBe('- `tail -f app.log` (10.0.0.1): stopped by the user\n(no new output)')
    })

    it('lists background commands in the environment details until they have been reported as finished', async () => {
      task.messages = { ...messagesEN }
      task.api = { getModel: () => ({ info: { contextWindow: 128_000 } }) }
      task.hosts = [{ host: '10.0.0.1' }]
      task.backgroundCommands = new BackgroundCommandRegistry()

      expect(await task.getEnvironmentDetails()).not.toContain('# Background Commands')

      const entry = task.backgroundCommands.add('make', '10.0.0.1', vi.fn())
      task.backgroundCommands.append(entry, 'compiling\n')
      task.backgroundCommands.finish(entry)

      expect(await task.getEnvironmentDetails()).toContain('# Background Commands:\n- `make` (10.0.0.1): finished\ncompiling')
      expect(await task.getEnvironmentDetails()).not.toContain('# Background Commands')
    })

    it('stops the command through its own channel', async () => {
      const { remoteProcess } = startBackgroundableCommand()
      await moveToBackground(remoteProcess)

      task.backgroundCommands.stopAll()

      expect(remoteProcess.stopBackground).toHaveBeenCalledTimes(1)
    })
  })

  it('openCommandOutput should still return a start time when the block cannot be opened', async () => {
    task.say = vi.fn(async () => {
      throw new Error('Chaterm instance aborted')
    })
    const before = Date.now()

    const startedAt = await task.openCommandOutput({ hostId: '10.0.0.1' })

    expect(startedAt).toBeGreaterThanOrEqual(before)
  })

  it('openCommandOutput should rethrow once the task is aborted so the command is not started', async () => {
    task.abort = true
    task.say = vi.fn(async () => {
      throw new Error('Chaterm instance aborted')
    })

    await expect(task.openCommandOutput({ hostId: '10.0.0.1' })).rejects.toThrow('Chaterm instance aborted')
  })

  it('executeLocalCommandTool should not start the command when the task was aborted before the output block opened', async () => {
    task.abort = true
    task.buildHostInfo = vi.fn(() => ({ hostId: '127.0.0.1', hostName: '127.0.0.1' }))
    const runCommand = vi.fn()
    task.localTerminalManager = { createTerminal: vi.fn(async () => ({ id: 1 })), runCommand }
    task.say = vi.fn(async () => {
      throw new Error('Chaterm instance aborted')
    })

    const response = await task.executeLocalCommandTool('sleep 1')

    expect(runCommand).not.toHaveBeenCalled()
    expect(response).toContain('Local command execution failed')
  })

  it('say should keep an empty command_output so the output block can open', async () => {
    const realSay = Object.getPrototypeOf(task).say
    const handlePartial = vi.fn(async () => {})
    const result = await realSay.call({ abort: false, handleSayPartialMessage: handlePartial }, 'command_output', '', true, undefined)

    expect(result).toBeUndefined()
    expect(handlePartial).toHaveBeenCalledWith('command_output', '', true, undefined, undefined)

    handlePartial.mockClear()
    await realSay.call({ abort: false, handleSayPartialMessage: handlePartial }, 'text', '', true)
    expect(handlePartial).not.toHaveBeenCalled()
  })

  it('executeLocalCommandTool should skip rtk filtering when command output filtering is disabled', async () => {
    getGlobalStateMock.mockImplementation(async (key?: string) => {
      if (key === 'commandOutputFilteringEnabled') return false
      return undefined
    })

    const commandProcess = new EventEmitter() as EventEmitter & {
      stdin: null
      kill: ReturnType<typeof vi.fn>
    }
    commandProcess.stdin = null
    commandProcess.kill = vi.fn()

    task.messages = {
      ...task.messages,
      commandExecutedOutput: 'Command executed.',
      commandStillRunning: 'Command is still running.',
      commandHereIsOutput: '\nOutput so far:\n',
      commandUpdateFuture: '\nFuture output will be shown here.'
    }
    task.buildHostInfo = vi.fn(() => ({ host: '127.0.0.1', uuid: 'localhost', connection: 'localhost' }))
    task.localTerminalManager = {
      createTerminal: vi.fn(async () => ({ id: 1 })),
      runCommand: vi.fn(() => {
        setTimeout(() => {
          commandProcess.emit('line', 'raw command output\n')
          commandProcess.emit('completed', { code: 0, output: 'raw command output\n' })
        }, 0)
        return commandProcess
      })
    }
    task.rtkOutputFilterService = {
      filterOutput: vi.fn(async () => ({
        output: 'filtered command output\n',
        applied: true
      }))
    }
    task.say = vi.fn(async (type: string, text?: string, partial?: boolean) => {
      task.chatermMessages.push({
        ts: Date.now(),
        type: 'say',
        say: type,
        text,
        partial
      })
    })

    const response = await task.executeLocalCommandTool('rg main src')

    expect(task.rtkOutputFilterService.filterOutput).not.toHaveBeenCalled()
    expect(response).toContain('raw command output')
    expect(response).not.toContain('filtered command output')
  })
})
