import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, reactive } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const mockState = vi.hoisted(() => ({
  store: null as any,
  getConfig: vi.fn(),
  handlers: new Map<string, (payload: unknown) => unknown>()
}))

vi.mock('@/store/userConfigStore', () => ({
  userConfigStore: () => mockState.store
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: {
    getConfig: mockState.getConfig
  }
}))

vi.mock('@/utils/eventBus', () => ({
  default: {
    on: vi.fn((event: string, handler: (payload: unknown) => unknown) => {
      mockState.handlers.set(event, handler)
    }),
    off: vi.fn((event: string) => {
      mockState.handlers.delete(event)
    })
  }
}))

vi.mock('@/themes/applyTheme', () => ({
  applyThemeToDocument: vi.fn()
}))

vi.mock('@/utils/themeUtils', () => ({
  getSystemTheme: vi.fn(() => 'dark')
}))

vi.mock('@/utils/convertFileLocalResourceSrc', () => ({
  convertFileLocalResourceSrc: (value: string) => value
}))

import { useBackgroundManager } from '../useBackgroundManager'

function buildConfig(mode: 'none' | 'image', image: string) {
  return {
    theme: 'dark',
    background: {
      mode,
      image,
      opacity: 0.15,
      brightness: 0.45
    }
  }
}

function setupHarness() {
  const userConfig = reactive(buildConfig('none', ''))
  const store = {
    get getUserConfig() {
      return userConfig
    },
    updateTheme: vi.fn((theme: string) => {
      userConfig.theme = theme
    }),
    updateBackgroundMode: vi.fn((mode: 'none' | 'image') => {
      userConfig.background.mode = mode
    }),
    updateBackgroundImage: vi.fn((image: string) => {
      userConfig.background.image = image
    }),
    updateBackgroundOpacity: vi.fn((opacity: number) => {
      userConfig.background.opacity = opacity
    }),
    updateBackgroundBrightness: vi.fn((brightness: number) => {
      userConfig.background.brightness = brightness
    })
  }
  mockState.store = store

  const Harness = defineComponent({
    setup() {
      return useBackgroundManager()
    },
    template: '<div />'
  })

  return { wrapper: mount(Harness), store, userConfig }
}

describe('useBackgroundManager', () => {
  let wrapper: VueWrapper | undefined

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    mockState.handlers.clear()
    mockState.getConfig.mockReset()
  })

  it('reloads the active user background after the user database is initialized', async () => {
    mockState.getConfig.mockResolvedValueOnce(buildConfig('none', '')).mockResolvedValueOnce(buildConfig('image', 'system-bg:2'))

    const harness = setupHarness()
    wrapper = harness.wrapper
    await flushPromises()

    expect(harness.userConfig.background.image).toBe('')

    const reload = mockState.handlers.get('userDatabaseInitialized')
    expect(reload).toBeDefined()
    await reload?.({ userId: 2000823 })
    await flushPromises()

    expect(harness.store.updateBackgroundImage).toHaveBeenCalledWith('system-bg:2')
    expect(harness.userConfig.background).toMatchObject({
      mode: 'image',
      image: 'system-bg:2',
      opacity: 0.15,
      brightness: 0.45
    })
    expect((wrapper.vm as any).backgroundStyle).toMatchObject({
      filter: 'brightness(0.45)'
    })
    expect((wrapper.vm as any).backgroundStyle.backgroundImage).toContain('wall-2.jpg')
  })
})
