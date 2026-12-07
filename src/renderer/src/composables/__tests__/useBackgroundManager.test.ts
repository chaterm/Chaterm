import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const { mockGetConfig, currentRoute, handlers, mockOff } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  currentRoute: { value: { meta: {} as Record<string, unknown> } },
  handlers: new Map<string, (payload: unknown) => unknown>(),
  mockOff: vi.fn()
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ currentRoute })
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: { getConfig: mockGetConfig }
}))

vi.mock('@/utils/eventBus', () => ({
  default: {
    on: (event: string, handler: (payload: unknown) => unknown) => {
      handlers.set(event, handler)
    },
    off: (event: string, handler: (payload: unknown) => unknown) => {
      mockOff(event, handler)
      handlers.delete(event)
    }
  }
}))

vi.mock('@/themes/applyTheme', () => ({
  applyThemeToDocument: vi.fn()
}))

import { useBackgroundManager } from '../useBackgroundManager'
import { userConfigStore } from '@/store/userConfigStore'

const mountManager = () =>
  mount(
    defineComponent({
      setup() {
        return useBackgroundManager()
      },
      template: '<div />'
    })
  )

const reload = () => handlers.get('userDatabaseInitialized')?.({ userId: 1 })

describe('useBackgroundManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    handlers.clear()
    currentRoute.value = { meta: {} }
    setActivePinia(createPinia())
  })

  it('does not read the config while the current route is unauthenticated', () => {
    mountManager()

    expect(mockGetConfig).not.toHaveBeenCalled()
    expect(handlers.has('userDatabaseInitialized')).toBe(true)
  })

  it('loads the background on mount when the current route is authenticated', async () => {
    currentRoute.value = { meta: { requiresAuth: true } }
    mockGetConfig.mockResolvedValue({
      background: { mode: 'image', image: 'system-bg:3', opacity: 0.2, brightness: 0.6 }
    })

    mountManager()
    await flushPromises()

    expect(userConfigStore().getUserConfig.background.image).toBe('system-bg:3')
  })

  it('reloads the theme and background after the user database is initialized', async () => {
    mockGetConfig.mockResolvedValue({
      theme: 'light',
      background: { mode: 'image', image: 'system-bg:2', opacity: 0.3, brightness: 0.8 }
    })
    const wrapper = mountManager()

    await reload()
    await flushPromises()

    const store = userConfigStore()
    expect(store.getUserConfig.theme).toBe('light')
    expect(store.getUserConfig.background).toEqual({
      mode: 'image',
      image: 'system-bg:2',
      opacity: 0.3,
      brightness: 0.8,
      blur: 0
    })
    const style = (wrapper.vm as unknown as { backgroundStyle: Record<string, string> }).backgroundStyle
    expect(style.filter).toBe('brightness(0.8)')
    expect(style.backgroundImage).toContain('wall-2.jpg')
    // Without blur the layer keeps its stylesheet size.
    expect(style.top).toBeUndefined()
  })

  it('blurs the background image and grows the layer past the window edges', async () => {
    mockGetConfig.mockResolvedValue({
      background: { mode: 'image', image: 'system-bg:2', opacity: 0.3, brightness: 0.8, blur: 6 }
    })
    const wrapper = mountManager()

    await reload()
    await flushPromises()

    expect(userConfigStore().getUserConfig.background.blur).toBe(6)
    const style = (wrapper.vm as unknown as { backgroundStyle: Record<string, string> }).backgroundStyle
    expect(style.filter).toBe('brightness(0.8) blur(6px)')
    expect(style.top).toBe('-12px')
    expect(style.left).toBe('-12px')
    expect(style.width).toBe('calc(100% + 24px)')
    expect(style.height).toBe('calc(100% + 24px)')
  })

  it('clears the previous background when the loaded config has none', async () => {
    const store = userConfigStore()
    store.updateBackgroundMode('image')
    store.updateBackgroundImage('system-bg:1')
    mockGetConfig.mockResolvedValue({
      background: { mode: 'none', image: 'system-bg:1', opacity: 0.15, brightness: 0.45 }
    })
    mountManager()

    await reload()
    await flushPromises()

    expect(store.getUserConfig.background.mode).toBe('none')
    expect(store.getUserConfig.background.image).toBe('')
  })

  it('ignores a stale response that resolves after a newer load', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined
    mockGetConfig.mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve))).mockResolvedValueOnce({
      background: { mode: 'image', image: 'system-bg:4', opacity: 0.1, brightness: 0.5 }
    })
    mountManager()

    const first = reload()
    await reload()
    resolveFirst({ background: { mode: 'image', image: 'system-bg:1', opacity: 0.9, brightness: 0.9 } })
    await first
    await flushPromises()

    expect(userConfigStore().getUserConfig.background.image).toBe('system-bg:4')
  })

  it('keeps the current background when the config has none or the read fails', async () => {
    const store = userConfigStore()
    store.updateBackgroundMode('image')
    store.updateBackgroundImage('system-bg:5')
    mockGetConfig.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('read failed'))
    mountManager()

    await reload()
    await reload()
    await flushPromises()

    expect(mockGetConfig).toHaveBeenCalledTimes(2)
    expect(store.getUserConfig.background.image).toBe('system-bg:5')
  })

  it('removes the event listener on unmount', () => {
    const wrapper = mountManager()
    const handler = handlers.get('userDatabaseInitialized')

    wrapper.unmount()

    expect(mockOff).toHaveBeenCalledWith('userDatabaseInitialized', handler)
  })
})
