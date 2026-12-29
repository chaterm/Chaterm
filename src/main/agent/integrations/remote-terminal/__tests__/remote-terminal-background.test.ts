import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire, Module } from 'module'

const require = createRequire(import.meta.url)
const electronPath = require.resolve('electron')
const mockElectronModule = new Module(electronPath)
mockElectronModule.filename = electronPath
mockElectronModule.loaded = true
mockElectronModule.exports = {
  app: { getAppPath: () => process.cwd() },
  webContents: { getFocusedWebContents: vi.fn() }
}
require.cache[electronPath] = mockElectronModule

vi.mock('electron', () => ({
  app: { getAppPath: () => process.cwd() },
  webContents: { getFocusedWebContents: vi.fn() }
}))

const remoteSshExecStreamMock = vi.fn()
const isWakeupSessionMock = vi.fn().mockReturnValue(false)

vi.mock('../../../../ssh/agentHandle', () => ({
  remoteSshConnect: vi.fn(),
  remoteSshExecStream: (...args: unknown[]) => remoteSshExecStreamMock(...args),
  remoteSshDisconnect: vi.fn(),
  handleRemoteExecInput: vi.fn().mockReturnValue({ success: true }),
  isWakeupSession: (...args: unknown[]) => isWakeupSessionMock(...args),
  openWakeupShell: vi.fn(),
  findWakeupConnectionInfoByHost: vi.fn().mockReturnValue(null)
}))

vi.mock('../../../../ssh/capabilityRegistry', () => ({
  capabilityRegistry: { getBastion: vi.fn() },
  BastionErrorCode: {
    CAPABILITY_NOT_FOUND: 'BASTION_CAPABILITY_NOT_FOUND',
    AGENT_EXEC_UNAVAILABLE: 'BASTION_AGENT_EXEC_UNAVAILABLE'
  }
}))

vi.mock('../jumpserverHandle', () => ({
  handleJumpServerConnection: vi.fn(),
  jumpserverShellStreams: new Map(),
  jumpserverMarkedCommands: new Map()
}))

const registerCommandContextMock = vi.fn()
const unregisterCommandContextMock = vi.fn()
const broadcastCommandActivityMock = vi.fn()

vi.mock('../../../services/interaction-detector/ipc-handlers', () => ({
  registerCommandContext: (...args: unknown[]) => registerCommandContextMock(...args),
  unregisterCommandContext: (...args: unknown[]) => unregisterCommandContextMock(...args),
  broadcastInteractionNeeded: vi.fn(),
  broadcastInteractionSuppressed: vi.fn(),
  broadcastInteractionClosed: vi.fn(),
  broadcastTuiDetected: vi.fn(),
  broadcastAlternateScreenEntered: vi.fn(),
  broadcastCommandActivity: (...args: unknown[]) => broadcastCommandActivityMock(...args),
  generateCommandId: () => 'cmd-1'
}))

type ExecArgs = [string, string, (chunk: string) => void, number | undefined, (stream: { close: () => void }) => void]

const terminalInfo = (sshType?: string) => ({
  id: 1,
  sessionId: 'session-1',
  busy: false,
  lastCommand: '',
  connectionInfo: { sshType },
  terminal: { show: () => {} }
})

describe('RemoteTerminalProcess background commands', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isWakeupSessionMock.mockReturnValue(false)
    // The command keeps running until the test ends it
    remoteSshExecStreamMock.mockImplementation(() => new Promise(() => {}))
  })

  const runSshCommand = async () => {
    const { RemoteTerminalManager } = await import('../index')
    const manager = new RemoteTerminalManager(true)
    const process = manager.runCommand(terminalInfo() as never, 'tail -f app.log', undefined, { taskId: 'task-1' })
    process.catch(() => {})
    await vi.waitFor(() => expect(remoteSshExecStreamMock).toHaveBeenCalled())
    return { process, execArgs: remoteSshExecStreamMock.mock.calls[0] as ExecArgs }
  }

  it('lets a plain SSH command go to the background and keeps emitting its output', async () => {
    const { process, execArgs } = await runSshCommand()
    expect(broadcastCommandActivityMock).toHaveBeenLastCalledWith(expect.objectContaining({ running: true, canBackground: true }))

    const context = registerCommandContextMock.mock.calls[0][0]
    const backgrounded = vi.fn()
    const lines: string[] = []
    process.on('backgrounded', backgrounded)
    process.on('line', (line: string) => lines.push(line))

    expect(context.background()).toEqual({ success: true })

    expect(backgrounded).toHaveBeenCalledTimes(1)
    // The command no longer takes input or shows as running
    expect(unregisterCommandContextMock).toHaveBeenCalledWith('cmd-1')
    expect(broadcastCommandActivityMock).toHaveBeenLastCalledWith(expect.objectContaining({ running: false }))

    broadcastCommandActivityMock.mockClear()
    execArgs[2]('later output\n')
    expect(lines).toEqual(['later output'])
    expect(broadcastCommandActivityMock).not.toHaveBeenCalled()
  })

  it('keeps detecting prompts without broadcasting a foreground interaction', async () => {
    const { process, execArgs } = await runSshCommand()
    const close = vi.fn()
    execArgs[4]({ close })
    const prompt = vi.fn()
    process.on('interaction-needed', prompt)
    process.once('background-input-required', () => process.stopBackground())
    expect(process.moveToBackground()).toEqual({ success: true })
    broadcastCommandActivityMock.mockClear()
    execArgs[2]('[sudo] pass')
    execArgs[2]('word for fixture: ')
    expect(prompt).not.toHaveBeenCalled()
    expect(broadcastCommandActivityMock).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledOnce()
  })

  it('keeps a pending interaction on its own foreground channel', async () => {
    const { process, execArgs } = await runSshCommand()
    execArgs[2]('Password: ')
    expect(process.moveToBackground().success).toBe(false)
    expect(unregisterCommandContextMock).not.toHaveBeenCalled()
    process.forceTerminate()
  })

  it('stops a background command by closing its own channel', async () => {
    const { process, execArgs } = await runSshCommand()
    const close = vi.fn()
    execArgs[4]({ close })
    const lines: string[] = []
    process.on('line', (line: string) => lines.push(line))

    process.moveToBackground()
    process.stopBackground()

    expect(close).toHaveBeenCalledTimes(1)
    execArgs[2]('output after stop\n')
    expect(lines).toEqual([])
  })

  it('tolerates a channel that fails to close', async () => {
    const { process, execArgs } = await runSshCommand()
    execArgs[4]({
      close: () => {
        throw new Error('already closed')
      }
    })

    expect(() => process.stopBackground()).not.toThrow()
  })

  it.each([
    ['a JumpServer session', 'jumpserver', false],
    ['a wakeup session', undefined, true]
  ])('refuses to background a command on %s, which shares one shell', async (_name, sshType, isWakeup) => {
    isWakeupSessionMock.mockReturnValue(isWakeup)
    const { RemoteTerminalManager } = await import('../index')
    const manager = new RemoteTerminalManager(true)
    const process = manager.runCommand(terminalInfo(sshType) as never, 'tail -f app.log', undefined, { taskId: 'task-1' })
    process.catch(() => {})
    const backgrounded = vi.fn()
    process.on('backgrounded', backgrounded)

    expect(broadcastCommandActivityMock).toHaveBeenLastCalledWith(expect.objectContaining({ canBackground: false }))
    expect(process.moveToBackground().success).toBe(false)
    expect(backgrounded).not.toHaveBeenCalled()
    expect(unregisterCommandContextMock).not.toHaveBeenCalled()
  })
})
