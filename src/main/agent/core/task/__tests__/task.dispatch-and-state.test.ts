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
vi.mock('@services/telemetry/TelemetryService', () => ({
  telemetryService: { captureTaskFeedback: vi.fn(), captureOptionsIgnored: vi.fn(), captureOptionSelected: vi.fn() }
}))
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

  it('handleToolUse should dispatch create_scheduled_task', async () => {
    task.handleCreateScheduledTaskToolUse = vi.fn().mockResolvedValue(undefined)

    await task.handleToolUse({ name: 'create_scheduled_task', params: { name: 'Restart nginx' }, partial: false })

    expect(task.handleCreateScheduledTaskToolUse).toHaveBeenCalledTimes(1)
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

  it('processAssistantResponse stores a bridged native tool call in the history as readable text', async () => {
    const encoded = `__chaterm_native_b64__${Buffer.from('ls -la <dir>').toString('base64')}`
    task.assistantMessageContent = [{ type: 'tool_use', name: 'execute_command', params: { command: 'ls -la <dir>' }, partial: false }]

    await task.processAssistantResponse(`<execute_command><command>${encoded}</command></execute_command>`)

    expect(task.addToApiConversationHistory).toHaveBeenCalledWith({
      role: 'assistant',
      content: [{ type: 'text', text: '<execute_command><command>ls -la <dir></command></execute_command>' }]
    })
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

  describe('processStream retry before any text', () => {
    const failingStream = (chunks: unknown[]) =>
      (async function* () {
        yield* chunks
        throw new Error('socket closed')
      })()
    const okStream = () =>
      (async function* () {
        yield { type: 'text', text: 'done' }
      })()

    beforeEach(() => {
      task.presentAssistantMessage = vi.fn()
      task.abort = false
      task.abandoned = false
      task.didRejectTool = false
      task.didAlreadyUseTool = false
      task.handleStreamError = vi.fn().mockResolvedValue(undefined)
      task.waitBeforeRetry = vi.fn().mockResolvedValue(undefined)
    })

    it('requests the stream again and drops partial reasoning when only reasoning arrived', async () => {
      const retryStream = vi.fn(okStream)
      task.postStateToWebview = vi.fn().mockResolvedValue(undefined)
      // Stand in for say(): record the partial reasoning message the way the real method does.
      task.say = vi.fn(async (type: string, text: string, partial: boolean) => {
        task.chatermMessages = [{ type: 'say', say: type, text, partial }]
      })
      const result = await task.processStream(failingStream([{ type: 'reasoning', reasoning: 'thinking' }]), {}, vi.fn(), retryStream)

      expect(result).toBe('done')
      expect(retryStream).toHaveBeenCalledTimes(1)
      expect(task.chatermMessages).toEqual([])
      expect(task.postStateToWebview).toHaveBeenCalledTimes(1)
      expect(task.handleStreamError).not.toHaveBeenCalled()
    })

    it('does not retry once text has been streamed', async () => {
      const retryStream = vi.fn(okStream)
      const result = await task.processStream(failingStream([{ type: 'text', text: 'partial' }]), {}, vi.fn(), retryStream)

      expect(result).toBe('partial')
      expect(retryStream).not.toHaveBeenCalled()
      expect(task.handleStreamError).toHaveBeenCalledTimes(1)
    })

    it('gives up after the retry budget is spent', async () => {
      const retryStream = vi.fn(() => failingStream([]))
      await task.processStream(failingStream([]), {}, vi.fn(), retryStream)

      expect(retryStream).toHaveBeenCalledTimes(3)
      expect(task.handleStreamError).toHaveBeenCalledTimes(1)
      // Each retry waits longer than the one before.
      expect(task.waitBeforeRetry.mock.calls).toEqual([[0], [1], [2]])
    })

    describe('after text has been streamed', () => {
      const rateLimitedStream = (chunks: unknown[]) =>
        (async function* () {
          yield* chunks
          throw Object.assign(new Error('rate limited'), { status: 429 })
        })()

      beforeEach(() => {
        task.postStateToWebview = vi.fn().mockResolvedValue(undefined)
        task.saveChatermMessagesAndUpdateHistory = vi.fn().mockResolvedValue(undefined)
      })

      it('requests the stream again after a transient error and removes what the failed attempt showed', async () => {
        const earlier = { type: 'say', say: 'api_req_started', text: '{}' }
        task.chatermMessages = [earlier]
        task.presentAssistantMessage = vi.fn(() => {
          task.chatermMessages.push({ type: 'say', say: 'text', text: 'partial', partial: true })
        })
        const retryStream = vi.fn(() => {
          task.presentAssistantMessage = vi.fn()
          return okStream()
        })

        const result = await task.processStream(rateLimitedStream([{ type: 'text', text: 'partial' }]), {}, vi.fn(), retryStream)

        expect(result).toBe('done')
        expect(retryStream).toHaveBeenCalledTimes(1)
        expect(task.chatermMessages).toEqual([earlier])
        expect(task.assistantMessageContent).toEqual([{ type: 'text', content: 'done', partial: true }])
        expect(task.handleStreamError).not.toHaveBeenCalled()
      })

      it('does not retry once a tool call has completed', async () => {
        const retryStream = vi.fn(okStream)
        const toolCall = '<execute_command><command>ls</command></execute_command>'

        const result = await task.processStream(rateLimitedStream([{ type: 'text', text: toolCall }]), {}, vi.fn(), retryStream)

        expect(result).toBe(toolCall)
        expect(retryStream).not.toHaveBeenCalled()
        expect(task.handleStreamError).toHaveBeenCalledTimes(1)
      })
    })

    it('records why the provider ended the response early', async () => {
      const stream = (async function* () {
        yield { type: 'text', text: 'cut' }
        yield { type: 'finish', reason: 'length' }
      })()

      await task.processStream(stream, {}, vi.fn())

      expect(task.streamFinishReason).toBe('length')
    })

    it('does not request the stream again when the task is stopped during the backoff', async () => {
      const retryStream = vi.fn(okStream)
      task.waitBeforeRetry = vi.fn(async () => {
        task.abort = true
      })
      await task.processStream(failingStream([]), {}, vi.fn(), retryStream)

      expect(retryStream).not.toHaveBeenCalled()
    })
  })

  describe('processApiStreamAndResponse empty response retry', () => {
    const usable = [{ type: 'text', content: 'done', partial: false }]

    beforeEach(() => {
      task.abort = false
      task.chatermMessages = []
      task.createStreamMetrics = vi.fn(() => ({}))
      task.createMessageUpdater = vi.fn(() => ({ updateApiReqMsg: vi.fn() }))
      task.resetStreamingState = vi.fn()
      task.attemptApiRequest = vi.fn()
      task.handleStreamUsageUpdate = vi.fn().mockResolvedValue(undefined)
      task.processAssistantResponse = vi.fn().mockResolvedValue(true)
      task.postStateToWebview = vi.fn().mockResolvedValue(undefined)
      task.waitBeforeRetry = vi.fn().mockResolvedValue(undefined)
    })

    it('hands a usable response on without retrying', async () => {
      task.processStream = vi.fn(async () => {
        task.assistantMessageContent = usable
        return 'done'
      })

      expect(await task.processApiStreamAndResponse(-1)).toBe(true)
      expect(task.processStream).toHaveBeenCalledTimes(1)
      expect(task.waitBeforeRetry).not.toHaveBeenCalled()
      expect(task.processAssistantResponse).toHaveBeenCalledWith('done')
    })

    it('asks again after an empty response and drops its leftover reasoning', async () => {
      task.processStream = vi
        .fn()
        .mockImplementationOnce(async () => {
          task.assistantMessageContent = []
          task.chatermMessages = [{ type: 'say', say: 'reasoning', text: 'thinking', partial: true }]
          return ''
        })
        .mockImplementationOnce(async () => {
          task.assistantMessageContent = usable
          return 'done'
        })

      await task.processApiStreamAndResponse(-1)

      expect(task.processStream).toHaveBeenCalledTimes(2)
      expect(task.waitBeforeRetry).toHaveBeenCalledWith(0)
      expect(task.chatermMessages).toEqual([])
      expect(task.processAssistantResponse).toHaveBeenCalledWith('done')
    })

    it('asks again when the response holds only markup residue, keeping unrelated messages', async () => {
      const kept = { type: 'say', say: 'text', text: 'earlier', partial: false }
      task.chatermMessages = [kept]
      task.processStream = vi
        .fn()
        .mockImplementationOnce(async () => {
          task.assistantMessageContent = [{ type: 'text', content: '</execute_command>', partial: false }]
          return '</execute_command>'
        })
        .mockImplementationOnce(async () => {
          task.assistantMessageContent = usable
          return 'done'
        })

      await task.processApiStreamAndResponse(-1)

      expect(task.processStream).toHaveBeenCalledTimes(2)
      expect(task.chatermMessages).toEqual([kept])
      expect(task.postStateToWebview).not.toHaveBeenCalled()
    })

    it('reports the empty response once the retry budget is spent', async () => {
      task.processStream = vi.fn(async () => {
        task.assistantMessageContent = []
        return ''
      })
      task.processAssistantResponse = vi.fn().mockResolvedValue(false)

      expect(await task.processApiStreamAndResponse(-1)).toBe(false)
      expect(task.processStream).toHaveBeenCalledTimes(3)
      expect(task.waitBeforeRetry.mock.calls).toEqual([[0], [1]])
      expect(task.processAssistantResponse).toHaveBeenCalledWith('')
    })

    it('stops instead of asking again when the task is stopped during the backoff', async () => {
      task.processStream = vi.fn(async () => {
        task.assistantMessageContent = []
        return ''
      })
      task.waitBeforeRetry = vi.fn(async () => {
        task.abort = true
      })

      await expect(task.processApiStreamAndResponse(-1)).rejects.toThrow('Chaterm instance aborted')
      expect(task.processStream).toHaveBeenCalledTimes(1)
    })
  })

  describe('processApiStreamAndResponse early finish', () => {
    beforeEach(() => {
      task.abort = false
      task.didRejectTool = false
      task.didAlreadyUseTool = false
      task.consecutiveTruncatedTurns = 0
      task.presentAssistantMessageLocked = false
      task.createStreamMetrics = vi.fn(() => ({}))
      task.createMessageUpdater = vi.fn(() => ({ updateApiReqMsg: vi.fn() }))
      task.resetStreamingState = vi.fn()
      task.attemptApiRequest = vi.fn()
      task.handleStreamUsageUpdate = vi.fn().mockResolvedValue(undefined)
      task.processAssistantResponse = vi.fn().mockResolvedValue(true)
      task.postStateToWebview = vi.fn().mockResolvedValue(undefined)
      task.waitBeforeRetry = vi.fn().mockResolvedValue(undefined)
      task.responseFormatter.outputTruncated = () => 'Be concise.'
      task.messages = { contentFilteredError: 'Filtered.', userProvidedFeedback: 'Feedback: {{feedback}}' }
    })

    const streamEndingWith = (reason: string, text: string, blocks: unknown[], messages: unknown[] = []) =>
      vi.fn(async () => {
        task.streamFinishReason = reason
        task.assistantMessageContent = blocks
        task.chatermMessages = messages
        return text
      })

    it('repeats a turn cut off by the output limit with a hint, without running the cut-off tool call', async () => {
      const text = { type: 'text', content: 'Writing the file.', partial: false }
      const cutOffTool = { type: 'tool_use', name: 'write_to_file', params: { content: 'half' }, partial: true }
      const kept = { type: 'say', say: 'text', text: 'Writing the file.' }
      task.processStream = streamEndingWith(
        'length',
        'Writing the file.<write_to_file>',
        [text, cutOffTool],
        [kept, { type: 'ask', ask: 'command', partial: true }]
      )

      expect(await task.processApiStreamAndResponse(-1)).toBe(true)

      expect(task.assistantMessageContent).toEqual([text])
      expect(task.chatermMessages).toEqual([kept])
      expect(task.outputTruncated).toBe(true)
      expect(task.addToApiConversationHistory).toHaveBeenCalledWith({
        role: 'assistant',
        content: [{ type: 'text', text: 'Writing the file.<write_to_file>' }]
      })
      expect(task.recursivelyMakeChatermRequests).toHaveBeenCalledWith([{ type: 'text', text: 'Be concise.' }])
      expect(task.processAssistantResponse).not.toHaveBeenCalled()
    })

    it('repeats a turn whose reasoning used up the whole output limit', async () => {
      task.processStream = streamEndingWith('length', '', [])

      await task.processApiStreamAndResponse(-1)

      expect(task.addToApiConversationHistory).not.toHaveBeenCalled()
      expect(task.recursivelyMakeChatermRequests).toHaveBeenCalledWith([{ type: 'text', text: 'Be concise.' }])
    })

    it('handles the turn normally when a tool call completed before the limit', async () => {
      const tool = { type: 'tool_use', name: 'execute_command', params: { command: 'ls' }, partial: false }
      task.processStream = streamEndingWith('length', '<execute_command>', [tool])

      await task.processApiStreamAndResponse(-1)

      expect(task.recursivelyMakeChatermRequests).not.toHaveBeenCalled()
      expect(task.processAssistantResponse).toHaveBeenCalledWith('<execute_command>')
      expect(task.consecutiveTruncatedTurns).toBe(0)
    })

    it('stops repeating once the output limit was hit too many times in a row', async () => {
      task.consecutiveTruncatedTurns = 2
      const text = { type: 'text', content: 'long answer', partial: true }
      task.processStream = streamEndingWith('length', 'long answer', [text])

      await task.processApiStreamAndResponse(-1)

      expect(task.recursivelyMakeChatermRequests).not.toHaveBeenCalled()
      expect(task.processAssistantResponse).toHaveBeenCalledWith('long answer')
    })

    it('asks the user to rephrase when the content filter blocked the response', async () => {
      task.processStream = streamEndingWith('content_filter', '', [])
      task.ask = vi.fn().mockResolvedValue({ response: 'messageResponse', text: 'reworded', contentParts: [] })
      task.saveUserMessage = vi.fn().mockResolvedValue(undefined)

      expect(await task.processApiStreamAndResponse(-1)).toBe(true)

      expect(task.processStream).toHaveBeenCalledTimes(1)
      expect(task.ask).toHaveBeenCalledWith('mistake_limit_reached', 'Filtered.')
      expect(task.saveUserMessage).toHaveBeenCalledWith('reworded', [])
      expect(task.recursivelyMakeChatermRequests).toHaveBeenCalledWith([{ type: 'text', text: 'Feedback: reworded' }])
    })

    it('lets the task loop continue when the user answers the content filter notice without a message', async () => {
      task.processStream = streamEndingWith('content_filter', '', [])
      task.ask = vi.fn().mockResolvedValue({ response: 'yesButtonClicked' })

      expect(await task.processApiStreamAndResponse(-1)).toBe(false)
      expect(task.recursivelyMakeChatermRequests).not.toHaveBeenCalled()
    })
  })

  it('handleTextBlock shows text cut off by the output limit as plain text and does not wait for the user', async () => {
    task.outputTruncated = true
    task.currentStreamingContentIndex = 0
    task.assistantMessageContent = [{ type: 'text', content: 'cut off', partial: false }]
    task.ask = vi.fn()

    await task.handleTextBlock(task.assistantMessageContent[0])

    expect(task.say).toHaveBeenCalledWith('text', 'cut off', false)
    expect(task.ask).not.toHaveBeenCalled()
  })

  describe('repeated identical tool calls', () => {
    const block = { type: 'tool_use', name: 'execute_command', params: { command: 'ls', ip: '10.0.0.1' }, partial: false }

    beforeEach(() => {
      getGlobalStateMock.mockResolvedValue({ mode: 'agent' })
      task.didRejectTool = false
      task.didAlreadyUseTool = false
      task.consecutiveMistakeCount = 0
      task.identicalToolCallCount = 0
      task.pushToolResult = vi.fn().mockResolvedValue(undefined)
      task.responseFormatter.repeatedToolCall = () => 'Repeated.'
    })

    it('refuses the fifth identical call in a row', async () => {
      for (let i = 0; i < 5; i++) {
        await task.handleToolUse(block)
      }

      expect(task.handleExecuteCommandToolUse).toHaveBeenCalledTimes(4)
      expect(task.pushToolResult).toHaveBeenCalledWith('[mock-tool]', 'ERR:Repeated.')
    })

    it('starts counting again when the call changes', async () => {
      for (let i = 0; i < 4; i++) {
        await task.handleToolUse(block)
      }
      await task.handleToolUse({ ...block, params: { command: 'pwd', ip: '10.0.0.1' } })
      await task.handleToolUse(block)

      expect(task.handleExecuteCommandToolUse).toHaveBeenCalledTimes(6)
      expect(task.pushToolResult).not.toHaveBeenCalled()
    })

    it('does not count todo tools', async () => {
      const todo = { type: 'tool_use', name: 'todo_read', params: {}, partial: false }
      for (let i = 0; i < 6; i++) {
        await task.handleToolUse(todo)
      }

      expect(task.handleTodoReadToolUse).toHaveBeenCalledTimes(6)
    })

    it('asks the user before the next request and then starts over', async () => {
      task.identicalToolCallCount = 5
      task.lastToolCallSignature = 'execute_command:{}'
      task.autoApprovalSettings = { enableNotifications: false }
      task.messages = { repeatedToolCallError: 'Looping.' }
      task.ask = vi.fn().mockResolvedValue({ response: 'yesButtonClicked' })

      await task.handleConsecutiveMistakes([])

      expect(task.ask).toHaveBeenCalledWith('mistake_limit_reached', 'Looping.')
      expect(task.identicalToolCallCount).toBe(0)
      expect(task.lastToolCallSignature).toBeUndefined()
    })
  })

  describe('attemptApiRequest context overflow', () => {
    const overflow = () => Object.assign(new Error('This model maximum context length is 8192 tokens'), { status: 400 })
    const failing = () => ({
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(overflow()) })
    })

    beforeEach(() => {
      task.abort = false
      task.didRetryContextOverflow = false
      task.buildSystemPrompt = vi.fn().mockResolvedValue('system')
      task.getUserLocale = vi.fn().mockResolvedValue('en-US')
      task.apiConversationHistory = [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]
      task.contextManager = {
        setLanguage: vi.fn(),
        needsTruncation: vi.fn(() => false),
        requestTruncation: vi.fn(),
        getNewContextMessagesAndMetadata: vi.fn(async (history: unknown) => ({ truncatedConversationHistory: history }))
      }
      task.ask = vi.fn().mockResolvedValue({ response: 'noButtonClicked' })
    })

    const drain = async () => {
      const chunks: unknown[] = []
      for await (const chunk of task.attemptApiRequest(-1)) chunks.push(chunk)
      return chunks
    }

    it('compacts the conversation and sends the request once more', async () => {
      const ok = (async function* () {
        yield { type: 'text', text: 'done' }
      })()
      task.api = { createMessage: vi.fn().mockReturnValueOnce(failing()).mockReturnValueOnce(ok) }

      expect(await drain()).toEqual([{ type: 'text', text: 'done' }])
      expect(task.contextManager.requestTruncation).toHaveBeenCalledTimes(1)
      expect(task.ask).not.toHaveBeenCalled()
      expect(task.didRetryContextOverflow).toBe(false)
    })

    it('reports the error to the user when compacting did not help', async () => {
      task.api = { createMessage: vi.fn(failing) }

      await expect(drain()).rejects.toThrow('API request failed')
      expect(task.api.createMessage).toHaveBeenCalledTimes(2)
      expect(task.contextManager.requestTruncation).toHaveBeenCalledTimes(1)
      expect(task.ask).toHaveBeenCalledWith('api_req_failed', expect.stringContaining('maximum context length'), false)
    })
  })

  it('waitBeforeRetry doubles the delay with every attempt', async () => {
    vi.useFakeTimers()
    try {
      const done = vi.fn()
      const waiting = Task.prototype['waitBeforeRetry'].call(task, 1).then(done)

      await vi.advanceTimersByTimeAsync(1_999)
      expect(done).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await waiting
      expect(done).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  describe('handleAskFollowupQuestionToolUse answers', () => {
    const block = { type: 'tool_use', name: 'ask_followup_question', params: { question: 'Which host?' }, partial: false }
    const answer = async (payload: { response: string; text?: string; contentParts?: unknown[] }) => {
      task.handleAskFollowupQuestionToolUse = Task.prototype['handleAskFollowupQuestionToolUse']
      task.autoApprovalSettings = { enableNotifications: false }
      task.ask = vi.fn().mockResolvedValue(payload)
      task.recordFollowupAnswer = vi.fn().mockResolvedValue(undefined)
      task.saveUserMessage = vi.fn().mockResolvedValue(undefined)
      task.pushToolResult = vi.fn().mockResolvedValue(undefined)
      task.responseFormatter.questionSkipped = () => 'SKIPPED'
      await task.handleAskFollowupQuestionToolUse(block)
      return task.pushToolResult.mock.calls[0][1]
    }

    it('treats an answer with no text and no attachments as skipped', async () => {
      expect(await answer({ response: 'messageResponse', text: '  ' })).toBe('<answer>\nSKIPPED\n</answer>')
      expect(task.recordFollowupAnswer).toHaveBeenCalledWith(expect.anything(), { skipped: true })
      expect(task.saveUserMessage).not.toHaveBeenCalled()
    })

    it('accepts an attachment-only answer without printing undefined', async () => {
      const contentParts = [{ type: 'image' }]
      expect(await answer({ response: 'messageResponse', contentParts })).toBe('<answer>\n\n</answer>')
      expect(task.saveUserMessage).toHaveBeenCalledWith('', contentParts)
    })

    it('passes a typed answer through', async () => {
      expect(await answer({ response: 'messageResponse', text: 'web-01' })).toBe('<answer>\nweb-01\n</answer>')
    })
  })

  describe('unattended runs', () => {
    let unattendedRun: { allowWrites: boolean; onBlockedCommand: ReturnType<typeof vi.fn>; onFinished: ReturnType<typeof vi.fn> }

    beforeEach(() => {
      unattendedRun = { allowWrites: false, onBlockedCommand: vi.fn(), onFinished: vi.fn() }
      task.unattendedRun = unattendedRun
      task.abortTask = vi.fn().mockResolvedValue(undefined)
    })

    it('forces agent mode only for unattended runs', async () => {
      getGlobalStateMock.mockResolvedValue({ mode: 'cmd' })

      expect(await task.getChatSettings()).toEqual({ mode: 'agent' })
      task.unattendedRun = undefined
      expect(await task.getChatSettings()).toEqual({ mode: 'cmd' })
    })

    it('finishes the run and stops the loop at the completion prompt', async () => {
      task.chatermMessages = [{ say: 'completion_result', text: 'Disk usage is fine' }]

      await expect(task.answerAskUnattended(unattendedRun, 'completion_result', '')).resolves.toEqual({ response: 'yesButtonClicked' })

      expect(unattendedRun.onFinished).toHaveBeenCalledWith({ status: 'success', result: 'Disk usage is fine' })
      expect(task.abortTask).toHaveBeenCalledTimes(1)
    })

    it('skips questions and accepts context condensing', async () => {
      await expect(task.answerAskUnattended(unattendedRun, 'followup', '{}')).resolves.toEqual({ response: 'noButtonClicked' })
      await expect(task.answerAskUnattended(unattendedRun, 'condense', 'summary')).resolves.toEqual({ response: 'yesButtonClicked' })
      expect(unattendedRun.onFinished).not.toHaveBeenCalled()
    })

    it('denies approval prompts in read-only mode and approves them when writes are allowed', async () => {
      await expect(task.answerAskUnattended(unattendedRun, 'mcp_tool_call', '')).resolves.toEqual({ response: 'noButtonClicked' })
      expect(unattendedRun.onBlockedCommand).toHaveBeenCalledWith('mcp_tool_call')

      unattendedRun.allowWrites = true
      await expect(task.answerAskUnattended(unattendedRun, 'command', 'rm x')).resolves.toEqual({ response: 'yesButtonClicked' })
      expect(unattendedRun.onBlockedCommand).toHaveBeenCalledTimes(1)
    })

    it('fails the run at any prompt that needs a person', async () => {
      await expect(task.answerAskUnattended(unattendedRun, 'ssh_con_failed', 'refused')).rejects.toThrow(
        'Unattended run stopped at prompt: ssh_con_failed'
      )
      await expect(task.answerAskUnattended(unattendedRun, 'api_req_failed')).rejects.toThrow()

      expect(unattendedRun.onFinished).toHaveBeenNthCalledWith(1, { status: 'failed', error: 'ssh_con_failed: refused' })
      expect(unattendedRun.onFinished).toHaveBeenNthCalledWith(2, { status: 'failed', error: 'api_req_failed' })
      expect(task.abortTask).toHaveBeenCalledTimes(2)
    })

    it('ask answers without waiting for a user', async () => {
      task.abort = false
      task.addToChatermMessages = vi.fn().mockResolvedValue(undefined)
      task.postStateToWebview = vi.fn().mockResolvedValue(undefined)

      await expect(task.ask('followup', '{}')).resolves.toEqual({ response: 'noButtonClicked' })
    })

    it.each([
      // [allowWrites, needsSecurityApproval, requiresApprovalPerLLM, command, refused]
      [false, false, false, 'df -h', false],
      [false, false, true, 'df -h', true],
      [false, false, false, 'systemctl restart nginx', true],
      [true, false, true, 'systemctl restart nginx', false],
      [true, true, false, 'rm -rf /', true],
      [false, true, false, 'df -h', true]
    ])('command policy: allowWrites=%s security=%s llmFlag=%s %s -> refused=%s', (allowWrites, security, llmFlag, command, refused) => {
      unattendedRun.allowWrites = allowWrites
      const refusal = task.getUnattendedCommandRefusal(unattendedRun, command, security, llmFlag)
      expect(refusal !== null).toBe(refused)
    })

    describe('handleExecuteCommandToolUse', () => {
      const block = (command: string, requiresApproval = 'false') => ({
        type: 'tool_use',
        name: 'execute_command',
        params: { command, ip: '10.0.0.1', requires_approval: requiresApproval },
        partial: false
      })

      beforeEach(() => {
        task.handleExecuteCommandToolUse = Task.prototype['handleExecuteCommandToolUse']
        task.performCommandSecurityCheck = vi.fn().mockResolvedValue({ needsSecurityApproval: false, securityMessage: '', shouldReturn: false })
        task.buildHostInfo = vi.fn(() => undefined)
        task.removeLastPartialMessageIfExistsWithType = vi.fn()
        task.pushToolResult = vi.fn().mockResolvedValue(undefined)
        task.executeCommandTool = vi.fn().mockResolvedValue('output')
        task.captureExecuteCommandUsage = vi.fn()
        task.askApproval = vi.fn()
        task.autoApprovalSettings = { enabled: true, actions: { executeSafeCommands: true, executeAllCommands: true }, enableNotifications: false }
      })

      it('runs a read-only command without asking', async () => {
        await task.handleExecuteCommandToolUse(block('df -h'))

        expect(task.askApproval).not.toHaveBeenCalled()
        expect(task.say).toHaveBeenCalledWith('command', 'df -h', false, undefined)
        expect(task.executeCommandTool).toHaveBeenCalledWith('df -h', '10.0.0.1')
      })

      it('refuses a write command even when global auto-approval allows all commands', async () => {
        await task.handleExecuteCommandToolUse(block('systemctl restart nginx', 'true'))

        expect(task.executeCommandTool).not.toHaveBeenCalled()
        expect(task.askApproval).not.toHaveBeenCalled()
        expect(unattendedRun.onBlockedCommand).toHaveBeenCalledWith('systemctl restart nginx')
        expect(task.say).toHaveBeenCalledWith('command_blocked', expect.stringContaining('read-only mode'), false)
        expect(task.pushToolResult).toHaveBeenCalledWith('[mock-tool]', expect.stringContaining('ERR:Refused'))
      })

      it('runs a write command when writes are allowed', async () => {
        unattendedRun.allowWrites = true

        await task.handleExecuteCommandToolUse(block('systemctl restart nginx', 'true'))

        expect(task.executeCommandTool).toHaveBeenCalledWith('systemctl restart nginx', '10.0.0.1')
        expect(unattendedRun.onBlockedCommand).not.toHaveBeenCalled()
      })
    })

    it('refuses write_to_file in read-only mode', async () => {
      task.pushToolResult = vi.fn().mockResolvedValue(undefined)
      task.executeCommandInRemoteServer = vi.fn()

      task.handleWriteToFileToolUse = Task.prototype['handleWriteToFileToolUse']
      await task.handleWriteToFileToolUse({ name: 'write_to_file', params: { path: '/etc/x', content: 'a', ip: '10.0.0.1' } })

      expect(task.executeCommandInRemoteServer).not.toHaveBeenCalled()
      expect(unattendedRun.onBlockedCommand).toHaveBeenCalledWith('write_to_file /etc/x')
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
