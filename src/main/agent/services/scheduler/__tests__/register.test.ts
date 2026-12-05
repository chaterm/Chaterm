import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers, dbService, showSystemNotificationMock } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  dbService: {
    listScheduledTasks: vi.fn(() => []),
    getScheduledTask: vi.fn(),
    saveScheduledTask: vi.fn(() => ({ id: 'task-1' })),
    deleteScheduledTask: vi.fn(),
    startScheduledTaskRun: vi.fn((scheduledTaskId: string, chatTaskId: string) => ({ id: 'run-1', scheduledTaskId, chatTaskId })),
    finishScheduledTaskRun: vi.fn(),
    listScheduledTaskRuns: vi.fn(() => []),
    failInterruptedScheduledTaskRuns: vi.fn()
  },
  showSystemNotificationMock: vi.fn(async () => undefined)
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => handlers.set(channel, handler) }
}))
vi.mock('../../../../storage/database', () => ({ ChatermDatabaseService: { getInstance: vi.fn(async () => dbService) } }))
vi.mock('@integrations/notifications', () => ({ showSystemNotification: showSystemNotificationMock }))

import { registerScheduledTasks } from '../register'

const task = {
  id: 'task-1',
  name: 'Disk check',
  prompt: 'Check disk usage',
  hosts: [{ host: '10.0.0.1', uuid: 'asset-1', connection: 'personal' }],
  schedule: { kind: 'daily', time: '08:00' },
  enabled: true,
  allowWrites: false,
  modelName: 'my-model',
  timeoutMinutes: 15,
  createdAt: 1,
  updatedAt: 1
}

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

describe('registerScheduledTasks', () => {
  let controller: { initTask: ReturnType<typeof vi.fn>; clearTask: ReturnType<typeof vi.fn> } | undefined
  let runner: ReturnType<typeof registerScheduledTasks>

  beforeEach(() => {
    vi.clearAllMocks()
    handlers.clear()
    controller = { initTask: vi.fn(async () => undefined), clearTask: vi.fn(async () => undefined) }
    dbService.getScheduledTask.mockReturnValue(task)
    runner = registerScheduledTasks(() => controller as never)
    runner.stop()
  })

  it('starts an unattended server task through the controller', async () => {
    await invoke('scheduled-tasks:run-now', 'task-1')

    expect(controller!.initTask).toHaveBeenCalledWith(
      task.hosts,
      expect.stringContaining('Check disk usage'),
      expect.any(String),
      undefined,
      'my-model',
      'server',
      undefined,
      expect.objectContaining({ allowWrites: false })
    )
  })

  it('records a failed run, notifies and releases the chat task when the controller is not ready', async () => {
    controller = undefined

    await invoke('scheduled-tasks:run-now', 'task-1')

    expect(dbService.finishScheduledTaskRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ status: 'failed', error: 'Agent controller is not ready' })
    )
    expect(showSystemNotificationMock).toHaveBeenCalledWith(expect.objectContaining({ subtitle: 'Scheduled task failed: Disk check' }))
  })

  it('serves list, save, delete and run history over IPC', async () => {
    await invoke('scheduled-tasks:list')
    await expect(invoke('scheduled-tasks:save', task, undefined)).resolves.toBe('task-1')
    await invoke('scheduled-tasks:save', task, 'task-1')
    await invoke('scheduled-tasks:delete', 'task-1')
    await invoke('scheduled-tasks:list-runs', 'task-1')

    expect(dbService.listScheduledTasks).toHaveBeenCalled()
    expect(dbService.saveScheduledTask).toHaveBeenNthCalledWith(1, expect.objectContaining({ name: 'Disk check' }), undefined)
    expect(dbService.saveScheduledTask).toHaveBeenNthCalledWith(2, expect.objectContaining({ name: 'Disk check' }), 'task-1')
    expect(dbService.deleteScheduledTask).toHaveBeenCalledWith('task-1')
    expect(dbService.listScheduledTaskRuns).toHaveBeenCalledWith('task-1', undefined)
  })

  it('rejects ids that are not non-empty strings', () => {
    expect(() => invoke('scheduled-tasks:delete', 42)).toThrow('Invalid scheduled task id')
    expect(() => invoke('scheduled-tasks:save', task, '')).toThrow('Invalid scheduled task id')
  })
})
