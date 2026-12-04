import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getGlobalStateMock } = vi.hoisted(() => ({
  getGlobalStateMock: vi.fn(async () => ({}))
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
vi.mock('@core/storage/state', () => ({
  getGlobalState: getGlobalStateMock,
  getUserConfig: vi.fn(async () => ({}))
}))
vi.mock('@core/prompts/responses', () => ({
  getFormatResponse: () => ({
    toolError: (msg: string) => `ERR:${msg}`,
    toolAlreadyUsed: (name: string) => `USED:${name}`
  })
}))

import { Task } from '../index'

describe('Task dispatch and state flow', () => {
  let task: any

  beforeEach(() => {
    vi.clearAllMocks()
    getGlobalStateMock.mockResolvedValue({})

    task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.taskId = 'task-test'
    task.userMessageContent = []
    task.assistantMessageContent = []
    task.chatermMessages = []
    task.pendingToolResults = []
    task.userMessageContentReady = true

    task.say = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)
    task.getToolDescription = vi.fn(() => '[mock-tool]')
    task.addTodoStatusUpdateReminder = vi.fn().mockResolvedValue(undefined)
    task.setNextUserInputContentParts = vi.fn()
    task.truncateHistoryAtTimestamp = vi.fn().mockResolvedValue(undefined)
    task.addToApiConversationHistory = vi.fn().mockResolvedValue(undefined)
    task.recursivelyMakeChatermRequests = vi.fn().mockResolvedValue(true)
    task.handleEmptyAssistantResponse = vi.fn().mockResolvedValue(false)

    task.handleExecuteCommandToolUse = vi.fn().mockResolvedValue(undefined)
    task.handleAskFollowupQuestionToolUse = vi.fn().mockResolvedValue(undefined)
    task.handleTodoWriteToolUse = vi.fn().mockResolvedValue(undefined)
    task.handleTodoReadToolUse = vi.fn().mockResolvedValue(undefined)
    task.handleGrepSearchToolUse = vi.fn().mockResolvedValue(undefined)
    task.responseFormatter = {
      toolError: (msg: string) => `ERR:${msg}`,
      toolAlreadyUsed: (name: string) => `USED:${name}`,
      toolDenied: () => 'Denied.',
      toolResult: (msg: string) => msg,
      noToolsUsed: () => 'No tools used.',
      tooManyMistakes: (msg: string) => `Too many mistakes: ${msg}`
    }
  })

  it('handleWebviewAskResponse should persist payload and apply truncation', async () => {
    const contentParts = [{ type: 'chip', chipType: 'doc' }]
    const toolResult = { output: 'ls output', toolName: 'execute_command' }
    await task.handleWebviewAskResponse('yesButtonClicked', 'ok', 12345, contentParts, toolResult)

    expect(task.truncateHistoryAtTimestamp).toHaveBeenCalledWith(12345)
    expect(task.setNextUserInputContentParts).toHaveBeenCalledWith(contentParts)
    expect(task.askResponsePayload).toEqual({
      response: 'yesButtonClicked',
      text: 'ok',
      contentParts,
      toolResult
    })
  })

  it('handleToolUse should block tool execution in chat mode', async () => {
    getGlobalStateMock.mockResolvedValue({ mode: 'chat' })

    await task.handleToolUse({
      name: 'execute_command',
      params: { command: 'ls' },
      partial: false
    })

    expect(task.say).toHaveBeenCalledWith(
      'error',
      'Chat mode does not support tool execution. This mode is for conversation, learning, and brainstorming only.',
      false
    )
    expect(task.saveCheckpoint).toHaveBeenCalledTimes(1)
    expect(task.handleExecuteCommandToolUse).not.toHaveBeenCalled()
    expect(task.userMessageContent[0].text).toContain('ERR:Chat mode does not support tool execution')
  })

  it('handleToolUse should skip after previous rejection and keep reason text', async () => {
    task.didRejectTool = true
    await task.handleToolUse({ name: 'grep_search', params: { query: 'abc' }, partial: true })

    expect(task.handleGrepSearchToolUse).not.toHaveBeenCalled()
    expect(task.userMessageContent[0].text).toContain('interrupted and not executed')
  })

  it('handleToolUse should reject second non-todo tool in same turn', async () => {
    task.didAlreadyUseTool = true
    await task.handleToolUse({ name: 'grep_search', params: { query: 'abc' }, partial: false })

    expect(task.handleGrepSearchToolUse).not.toHaveBeenCalled()
    expect(task.userMessageContent[0].text).toBe('USED:grep_search')
  })

  it('handleToolUse should still allow todo tool after another tool', async () => {
    task.didAlreadyUseTool = true
    await task.handleToolUse({ name: 'todo_write', params: {}, partial: false })

    expect(task.handleTodoWriteToolUse).toHaveBeenCalledTimes(1)
  })

  it('handleToolUse should ignore unsupported partial tool call', async () => {
    await task.handleToolUse({ name: 'grep_search', params: { query: 'a' }, partial: true })
    expect(task.handleGrepSearchToolUse).not.toHaveBeenCalled()
  })

  it('handleToolUse should dispatch execute_command and append todo reminder', async () => {
    await task.handleToolUse({ name: 'execute_command', params: { command: 'pwd' }, partial: false })

    expect(task.handleExecuteCommandToolUse).toHaveBeenCalledTimes(1)
    expect(task.addTodoStatusUpdateReminder).toHaveBeenCalledWith('')
  })

  it('handleToolUse should dispatch list_hosts', async () => {
    task.handleListHostsToolUse = vi.fn().mockResolvedValue(undefined)

    await task.handleToolUse({ name: 'list_hosts', params: { search: 'web' }, partial: false })

    expect(task.handleListHostsToolUse).toHaveBeenCalledTimes(1)
  })

  it('handleToolUse should not append todo reminder for ask_followup_question', async () => {
    await task.handleToolUse({
      name: 'ask_followup_question',
      params: { question: 'next?', options: '["a"]' },
      partial: false
    })

    expect(task.handleAskFollowupQuestionToolUse).toHaveBeenCalledTimes(1)
    expect(task.addTodoStatusUpdateReminder).not.toHaveBeenCalled()
  })

  it('processAssistantResponse should use empty response handler', async () => {
    const result = await task.processAssistantResponse('')
    expect(task.handleEmptyAssistantResponse).toHaveBeenCalledTimes(1)
    expect(result).toBe(false)
  })

  it('drops assistant history that contains only malformed markup', () => {
    const history = [
      { role: 'user', content: [{ type: 'text', text: 'go' }] },
      { role: 'assistant', content: [{ type: 'text', text: '</execute_command>' }] },
      { role: 'assistant', content: [{ type: 'text', text: '</execute_comman' }] },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'tool-1', name: 'execute_command', input: {} }] },
      { role: 'assistant', content: [{ type: 'text', text: '<todo_read></todo_read>' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'real answer' }] },
      { role: 'user', content: [{ type: 'text', text: 'next' }] }
    ]

    const filtered = task.dropNonActionableAssistantMessages(history)

    expect(filtered).toHaveLength(5)
    expect(filtered.map((message: any) => message.content)).toContainEqual([{ type: 'text', text: 'real answer' }])
    expect(filtered.map((message: any) => message.content)).toContainEqual([{ type: 'text', text: '<todo_read></todo_read>' }])
  })

  it('finalizePartialBlocks skips turns with only markup residue', () => {
    task.assistantMessageContent = [{ type: 'text', content: '</execute_command>', partial: true }]
    task.presentAssistantMessage = vi.fn()

    task.finalizePartialBlocks()

    expect(task.presentAssistantMessage).not.toHaveBeenCalled()
  })

  it('finalizePartialBlocks presents turns with a tool call', () => {
    task.assistantMessageContent = [{ type: 'tool_use', name: 'execute_command', params: {}, partial: true }]
    task.presentAssistantMessage = vi.fn()

    task.finalizePartialBlocks()

    expect(task.presentAssistantMessage).toHaveBeenCalledTimes(1)
  })

  it('processAssistantResponse should use empty response handler for markup residue', async () => {
    task.assistantMessageContent = []
    const result = await task.processAssistantResponse('</execute_command>')

    expect(task.handleEmptyAssistantResponse).toHaveBeenCalledTimes(1)
    expect(result).toBe(false)
  })

  describe('processStream native tool provenance', () => {
    const encoded = `__chaterm_native_b64__${Buffer.from('ls -la', 'utf8').toString('base64')}`
    const run = async (chunk: { type: 'text'; text: string; nativeToolCall?: boolean }) => {
      task.presentAssistantMessage = vi.fn()
      task.abort = false
      task.didRejectTool = false
      task.didAlreadyUseTool = false
      const stream = (async function* () {
        yield chunk
      })()
      return task.processStream(stream, {}, vi.fn())
    }

    it('decodes parameters when the chunk comes from the native bridge', async () => {
      const text = `<execute_command><command>${encoded}</command></execute_command>`
      const result = await run({ type: 'text', text, nativeToolCall: true })

      expect(result).toBe(text)
      expect(task.assistantMessageContent).toEqual([{ type: 'tool_use', name: 'execute_command', params: { command: 'ls -la' }, partial: false }])
    })

    it('keeps prefix-like parameters verbatim for ordinary text chunks', async () => {
      await run({ type: 'text', text: `<execute_command><command>${encoded}</command></execute_command>` })

      expect(task.assistantMessageContent).toEqual([{ type: 'tool_use', name: 'execute_command', params: { command: encoded }, partial: false }])
    })
  })

  it('processAssistantResponse should save message and recurse for non-empty response', async () => {
    task.assistantMessageContent = [{ type: 'text', content: 'assistant text', partial: false }]
    const result = await task.processAssistantResponse('assistant text')

    expect(task.addToApiConversationHistory).toHaveBeenCalledWith({
      role: 'assistant',
      content: [{ type: 'text', text: 'assistant text' }]
    })
    expect(task.recursivelyMakeChatermRequests).toHaveBeenCalledWith(task.userMessageContent)
    expect(result).toBe(true)
  })
})
