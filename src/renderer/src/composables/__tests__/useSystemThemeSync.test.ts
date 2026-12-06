import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { THEME_PRESETS } from '../../../../shared/themes/presets'

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  saveConfig: vi.fn(),
  emit: vi.fn(),
  applyThemeToDocument: vi.fn(),
  loggerError: vi.fn(),
  mediaListener: undefined as ((appearance: 'dark' | 'light') => void) | undefined,
  removeMediaListener: vi.fn()
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: { getConfig: mocks.getConfig, saveConfig: mocks.saveConfig }
}))
vi.mock('@/utils/eventBus', () => ({ default: { emit: mocks.emit } }))
vi.mock('@/themes/applyTheme', () => ({ applyThemeToDocument: mocks.applyThemeToDocument }))
vi.mock('@/utils/logger', () => ({ createRendererLogger: () => ({ info: vi.fn(), error: mocks.loggerError }) }))
vi.mock('@/utils/themeUtils', () => ({
  addSystemThemeListener: (callback: (appearance: 'dark' | 'light') => void) => {
    mocks.mediaListener = callback
    return mocks.removeMediaListener
  }
}))

import { useSystemThemeSync } from '../useSystemThemeSync'
import { userConfigStore } from '@/store/userConfigStore'
import { getSystemBackgroundKey, getSystemBackgroundTuning } from '@/utils/systemBackground'

const removeIpcListener = vi.fn()
let ipcListener: (appearance: string) => void
const updateTheme = vi.fn()

const mountSync = () =>
  mount(
    defineComponent({
      setup() {
        useSystemThemeSync()
      },
      template: '<div />'
    })
  )

describe('useSystemThemeSync', () => {
  let store: ReturnType<typeof userConfigStore>

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    store = userConfigStore()
    store.updateTheme('auto')
    document.documentElement.className = 'theme-dark'
    mocks.getConfig.mockResolvedValue({ background: { mode: 'image', image: getSystemBackgroundKey(2), opacity: 0.1, brightness: 0.2, blur: 3 } })
    mocks.saveConfig.mockResolvedValue(undefined)
    ;(window as any).api = {
      updateTheme,
      onSystemThemeChanged: (callback: (appearance: string) => void) => {
        ipcListener = callback
        return removeIpcListener
      }
    }
  })

  it('applies the matching preset when the system appearance changes in auto mode', () => {
    mountSync()

    mocks.mediaListener!('light')

    expect(mocks.applyThemeToDocument).toHaveBeenCalledWith(THEME_PRESETS.light)
    expect(mocks.emit).toHaveBeenCalledWith('updateTheme', { themeId: 'auto', appearance: 'light', preset: THEME_PRESETS.light })
    expect(mocks.emit).toHaveBeenCalledWith('systemAppearanceChanged', 'light')
    expect(updateTheme).toHaveBeenCalledWith('auto')
  })

  it('follows changes reported by the main process', () => {
    document.documentElement.className = 'theme-light'
    mountSync()

    ipcListener('dark')

    expect(mocks.applyThemeToDocument).toHaveBeenCalledWith(THEME_PRESETS.dark)
  })

  it('ignores the change when the user picked a fixed theme', () => {
    store.updateTheme('kanagawa-wave')
    mountSync()

    mocks.mediaListener!('light')

    expect(mocks.applyThemeToDocument).not.toHaveBeenCalled()
    expect(updateTheme).not.toHaveBeenCalled()
  })

  it('ignores a change that is already applied', () => {
    mountSync()

    mocks.mediaListener!('dark')

    expect(mocks.applyThemeToDocument).not.toHaveBeenCalled()
  })

  it('re-tunes and saves a built-in background for the new appearance', async () => {
    store.updateBackgroundMode('image')
    store.updateBackgroundImage(getSystemBackgroundKey(2))
    mountSync()

    mocks.mediaListener!('light')
    await flushPromises()

    const tuning = getSystemBackgroundTuning(2, 'light')
    expect(store.getUserConfig.background.opacity).toBe(tuning.opacity)
    expect(store.getUserConfig.background.brightness).toBe(tuning.brightness)
    expect(mocks.saveConfig).toHaveBeenCalledWith({
      background: { mode: 'image', image: getSystemBackgroundKey(2), blur: 3, ...tuning }
    })
  })

  it('leaves a custom background untouched', async () => {
    store.updateBackgroundMode('image')
    store.updateBackgroundImage('file:///custom.jpg')
    store.updateBackgroundOpacity(0.33)
    mountSync()

    mocks.mediaListener!('light')
    await flushPromises()

    expect(store.getUserConfig.background.opacity).toBe(0.33)
    expect(mocks.saveConfig).not.toHaveBeenCalled()
  })

  it('still switches the theme when saving the tuning fails', async () => {
    store.updateBackgroundMode('image')
    store.updateBackgroundImage(getSystemBackgroundKey(2))
    mocks.saveConfig.mockRejectedValue(new Error('disk full'))
    mountSync()

    mocks.mediaListener!('light')
    await flushPromises()

    expect(mocks.applyThemeToDocument).toHaveBeenCalledWith(THEME_PRESETS.light)
    expect(mocks.loggerError).toHaveBeenCalled()
  })

  it('removes both listeners on unmount', () => {
    mountSync().unmount()

    expect(mocks.removeMediaListener).toHaveBeenCalled()
    expect(removeIpcListener).toHaveBeenCalled()
  })
})
