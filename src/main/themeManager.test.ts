import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'

const nativeThemeMock = vi.hoisted(() => ({ shouldUseDarkColors: true, on: vi.fn() }))
const getAllWindowsMock = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  nativeTheme: nativeThemeMock,
  BrowserWindow: { getAllWindows: getAllWindowsMock }
}))

import {
  applyStoredWindowBackground,
  applyThemeToWindowBackgrounds,
  getActualTheme,
  getDefaultWindowBackground,
  onSystemAppearanceChanged
} from './themeManager'
import { THEME_PRESETS } from '../shared/themes/presets'
import { BOOT_THEME_STORAGE_KEY } from '../shared/themes/types'

function createMockWindow(stored: unknown, destroyed = false) {
  const executeJavaScript = stored instanceof Error ? vi.fn().mockRejectedValue(stored) : vi.fn().mockResolvedValue(stored)
  return {
    webContents: { executeJavaScript },
    isDestroyed: vi.fn(() => destroyed),
    setBackgroundColor: vi.fn()
  }
}

function asWindow(mock: ReturnType<typeof createMockWindow>): BrowserWindow {
  return mock as unknown as BrowserWindow
}

describe('getActualTheme', () => {
  const originalPlatform = process.platform

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform })
  })

  it.each(['darwin', 'linux', 'win32'] as const)('resolves the auto theme from the system appearance on %s', (platform) => {
    Object.defineProperty(process, 'platform', { value: platform })

    nativeThemeMock.shouldUseDarkColors = true
    expect(getActualTheme('auto')).toBe('dark')
    nativeThemeMock.shouldUseDarkColors = false
    expect(getActualTheme('auto')).toBe('light')
  })

  it('keeps the appearance of a concrete theme regardless of the system', () => {
    nativeThemeMock.shouldUseDarkColors = false
    expect(getActualTheme('kanagawa-wave')).toBe('dark')
  })
})

describe('onSystemAppearanceChanged', () => {
  const originalPlatform = process.platform

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform })
  })

  it.each(['darwin', 'linux', 'win32'] as const)('reports each system appearance change on %s', (platform) => {
    Object.defineProperty(process, 'platform', { value: platform })
    nativeThemeMock.on.mockReset()
    const callback = vi.fn()

    onSystemAppearanceChanged(callback)
    const [event, listener] = nativeThemeMock.on.mock.calls[0]
    expect(event).toBe('updated')
    expect(callback).not.toHaveBeenCalled()

    nativeThemeMock.shouldUseDarkColors = true
    listener()
    expect(callback).toHaveBeenLastCalledWith('dark')
    nativeThemeMock.shouldUseDarkColors = false
    listener()
    expect(callback).toHaveBeenLastCalledWith('light')
  })
})

describe('themeManager window background', () => {
  beforeEach(() => {
    nativeThemeMock.shouldUseDarkColors = true
    getAllWindowsMock.mockReset()
  })

  it('defaults to the preset matching the system appearance', () => {
    expect(getDefaultWindowBackground()).toBe(THEME_PRESETS.dark.uiTokens['--bg-color'])
    nativeThemeMock.shouldUseDarkColors = false
    expect(getDefaultWindowBackground()).toBe(THEME_PRESETS.light.uiTokens['--bg-color'])
  })

  it('applies the background cached by the renderer', async () => {
    const window = createMockWindow(JSON.stringify({ appearance: 'light', background: '#f7efdf' }))
    await applyStoredWindowBackground(asWindow(window))
    expect(window.webContents.executeJavaScript).toHaveBeenCalledWith(`localStorage.getItem("${BOOT_THEME_STORAGE_KEY}")`)
    expect(window.setBackgroundColor).toHaveBeenCalledWith('#f7efdf')
  })

  it.each([
    ['no cached theme', null],
    ['a non-hex background', JSON.stringify({ background: 'url(x)' })],
    ['a missing background', JSON.stringify({ appearance: 'dark' })],
    ['malformed JSON', '{'],
    ['a failed read', new Error('renderer gone')]
  ])('keeps the default background with %s', async (_label, stored) => {
    const window = createMockWindow(stored)
    await applyStoredWindowBackground(asWindow(window))
    expect(window.setBackgroundColor).not.toHaveBeenCalled()
  })

  it('does not touch a window destroyed while the cache was read', async () => {
    const window = createMockWindow(JSON.stringify({ background: '#141414' }), true)
    await applyStoredWindowBackground(asWindow(window))
    expect(window.setBackgroundColor).not.toHaveBeenCalled()
  })

  it('recolors every live window when the theme changes', () => {
    const live = createMockWindow(null)
    const destroyed = createMockWindow(null, true)
    getAllWindowsMock.mockReturnValue([live, destroyed])

    applyThemeToWindowBackgrounds('flexoki-light')

    expect(live.setBackgroundColor).toHaveBeenCalledWith(THEME_PRESETS['flexoki-light'].uiTokens['--bg-color'])
    expect(destroyed.setBackgroundColor).not.toHaveBeenCalled()
  })

  it('resolves the auto theme against the system appearance', () => {
    const window = createMockWindow(null)
    getAllWindowsMock.mockReturnValue([window])
    nativeThemeMock.shouldUseDarkColors = false

    applyThemeToWindowBackgrounds('auto')

    expect(window.setBackgroundColor).toHaveBeenCalledWith(THEME_PRESETS.light.uiTokens['--bg-color'])
  })
})
