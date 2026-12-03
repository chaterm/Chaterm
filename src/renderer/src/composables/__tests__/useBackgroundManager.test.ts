import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

type AfterEachHook = (to: { meta: Record<string, unknown> }, from: unknown, failure?: unknown) => void

const { mockGetConfig, currentRoute, afterEachHooks, mockRemoveAfterEach } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  currentRoute: { value: { meta: {} as Record<string, unknown> } },
  afterEachHooks: [] as AfterEachHook[],
  mockRemoveAfterEach: vi.fn()
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    currentRoute,
    afterEach: (hook: AfterEachHook) => {
      afterEachHooks.push(hook)
      return mockRemoveAfterEach
    }
  })
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: { getConfig: mockGetConfig }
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
        useBackgroundManager()
        return () => null
      }
    })
  )

describe('useBackgroundManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    afterEachHooks.length = 0
    currentRoute.value = { meta: {} }
    setActivePinia(createPinia())
  })

  it('does not read the config while the current route is unauthenticated', () => {
    mountManager()

    expect(mockGetConfig).not.toHaveBeenCalled()
    expect(afterEachHooks).toHaveLength(1)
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

  it('loads the background after navigating to an authenticated route', async () => {
    mockGetConfig.mockResolvedValue({
      background: { mode: 'image', image: 'system-bg:2', opacity: 0.3, brightness: 0.8 }
    })
    mountManager()

    afterEachHooks[0]({ meta: { requiresAuth: true } }, {})
    await flushPromises()

    expect(userConfigStore().getUserConfig.background).toEqual({
      mode: 'image',
      image: 'system-bg:2',
      opacity: 0.3,
      brightness: 0.8
    })
  })

  it('clears the previous background when the loaded config has none', async () => {
    const store = userConfigStore()
    store.updateBackgroundMode('image')
    store.updateBackgroundImage('system-bg:1')
    mockGetConfig.mockResolvedValue({
      background: { mode: 'none', image: 'system-bg:1', opacity: 0.15, brightness: 0.45 }
    })
    mountManager()

    afterEachHooks[0]({ meta: { requiresAuth: true } }, {})
    await flushPromises()

    expect(store.getUserConfig.background.mode).toBe('none')
    expect(store.getUserConfig.background.image).toBe('')
  })

  it('skips loading for the login route and for failed navigations', async () => {
    mountManager()

    afterEachHooks[0]({ meta: { requiresAuth: false } }, {})
    afterEachHooks[0]({ meta: { requiresAuth: true } }, {}, new Error('aborted'))
    await flushPromises()

    expect(mockGetConfig).not.toHaveBeenCalled()
  })

  it('removes the navigation hook on unmount', () => {
    const wrapper = mountManager()

    wrapper.unmount()

    expect(mockRemoveAfterEach).toHaveBeenCalledTimes(1)
  })
})
