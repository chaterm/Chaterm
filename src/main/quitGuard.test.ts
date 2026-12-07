import { beforeEach, describe, expect, it, vi } from 'vitest'

const showMessageBoxSyncMock = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  dialog: { showMessageBoxSync: showMessageBoxSyncMock }
}))

import { confirmQuitWithActiveSessions } from './quitGuard'

describe('confirmQuitWithActiveSessions', () => {
  beforeEach(() => {
    showMessageBoxSyncMock.mockReset()
  })

  it('lets the app quit without asking when no session is connected', () => {
    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => 0, locale: 'en-US' })).toBe(true)
    expect(showMessageBoxSyncMock).not.toHaveBeenCalled()
  })

  it('quits only when the user picks Quit', () => {
    showMessageBoxSyncMock.mockReturnValueOnce(0).mockReturnValueOnce(1)

    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => 2, locale: 'en-US' })).toBe(true)
    expect(confirmQuitWithActiveSessions({ getActiveSessionCount: () => 2, locale: 'en-US' })).toBe(false)
    expect(showMessageBoxSyncMock).toHaveBeenCalledWith(
      expect.objectContaining({ buttons: ['Quit', 'Cancel'], cancelId: 1, detail: '2 connected session(s) will be closed.' })
    )
  })

  it('uses Chinese text for Chinese locales', () => {
    showMessageBoxSyncMock.mockReturnValue(1)

    confirmQuitWithActiveSessions({ getActiveSessionCount: () => 3, locale: 'zh-CN' })

    expect(showMessageBoxSyncMock).toHaveBeenCalledWith(
      expect.objectContaining({ buttons: ['退出', '取消'], detail: '有 3 个已连接的会话，退出后会全部断开。' })
    )
  })
})
