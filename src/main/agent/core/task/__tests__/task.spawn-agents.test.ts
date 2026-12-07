import { beforeEach, describe, expect, it, vi } from 'vitest'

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

import { Task } from '../index'
import { messagesEN } from '../messages'
import { HostResolutionError } from '../host-resolver'
import type { SubagentRunHandler } from '../subagents'

const hostOf = (address: string) => ({ host: address, uuid: `uuid-${address}`, connection: 'ssh' })
const AGENTS = JSON.stringify([
  { host: '10.0.0.1', task: 'check disk' },
  { host: '10.0.0.2', task: 'check memory' }
])
const block = (agents: string | undefined = AGENTS) => ({ type: 'tool_use', name: 'spawn_agents', params: { agents }, partial: false })

describe('Task spawn_agents', () => {
  let task: any
  let started: Array<{ taskId: string; hosts: unknown[]; modelName: string; handler: SubagentRunHandler }>

  /** Finish every started subagent with a numbered report. */
  const finishAll = () => started.forEach((s, i) => s.handler.onFinished({ status: 'success', result: `report ${i + 1}` }))
  const toolResult = () => task.pushToolResult.mock.calls.at(-1)[1] as string

  beforeEach(() => {
    vi.clearAllMocks()
    started = []
    task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.taskId = 'parent'
    task.abort = false
    task.messages = messagesEN
    task.consecutiveMistakeCount = 0
    task.pendingInjectedMessages = []
    task.chatermMessages = []
    task.unattendedRun = undefined
    task.autoApprovalSettings = { enabled: true, actions: { executeSafeCommands: true } }
    task.api = { getModel: () => ({ id: 'model-x' }) }
    task.responseFormatter = { toolError: (message: string) => `ERROR: ${message}` }
    task.remoteTerminalManager = { disposeAll: vi.fn() }
    task.backgroundCommands = { stopAll: vi.fn(), size: 0 }
    task.getChatSettings = vi.fn().mockResolvedValue({ mode: 'agent' })
    task.resolveTargetHost = vi.fn(async (address: string) => hostOf(address))
    task.say = vi.fn().mockResolvedValue(undefined)
    task.ask = vi.fn()
    task.recordFollowupAnswer = vi.fn().mockResolvedValue(undefined)
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)
    task.handleToolError = vi.fn().mockResolvedValue(undefined)
    task.subagentLauncher = {
      start: vi.fn(async (input) => {
        started.push(input)
        // Reports arrive once every subagent is running.
        if (started.length === 2) queueMicrotask(finishAll)
      }),
      stop: vi.fn(async () => undefined)
    }
  })

  it('runs one subagent per host on the model of the task and returns every report', async () => {
    await task.handleSpawnAgentsToolUse(block())

    expect(started.map((s) => s.hosts)).toEqual([[hostOf('10.0.0.1')], [hostOf('10.0.0.2')]])
    expect(started.every((s) => s.modelName === 'model-x' && s.handler.allowWrites === false)).toBe(true)
    expect(task.ask).not.toHaveBeenCalled()
    expect(toolResult()).toContain('## 10.0.0.1 (success')
    expect(toolResult()).toContain('report 2')
    // One message lists the subagents: shown as running first, updated as each finishes, then closed.
    const shown = task.say.mock.calls.map(([type, text, partial]: [string, string, boolean]) => ({
      type,
      partial,
      statuses: JSON.parse(text).map((info: { status: string }) => info.status)
    }))
    expect(shown).toEqual([
      { type: 'subagents', partial: true, statuses: ['running', 'running'] },
      { type: 'subagents', partial: true, statuses: ['success', 'running'] },
      { type: 'subagents', partial: true, statuses: ['success', 'success'] },
      { type: 'subagents', partial: false, statuses: ['success', 'success'] }
    ])
    expect(JSON.parse(task.say.mock.calls[0][1])[0]).toMatchObject({ taskId: started[0].taskId, host: '10.0.0.1', task: 'check disk' })
    expect(task.cancelSubagents).toBeUndefined()
  })

  it.each([
    ['outside agent mode', (t: any) => t.getChatSettings.mockResolvedValue({ mode: 'cmd' })],
    ['inside a subagent or scheduled task', (t: any) => (t.unattendedRun = { allowWrites: false })],
    ['without a launcher', (t: any) => (t.subagentLauncher = undefined)]
  ])('is unavailable %s', async (_name, arrange) => {
    const launcher = task.subagentLauncher
    arrange(task)

    await task.handleSpawnAgentsToolUse(block())

    expect(launcher.start).not.toHaveBeenCalled()
    expect(toolResult()).toBe(`ERROR: ${messagesEN.subagentsUnavailable}`)
  })

  it.each([
    ['malformed agents', 'not json', undefined, 'agents must be a JSON array'],
    ['an unknown host', AGENTS, async () => undefined, 'host 10.0.0.1 is not a managed host'],
    ['an ambiguous host', AGENTS, async () => Promise.reject(new HostResolutionError('2 hosts share 10.0.0.1')), '2 hosts share 10.0.0.1'],
    ['a non-error rejection', AGENTS, async () => Promise.reject('lookup failed'), 'lookup failed']
  ])('reports %s to the model without starting anything', async (_name, agents, resolve, reason) => {
    if (resolve) task.resolveTargetHost = vi.fn(resolve)

    await task.handleSpawnAgentsToolUse(block(agents))

    expect(task.subagentLauncher.start).not.toHaveBeenCalled()
    expect(task.consecutiveMistakeCount).toBe(1)
    expect(toolResult()).toContain(`ERROR: ${reason}`)
  })

  describe('when read-only commands are not run automatically', () => {
    beforeEach(() => {
      task.autoApprovalSettings = { enabled: true, actions: { executeSafeCommands: false } }
    })

    it('asks once and starts after the user agrees', async () => {
      task.ask.mockResolvedValue({ text: messagesEN.subagentsApprove })

      await task.handleSpawnAgentsToolUse(block())

      const question = JSON.parse(task.ask.mock.calls[0][1])
      expect(task.ask.mock.calls[0][0]).toBe('followup')
      expect(question.question).toContain('Start 2 read-only subagents')
      expect(question.options).toEqual([messagesEN.subagentsApprove, messagesEN.subagentsReject])
      expect(task.recordFollowupAnswer).toHaveBeenCalledWith(question, { selected: messagesEN.subagentsApprove })
      expect(started).toHaveLength(2)
    })

    it.each([
      ['declines', messagesEN.subagentsReject, { selected: messagesEN.subagentsReject }, messagesEN.subagentsRejected],
      ['skips the question', undefined, { skipped: true }, messagesEN.subagentsRejected],
      [
        'answers with something else',
        'only web-1 please',
        { selected: 'only web-1 please' },
        `${messagesEN.subagentsRejected}\n<feedback>\nonly web-1 please\n</feedback>`
      ]
    ])('starts nothing when the user %s', async (_name, text, answer, result) => {
      task.ask.mockResolvedValue({ text })

      await task.handleSpawnAgentsToolUse(block())

      expect(task.recordFollowupAnswer).toHaveBeenCalledWith(expect.anything(), answer)
      expect(task.subagentLauncher.start).not.toHaveBeenCalled()
      expect(toolResult()).toBe(result)
    })

    it('also asks when auto approval is switched off altogether', async () => {
      task.autoApprovalSettings = { enabled: false, actions: { executeSafeCommands: true } }
      task.ask.mockResolvedValue({ text: messagesEN.subagentsReject })

      await task.handleSpawnAgentsToolUse(block())

      expect(task.ask).toHaveBeenCalledTimes(1)
    })
  })

  it.each([['abortTask'], ['gracefulAbortTask']])('%s stops the running subagents', async (method) => {
    task.subagentLauncher.start = vi.fn(async (input) => {
      started.push(input)
      if (started.length === 2) queueMicrotask(() => void task[method]().catch(() => undefined))
    })

    await task.handleSpawnAgentsToolUse(block())

    expect(task.subagentLauncher.stop).toHaveBeenCalledTimes(2)
    expect(toolResult()).toContain('## 10.0.0.1 (cancelled')
    expect(toolResult()).toContain('## 10.0.0.2 (cancelled')
  })

  describe('when the task is stopped while subagents run', () => {
    const stopOnceRunning = () => {
      task.say = vi.fn(async (type: string, text: string, partial: boolean) => {
        if (task.abort) throw new Error('Chaterm instance aborted')
        task.chatermMessages = [{ ts: 7, type: 'say', say: type, text, partial }]
      })
      task.saveChatermMessagesAndUpdateHistory = vi.fn().mockResolvedValue(undefined)
      task.postMessageToWebview = vi.fn().mockResolvedValue(undefined)
      task.subagentLauncher.start = vi.fn(async (input) => {
        started.push(input)
        // Stop a moment later, once the list of running subagents has been shown.
        if (started.length === 2) {
          setTimeout(() => {
            task.abort = true
            task.cancelSubagents()
          }, 0)
        }
      })
    }

    it('records the final states on the message, which can no longer be updated the usual way', async () => {
      stopOnceRunning()

      await task.handleSpawnAgentsToolUse(block())

      const [message] = task.chatermMessages
      expect(message.partial).toBe(false)
      expect(JSON.parse(message.text).map((info: { status: string }) => info.status)).toEqual(['cancelled', 'cancelled'])
      expect(task.saveChatermMessagesAndUpdateHistory).toHaveBeenCalledTimes(1)
      expect(task.postMessageToWebview).toHaveBeenCalledWith({ type: 'subagentsUpdated', messageTs: 7, text: message.text })
    })

    it('has nothing to record when the message was never shown', async () => {
      stopOnceRunning()
      task.say = vi.fn().mockRejectedValue(new Error('display failed'))
      task.chatermMessages = []

      await task.handleSpawnAgentsToolUse(block())

      expect(task.postMessageToWebview).not.toHaveBeenCalled()
    })
  })

  it('stops the subagents that are still running when the tool fails part way', async () => {
    task.pushToolResult = vi.fn().mockRejectedValue(new Error('Chaterm instance aborted'))
    // The status message failing to show must not fail the tool.
    task.say = vi.fn().mockRejectedValue(new Error('display failed'))

    await task.handleSpawnAgentsToolUse(block())

    expect(task.handleToolError).toHaveBeenCalledWith('[spawn_agents]', 'spawning agents', expect.any(Error))
    expect(task.cancelSubagents).toBeUndefined()
  })

  it('shows the list of subagents as soon as it is opened, not only once the first of them finishes', async () => {
    // Use the real say(): a new partial message reaches the chat only when it is posted explicitly.
    delete task.say
    task.chatermMessages = []
    task.addToChatermMessages = vi.fn(async (message) => {
      task.chatermMessages.push(message)
    })
    task.postStateToWebview = vi.fn().mockResolvedValue(undefined)
    task.postMessageToWebview = vi.fn().mockResolvedValue(undefined)

    await task.say('subagents', '[{"status":"running"}]', true)

    expect(task.postMessageToWebview).toHaveBeenCalledWith({
      type: 'partialMessage',
      partialMessage: expect.objectContaining({ say: 'subagents', text: '[{"status":"running"}]', partial: true })
    })
  })

  it('handleToolUse dispatches spawn_agents', async () => {
    task.handleSpawnAgentsToolUse = vi.fn().mockResolvedValue(undefined)
    task.workspace = 'server'
    task.didRejectTool = false
    task.didAlreadyUseTool = false
    task.userMessageContent = []

    await task.handleToolUse(block())

    expect(task.handleSpawnAgentsToolUse).toHaveBeenCalledTimes(1)
  })
})
