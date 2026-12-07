import { beforeEach, describe, expect, it, vi } from 'vitest'

const { execaMock, getNotificationMessagesMock, windows } = vi.hoisted(() => ({
  execaMock: vi.fn(async () => undefined),
  getNotificationMessagesMock: vi.fn(),
  windows: [] as unknown[]
}))

vi.mock('execa', () => ({ execa: execaMock }))
vi.mock('os', () => ({ platform: () => 'linux' }))
vi.mock('electron', () => ({ app: {}, BrowserWindow: { getAllWindows: () => windows }, Notification: {} }))
vi.mock('../webhook', () => ({ getNotificationMessages: getNotificationMessagesMock }))

import { showSystemNotification } from '../index'

describe('showSystemNotification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    windows.length = 0
    getNotificationMessagesMock.mockResolvedValue({ error: 'Fehler', errorDetails: 'Chaterm hat Schwierigkeiten.' })
  })

  it('writes texts given as functions in the language of the client', async () => {
    await showSystemNotification({
      subtitle: (texts) => texts.error,
      message: (texts) => texts.errorDetails
    })

    expect(execaMock).toHaveBeenCalledWith('notify-send', ['Chaterm', 'Fehler\nChaterm hat Schwierigkeiten.'])
  })

  it('shows plain texts as they are, without reading the language', async () => {
    await showSystemNotification({ subtitle: 'Done', message: 'All good' })
    await showSystemNotification({ message: 'No subtitle' })

    expect(execaMock).toHaveBeenNthCalledWith(1, 'notify-send', ['Chaterm', 'Done\nAll good'])
    expect(execaMock).toHaveBeenNthCalledWith(2, 'notify-send', ['Chaterm', 'No subtitle'])
    expect(getNotificationMessagesMock).not.toHaveBeenCalled()
  })

  it('shows nothing while a Chaterm window has the focus, and does not throw when the language cannot be read', async () => {
    getNotificationMessagesMock.mockRejectedValue(new Error('no window'))
    await expect(showSystemNotification({ message: (texts) => texts.errorDetails })).resolves.toBeUndefined()

    windows.push({ isDestroyed: () => false, isVisible: () => true, isFocused: () => true })
    await showSystemNotification({ message: 'All good' })

    expect(execaMock).not.toHaveBeenCalled()
  })
})
