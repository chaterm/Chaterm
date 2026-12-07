import { beforeEach, describe, expect, it, vi } from 'vitest'

const { execFileSyncMock, existsSyncMock } = vi.hoisted(() => ({ execFileSyncMock: vi.fn(), existsSyncMock: vi.fn() }))

vi.mock('child_process', () => ({ execFileSync: execFileSyncMock }))
vi.mock('fs', () => ({ existsSync: existsSyncMock }))

import { findOnWindowsPath, toAbsoluteWindowsShell, windowsSystemCmd } from '../windowsShell'

describe('windowsShell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.SYSTEMROOT = 'C:\\Windows'
    existsSyncMock.mockReturnValue(true)
  })

  it('runs where.exe by absolute path from System32 and returns the first match', () => {
    execFileSyncMock.mockReturnValue('C:\\Tools\\bash.exe\r\nD:\\other\\bash.exe\r\n')

    expect(findOnWindowsPath('bash.exe')).toBe('C:\\Tools\\bash.exe')
    expect(execFileSyncMock).toHaveBeenCalledWith(
      'C:\\Windows\\System32\\where.exe',
      ['bash.exe'],
      expect.objectContaining({ cwd: 'C:\\Windows\\System32' })
    )
  })

  it('returns null when the program is not found, missing on disk or not absolute', () => {
    execFileSyncMock.mockImplementationOnce(() => {
      throw new Error('not found')
    })
    expect(findOnWindowsPath('bash.exe')).toBeNull()

    execFileSyncMock.mockReturnValue('bash.exe\r\n')
    expect(findOnWindowsPath('bash.exe')).toBeNull()

    execFileSyncMock.mockReturnValue('C:\\Tools\\bash.exe\r\n')
    existsSyncMock.mockReturnValue(false)
    expect(findOnWindowsPath('bash.exe')).toBeNull()
  })

  it('keeps an absolute shell, resolves a bare name and never falls back to a bare name', () => {
    const find = vi.fn((commands: string[]) => (commands[0] === 'pwsh.exe' ? 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' : null))

    expect(toAbsoluteWindowsShell('D:\\shells\\nu.exe', find)).toBe('D:\\shells\\nu.exe')
    expect(find).not.toHaveBeenCalled()
    expect(toAbsoluteWindowsShell('pwsh.exe', find)).toBe('C:\\Program Files\\PowerShell\\7\\pwsh.exe')
    expect(toAbsoluteWindowsShell('nu.exe', find)).toBe('C:\\Windows\\System32\\cmd.exe')
    expect(windowsSystemCmd()).toBe('C:\\Windows\\System32\\cmd.exe')
  })
})
