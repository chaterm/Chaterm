import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const showMessageBoxSyncMock = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  dialog: { showMessageBoxSync: showMessageBoxSyncMock }
}))

import { confirmQuitWithActiveSessions } from './quitGuard'

describe('confirmQuitWithActiveSessions', () => {
  const originalPlatform = process.platform

  beforeEach(() => {
    showMessageBoxSyncMock.mockReset()
  })

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform })
  })

  it.each([0, 1, 3])('quits without asking on Windows with %i connected sessions', (count) => {
    Object.defineProperty(process, 'platform', { value: 'win32' })

    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => count, locale: 'zh-CN' })).toBe(true)
    expect(showMessageBoxSyncMock).not.toHaveBeenCalled()
  })

  it('lets the app quit without asking when no session is connected', () => {
    Object.defineProperty(process, 'platform', { value: 'linux' })
    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => 0, locale: 'en-US' })).toBe(true)
    expect(showMessageBoxSyncMock).not.toHaveBeenCalled()
  })

  it.each(['darwin', 'linux'])('quits only when the user picks Quit on %s', (platform) => {
    Object.defineProperty(process, 'platform', { value: platform })
    showMessageBoxSyncMock.mockReturnValueOnce(0).mockReturnValueOnce(1)

    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => 2, locale: 'en-US' })).toBe(true)
    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => 2, locale: 'en-US' })).toBe(false)
    expect(showMessageBoxSyncMock).toHaveBeenCalledWith(
      expect.objectContaining({ buttons: ['Quit', 'Cancel'], cancelId: 1, detail: '2 connected session(s) will be closed.' })
    )
  })

  it('uses Chinese text for Chinese locales', () => {
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    showMessageBoxSyncMock.mockReturnValue(1)

    confirmQuitWithActiveSessions({ getActiveSessionCount: () => 3, locale: 'zh-CN' })

    expect(showMessageBoxSyncMock).toHaveBeenCalledWith(
      expect.objectContaining({ buttons: ['退出', '取消'], detail: '有 3 个已连接的会话，退出后会全部断开。' })
    )
  })
})
