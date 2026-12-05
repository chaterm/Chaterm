import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { shouldOffloadMock, writeToolOutputMock, saveApiConversationHistoryMock, getGlobalStateMock } = vi.hoisted(() => ({
  shouldOffloadMock: vi.fn(() => false),
  writeToolOutputMock: vi.fn(async () => ({ relativePath: 'tool/out.txt', size: 128 })),
  saveApiConversationHistoryMock: vi.fn(async () => undefined),
  getGlobalStateMock: vi.fn(async (_key?: string) => undefined as unknown)
}))

vi.mock('electron', () => ({
  app: { getAppPath: () => '' },
  BrowserWindow: { fromWebContents: () => null },
  ipcMain: { handle: vi.fn(), on: vi.fn(), once: vi.fn(), removeAllListeners: vi.fn() },
  dialog: { showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })) }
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
  writeToolOutput: writeToolOutputMock
}))

import { Task } from '../index'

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
        result: 'Offloaded output to @offload/tool/out.txt'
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

    it('reports the diff against the previous content of a remote file', async () => {
      task.executeCommandInRemoteServer = vi.fn().mockResolvedValueOnce('CHATERM_FILE_OK\nport=80\n').mockResolvedValueOnce('')

      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/app.conf', content: 'port=8080\n', ip: '10.0.0.1' } })

      expect(task.executeCommandInRemoteServer).toHaveBeenCalledTimes(2)
      expect(lastFileChange()).toMatchObject({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false, added: 1, removed: 1 })
      expect(task.handleToolError).not.toHaveBeenCalled()
    })

    it('still writes the remote file when the previous content cannot be read', async () => {
      task.executeCommandInRemoteServer = vi.fn().mockRejectedValueOnce(new Error('read failed')).mockResolvedValueOnce('')

      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/app.conf', content: 'port=8080\n', ip: '10.0.0.1' } })

      expect(task.executeCommandInRemoteServer).toHaveBeenCalledTimes(2)
      expect(lastFileChange()).toEqual({ path: '/etc/app.conf', host: '10.0.0.1', isNew: false })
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
      try {
        await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: 'notes.txt', content: 'one\ntwo\n' } })
        expect(lastFileChange()).toMatchObject({ path: 'notes.txt', isNew: true, added: 2, removed: 0 })

        task.say.mockClear()
        await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: 'notes.txt', content: 'one\n' } })
        expect(lastFileChange()).toMatchObject({ isNew: false, added: 0, removed: 1 })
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
