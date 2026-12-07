import { describe, it, expect, vi, beforeEach } from 'vitest'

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
vi.mock('@services/telemetry/TelemetryService', () => ({ telemetryService: { captureTaskFeedback: vi.fn(), captureTaskCompleted: vi.fn() } }))
vi.mock('@api/index', () => ({
  ApiHandler: class {},
  buildApiHandler: vi.fn(() => ({}))
}))
vi.mock('@integrations/notifications', () => ({ showSystemNotification: vi.fn() }))
vi.mock('@integrations/notifications/webhook', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@integrations/notifications/webhook')>()),
  notifyChannels: vi.fn(async () => undefined)
}))
vi.mock('@core/storage/state', () => ({
  getGlobalState: vi.fn(async (key?: string) => {
    if (key === 'chatSettings') {
      return { mode: 'agent' }
    }
    if (key === 'autoApprovalSettings') {
      return {
        version: 1,
        enabled: false,
        actions: {
          readFiles: false,
          editFiles: false,
          executeSafeCommands: false,
          executeAllCommands: false,
          autoExecuteReadOnlyCommands: false
        },
        enableNotifications: false,
        favorites: []
      }
    }
    return undefined
  }),
  getUserConfig: vi.fn(async () => ({ language: 'en-US' }))
}))
vi.mock('../../services/todo_tool_call_tracker', () => ({
  TodoToolCallTracker: { recordToolCall: vi.fn(async () => undefined) }
}))

import { Task } from '../index'
import { showSystemNotification } from '@integrations/notifications'
import { notifyChannels } from '@integrations/notifications/webhook'

describe('Task interactive command notification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not send interactive_command_notification for interactive commands', async () => {
    const task = Object.create((Task as unknown as { prototype: object }).prototype) as any

    task.taskId = 'task-1'
    task.messages = { interactiveCommandNotification: 'placeholder' }
    task.autoApprovalSettings = {
      version: 1,
      enabled: false,
      actions: {
        readFiles: false,
        editFiles: false,
        executeSafeCommands: false,
        executeAllCommands: false,
        autoExecuteReadOnlyCommands: false
      },
      enableNotifications: false,
      favorites: []
    }
    task.readOnlyCommandsAutoApproved = false
    task.consecutiveMistakeCount = 0
    task.hostColorMap = new Map()

    task.getToolDescription = vi.fn(() => '[execute_command for test]')
    task.performCommandSecurityCheck = vi.fn(async () => ({
      needsSecurityApproval: false,
      securityMessage: '',
      shouldReturn: false
    }))
    task.shouldAutoApproveTool = vi.fn(() => true)
    task.removeLastPartialMessageIfExistsWithType = vi.fn()
    task.say = vi.fn(async () => undefined)
    task.askApproval = vi.fn(async () => true)
    task.executeCommandTool = vi.fn(async () => '')
    task.pushToolResult = vi.fn()
    task.addTodoStatusUpdateReminder = vi.fn(async () => undefined)
    task.saveCheckpoint = vi.fn(async () => undefined)
    task.showNotificationIfNeeded = vi.fn()

    const block = {
      name: 'execute_command',
      params: {
        command: 'ls',
        ip: '127.0.0.1',
        requires_approval: 'false',
        interactive: 'true'
      },
      partial: false
    }

    await task.handleExecuteCommandToolUse(block)

    const interactiveCalls = (task.say as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter(
      (call) => call[0] === 'interactive_command_notification'
    )
    expect(interactiveCalls).toHaveLength(0)
  })

  it('notifies for manual approval when auto-approval is disabled', () => {
    const task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.taskId = 'task-approval'
    task.autoApprovalSettings = {
      enabled: false,
      enableNotifications: true
    }
    task.showNotificationIfNeeded('Chaterm needs your approval: df -hT')

    expect(showSystemNotification).toHaveBeenCalledWith({
      subtitle: expect.any(Function),
      message: 'df -hT',
      taskId: 'task-approval'
    })
    const { subtitle } = vi.mocked(showSystemNotification).mock.calls[0][0] as unknown as {
      subtitle: (texts: { approvalRequired: string }) => string
    }
    expect(subtitle({ approvalRequired: '需要審批' })).toBe('需要審批')
    expect(notifyChannels).toHaveBeenCalledWith('aiApprovalRequired', { title: expect.any(Function), message: '```\ndf -hT\n```' })
    const { title } = vi.mocked(notifyChannels).mock.calls[0][1] as { title: (texts: { approvalRequired: string }) => string }
    expect(title({ approvalRequired: '需要審批' })).toBe('需要審批')
  })

  it('sends the completion result to the notification channels as markdown, to be shortened over 1500 bytes', async () => {
    const task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.taskId = 'task-done'
    task.autoApprovalSettings = { enableNotifications: false }
    task.chatermMessages = []
    task.getToolDescription = vi.fn(() => '[attempt_completion]')
    task.say = vi.fn(async () => undefined)
    task.saveCheckpoint = vi.fn(async () => undefined)
    task.doesLatestTaskCompletionHaveNewChanges = vi.fn(async () => false)
    task.saveChatermMessagesAndUpdateHistory = vi.fn(async () => undefined)
    task.completeAllInProgressTodos = vi.fn(async () => undefined)
    task.clearEphemeralToolResults = vi.fn(async () => undefined)
    task.ask = vi.fn(async () => ({ response: 'yesButtonClicked' }))
    task.pushToolResult = vi.fn(async () => undefined)
    const result = '| Item | Result |\n|---|---|\n| Root | 53% |'

    await task.handleAttemptCompletionToolUse({ name: 'attempt_completion', params: { result }, partial: false })

    expect(notifyChannels).toHaveBeenCalledWith('aiTaskCompleted', { title: expect.any(Function), message: result }, undefined, 1500)
    const { title } = vi.mocked(notifyChannels).mock.calls[0][1] as { title: (texts: { taskCompleted: string }) => string }
    expect(title({ taskCompleted: 'Task completed' })).toBe('Task completed')
  })

  it('does not announce an approval to the notification channels during an unattended run', () => {
    const task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.autoApprovalSettings = { enableNotifications: false }
    task.unattendedRun = { allowWrites: false, onBlockedCommand: vi.fn(), onFinished: vi.fn() }

    task.showNotificationIfNeeded('Chaterm needs your approval: df -hT')

    expect(notifyChannels).not.toHaveBeenCalled()
  })
})
