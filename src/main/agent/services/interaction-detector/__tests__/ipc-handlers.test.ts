import { describe, it, expect, vi, beforeEach } from 'vitest'

const { ipcMainMock, webContentsMock, taskMock } = vi.hoisted(() => ({
  ipcMainMock: {
    handle: vi.fn(),
    on: vi.fn()
  },
  webContentsMock: {
    getAllWebContents: vi.fn(() => [])
  },
  taskMock: {
    getCommandContext: vi.fn()
  }
}))

vi.mock('electron', () => ({
  ipcMain: ipcMainMock,
  webContents: webContentsMock,
  default: {
    ipcMain: ipcMainMock,
    webContents: webContentsMock
  }
}))

vi.mock('../../../core/task', () => ({
  Task: taskMock
}))

describe('interaction-detector ipc-handlers', () => {
  let handlers: Map<string, (...args: any[]) => any>

  beforeEach(async () => {
    vi.clearAllMocks()
    handlers = new Map()

    ipcMainMock.handle.mockImplementation((channel: string, handler: (...args: any[]) => any) => {
      handlers.set(channel, handler)
    })

    const { setupInteractionIpcHandlers } = await import('../ipc-handlers')
    setupInteractionIpcHandlers()
  })

  it('resumes detection even when sendInput fails for non-pager interactions', async () => {
    const onResume = vi.fn()
    const sendInput = vi.fn().mockResolvedValue({ success: false, error: 'write-failed', code: 'write-failed' })

    taskMock.getCommandContext.mockReturnValue({
      commandId: 'cmd-1',
      taskId: 'task-1',
      sendInput,
      onResume
    })

    const handler = handlers.get('submit-interaction')!
    const result = await handler({}, { commandId: 'cmd-1', input: 'y', appendNewline: true, interactionType: 'confirm' })

    expect(onResume).toHaveBeenCalled()
    expect(result.success).toBe(false)
  })

  it('passes the password flag before the write and keeps write errors private', async () => {
    const secret = 'fixture.password'
    const sendInput = vi.fn().mockRejectedValue(new Error('write failed for ' + secret))
    taskMock.getCommandContext.mockReturnValue({ sendInput })
    const result = await handlers.get('submit-interaction')!(
      {},
      { commandId: 'cmd-1', input: secret, appendNewline: true, interactionType: 'password' }
    )
    expect(sendInput).toHaveBeenCalledWith(secret + '\n', 'password')
    expect(result).toMatchObject({ success: false, code: 'write-failed' })
    expect(result.error).not.toContain(secret)
  })

  it('returns the Ctrl+C write failure from the cancel handler', async () => {
    const cancel = vi.fn().mockResolvedValue({ success: false, error: 'stream closed', code: 'closed' })

    taskMock.getCommandContext.mockReturnValue({
      commandId: 'cmd-1',
      taskId: 'task-1',
      cancel
    })

    const handler = handlers.get('cancel-interaction')!
    const result = await handler({}, 'cmd-1')

    expect(cancel).toHaveBeenCalled()
    expect(result).toEqual({ success: false, error: 'stream closed', code: 'closed' })
  })

  it('moves a command to the background and reports why it cannot', async () => {
    const handler = handlers.get('background-command')!

    const background = vi.fn().mockReturnValue({ success: true })
    taskMock.getCommandContext.mockReturnValue({ commandId: 'cmd-1', taskId: 'task-1', sendInput: vi.fn(), background })
    await expect(handler({}, 'cmd-1')).resolves.toEqual({ success: true })
    expect(background).toHaveBeenCalledTimes(1)

    background.mockReturnValue({ success: false, error: 'shared shell' })
    await expect(handler({}, 'cmd-1')).resolves.toEqual({ success: false, error: 'shared shell' })

    taskMock.getCommandContext.mockReturnValue({ commandId: 'cmd-1', taskId: 'task-1', sendInput: vi.fn() })
    await expect(handler({}, 'cmd-1')).resolves.toEqual({ success: false, error: 'This command cannot run in the background' })
  })

  it('sends command activity to every window', async () => {
    const windows = [{ send: vi.fn() }, { send: vi.fn() }]
    webContentsMock.getAllWebContents.mockReturnValue(windows as any)
    const activity = { commandId: 'cmd-1', taskId: 'task-1', startedAt: 1, lastOutputAt: null, running: true }

    const { broadcastCommandActivity } = await import('../ipc-handlers')
    broadcastCommandActivity(activity)

    for (const wc of windows) {
      expect(wc.send).toHaveBeenCalledWith('command-activity', activity)
    }
  })
})
