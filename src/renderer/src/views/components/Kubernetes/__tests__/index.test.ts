import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const mockK8sStore = vi.hoisted(() => {
  const logger = { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} }
  Object.defineProperty(globalThis, 'createRendererLogger', { configurable: true, writable: true, value: () => logger })
  return {
    contexts: [] as Array<{ name: string; cluster: string; namespace: string; isActive: boolean }>,
    loading: false,
    error: null as string | null,
    hasContexts: false,
    initialize: vi.fn(async () => undefined),
    reloadConfig: vi.fn(),
    switchContext: vi.fn(),
    clearError: vi.fn()
  }
})

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/store/k8sStore', () => ({ useK8sStore: () => mockK8sStore }))

import Kubernetes from '../index.vue'

const mountView = () =>
  mount(Kubernetes, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        'a-button': true,
        'a-alert': true,
        'a-list': { template: '<div class="a-list" />' },
        'a-empty': { template: '<div class="a-empty" />' }
      }
    }
  })

describe('Kubernetes contexts loading state', () => {
  beforeEach(() => {
    mockK8sStore.loading = false
    mockK8sStore.hasContexts = false
  })

  it('shows placeholder rows while the first load is pending', () => {
    mockK8sStore.loading = true
    const wrapper = mountView()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(true)
    expect(wrapper.find('.a-empty').exists()).toBe(false)
  })

  it('shows the empty state once loading settles without contexts', () => {
    const wrapper = mountView()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(false)
    expect(wrapper.find('.a-empty').exists()).toBe(true)
  })

  it('keeps the context list visible while it refreshes', () => {
    mockK8sStore.loading = true
    mockK8sStore.hasContexts = true
    const wrapper = mountView()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(false)
    expect(wrapper.find('.a-list').exists()).toBe(true)
  })
})
