import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'

const { apiMock } = vi.hoisted(() => {
  const apiMock = {
    getPlatform: vi.fn(async () => 'darwin'),
    getPluginDetails: vi.fn(),
    onPluginInstallProgress: vi.fn(() => () => {})
  }
  // pluginDetail.vue reads window.api and the global logger factory at module load.
  Object.defineProperty(window, 'api', { configurable: true, writable: true, value: apiMock })
  const logger = { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} }
  Object.defineProperty(globalThis, 'createRendererLogger', { configurable: true, writable: true, value: () => logger })
  return { apiMock }
})

vi.mock('@/locales', () => ({ default: { global: { t: (key: string) => key } } }))
vi.mock('@/utils/eventBus', () => ({ default: { on: vi.fn(), off: vi.fn(), emit: vi.fn(), emitAsync: vi.fn() } }))
vi.mock('@/api/plugin/plugin', () => ({ listPluginVersions: vi.fn(), getPluginIconUrl: vi.fn() }))
vi.mock('../usePlugins', () => ({
  usePluginStore: () => ({
    pluginList: ref([{ pluginId: 'demo', installed: true }]),
    storePlugins: ref([]),
    uninstallLocalPlugin: vi.fn()
  })
}))

import PluginDetail from '../pluginDetail.vue'

describe('pluginDetail loading state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows placeholder rows until the plugin details arrive', async () => {
    let resolveDetails: (value: Record<string, unknown>) => void = () => {}
    apiMock.getPluginDetails.mockReturnValue(new Promise((resolve) => (resolveDetails = resolve)))

    const wrapper = mount(PluginDetail, {
      props: { pluginInfo: { id: 'tab-1', title: 'Demo', props: { pluginId: 'demo' } } },
      global: { stubs: { 'a-button': true, 'a-tabs': true, 'a-tab-pane': true, 'a-tag': true, 'a-descriptions': true, 'a-descriptions-item': true } }
    })
    await flushPromises()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(true)
    expect(wrapper.find('.detail_header').exists()).toBe(false)

    resolveDetails({ id: 'demo', name: 'Demo', description: 'A demo plugin', version: '1.0.0', iconUrl: '', type: 'plugin', readme: '' })
    await flushPromises()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(false)
    expect(wrapper.find('.detail_header').text()).toContain('Demo')
    wrapper.unmount()
  })
})
