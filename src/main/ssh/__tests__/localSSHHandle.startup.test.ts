import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as os from 'os'

const ipcHandleMock = vi.hoisted(() => vi.fn())
const spawnMock = vi.hoisted(() => vi.fn())
const findOnWindowsPathMock = vi.hoisted(() => vi.fn(() => null))
const originalEnv = { ...process.env }

vi.mock('electron', () => ({
  ipcMain: { handle: ipcHandleMock },
  BrowserWindow: { getAllWindows: vi.fn(() => []) }
}))

vi.mock('node-pty', () => ({
  spawn: spawnMock
}))

vi.mock('../../services/enterpriseUsageStatsService', () => ({
  enterpriseUsageStatsService: { captureEvent: vi.fn() }
}))

// Keep the real Windows path rules, but never run where.exe against the runner's PATH.
vi.mock(import('../../agent/integrations/local-terminal/windowsShell'), async (importOriginal) => ({
  ...(await importOriginal()),
  findOnWindowsPath: findOnWindowsPathMock
}))

vi.mock('os', async () => {
  const actual = await vi.importActual<typeof import('os')>('os')
  return {
    ...actual,
    platform: vi.fn(() => 'darwin'),
    homedir: vi.fn(() => '/Users/test')
  }
})

vi.mock('../../agent/core/storage/state', () => ({
  getUserConfig: vi.fn().mockResolvedValue({ language: 'zh-CN' })
}))

describe('localSSHHandle - local shell startup', () => {
  beforeEach(() => {
    process.env = { ...originalEnv }
    vi.resetModules()
    ipcHandleMock.mockClear()
    findOnWindowsPathMock.mockClear()
    spawnMock.mockReset()
    vi.mocked(os.platform).mockReturnValue('darwin')
    vi.mocked(os.homedir).mockReturnValue('/Users/test')
    spawnMock.mockReturnValue({
      onData: vi.fn(),
      onExit: vi.fn(),
      kill: vi.fn(),
      resize: vi.fn(),
      write: vi.fn()
    })
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('starts local zsh without forcing login shell args by default', async () => {
    const { registerLocalSSHHandlers } = await import('../localSSHHandle')
    registerLocalSSHHandlers()

    const connectHandler = ipcHandleMock.mock.calls.find(([channel]) => channel === 'local:connect')?.[1]
    expect(connectHandler).toBeTypeOf('function')

    await connectHandler(null, {
      id: 'local-test',
      shell: '/bin/zsh',
      termType: 'xterm-256color'
    })

    expect(spawnMock).toHaveBeenCalledWith(
      '/bin/zsh',
      [],
      expect.objectContaining({
        name: 'xterm-256color',
        cols: 80,
        rows: 24
      })
    )
  })

  it('starts local zsh with fast startup args when requested', async () => {
    const { registerLocalSSHHandlers } = await import('../localSSHHandle')
    registerLocalSSHHandlers()

    const connectHandler = ipcHandleMock.mock.calls.find(([channel]) => channel === 'local:connect')?.[1]
    expect(connectHandler).toBeTypeOf('function')

    await connectHandler(null, {
      id: 'local-test',
      shell: '/bin/zsh',
      termType: 'xterm-256color',
      startupMode: 'fast'
    })

    expect(spawnMock).toHaveBeenCalledWith(
      '/bin/zsh',
      ['-f'],
      expect.objectContaining({
        name: 'xterm-256color',
        cols: 80,
        rows: 24
      })
    )
  })

  it('does not pass Unix fast startup args on Windows', async () => {
    vi.mocked(os.platform).mockReturnValue('win32')

    const { registerLocalSSHHandlers } = await import('../localSSHHandle')
    registerLocalSSHHandlers()

    const connectHandler = ipcHandleMock.mock.calls.find(([channel]) => channel === 'local:connect')?.[1]
    expect(connectHandler).toBeTypeOf('function')

    await connectHandler(null, {
      id: 'local-test',
      shell: '/bin/zsh',
      termType: 'xterm-256color',
      startupMode: 'fast'
    })

    expect(spawnMock).toHaveBeenCalledWith(
      '/bin/zsh',
      [],
      expect.objectContaining({
        name: 'xterm-256color',
        cols: 80,
        rows: 24
      })
    )
  })

  it('never starts a Windows shell by bare name', async () => {
    vi.mocked(os.platform).mockReturnValue('win32')
    process.env.SYSTEMROOT = 'C:\\Windows'
    const { registerLocalSSHHandlers } = await import('../localSSHHandle')
    registerLocalSSHHandlers()
    const connectHandler = ipcHandleMock.mock.calls.find(([channel]) => channel === 'local:connect')?.[1]

    // A missing executable must fall back to the system cmd.exe by absolute path.
    await connectHandler(null, { id: 'local-bare', shell: 'no-such-shell.exe' })
    expect(findOnWindowsPathMock).toHaveBeenCalledWith('no-such-shell.exe')
    expect(spawnMock).toHaveBeenLastCalledWith('C:\\Windows\\System32\\cmd.exe', expect.any(Array), expect.any(Object))

    // An absolute path is used as given
    await connectHandler(null, { id: 'local-absolute', shell: 'D:\\shells\\nu.exe' })
    expect(findOnWindowsPathMock).toHaveBeenCalledTimes(1)
    expect(spawnMock).toHaveBeenLastCalledWith('D:\\shells\\nu.exe', expect.any(Array), expect.any(Object))
  })

  it('does not inherit IDE terminal identity into local shells', async () => {
    process.env.TERM_PROGRAM = 'vscode'
    process.env.VSCODE_GIT_ASKPASS_NODE = '/Applications/Cursor.app/Contents/Frameworks/Cursor'
    process.env.CURSOR_WORKSPACE_LABEL = 'Chaterm'

    const { registerLocalSSHHandlers } = await import('../localSSHHandle')
    registerLocalSSHHandlers()

    const connectHandler = ipcHandleMock.mock.calls.find(([channel]) => channel === 'local:connect')?.[1]
    expect(connectHandler).toBeTypeOf('function')

    await connectHandler(null, {
      id: 'local-test',
      shell: '/bin/zsh',
      termType: 'xterm-256color'
    })

    const spawnOptions = spawnMock.mock.calls[0]?.[2]
    expect(spawnOptions.env.TERM_PROGRAM).toBe('Chaterm')
    expect(spawnOptions.env.VSCODE_GIT_ASKPASS_NODE).toBeUndefined()
    expect(spawnOptions.env.CURSOR_WORKSPACE_LABEL).toBeUndefined()
  })
})
