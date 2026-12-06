import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { nextTick } from 'vue'
import AssetConfig from '../assetConfig.vue'
import type { AssetNode } from '../../utils/types'

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  emit: vi.fn(),
  focusSearch: vi.fn(),
  getLocalAssetRoute: vi.fn(),
  updateLocalAsseFavorite: vi.fn(),
  writeText: vi.fn()
}))

vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { success: mocks.success, error: mocks.error, warning: vi.fn() },
  notification: { error: vi.fn() }
}))

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string) => key } }
}))

vi.mock('@/utils/eventBus', () => ({
  default: { on: vi.fn(), off: vi.fn(), emit: mocks.emit }
}))

vi.mock('@/store/onboardingStore', () => ({
  useOnboardingStore: () => ({ activeTour: null })
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: { getConfig: vi.fn().mockResolvedValue({}) }
}))

vi.mock('../../components/refreshOrganizationAssets', () => ({
  handleRefreshOrganizationAssets: vi.fn()
}))

vi.mock('../../components/AssetSearch.vue', () => ({
  default: { name: 'AssetSearch', template: '<div />', methods: { focusSearch: mocks.focusSearch } }
}))

vi.mock('../../components/AssetList.vue', () => ({
  default: { name: 'AssetList', emits: ['asset-favorite', 'asset-context-menu'], template: '<div />' }
}))

vi.mock('../../components/AssetForm.vue', () => ({ default: { name: 'AssetForm', template: '<div />' } }))
vi.mock('../../components/AssetContextMenu.vue', () => ({
  default: { name: 'AssetContextMenu', emits: ['favorite', 'copy-ip', 'copy-ssh-command'], template: '<div />' }
}))

const host: AssetNode = { key: 'host', uuid: 'host-1', title: 'Host', asset_type: 'person', username: 'ops', ip: '10.0.0.1', port: 2222 }

const createWrapper = () =>
  shallowMount(AssetConfig, {
    // AssetSearch stays unstubbed so the mocked component keeps its focusSearch method.
    global: { stubs: { 'a-modal': true, 'a-input': true, 'a-button': true, 'a-tree': true, AssetSearch: false } }
  })

describe('host card actions', () => {
  let wrapper: ReturnType<typeof createWrapper>

  const list = () => wrapper.findComponent({ name: 'AssetList' })
  const menu = () => wrapper.findComponent({ name: 'AssetContextMenu' })
  const openMenu = async (asset: AssetNode) => {
    list().vm.$emit('asset-context-menu', new MouseEvent('contextmenu'), asset)
    await nextTick()
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.getLocalAssetRoute.mockResolvedValue({ data: { routers: [{ key: 'group', title: 'Hosts', children: [host] }] } })
    mocks.updateLocalAsseFavorite.mockResolvedValue({ data: { message: 'success' } })
    mocks.writeText.mockResolvedValue(undefined)
    vi.stubGlobal('api', {
      getLocalAssetRoute: mocks.getLocalAssetRoute,
      updateLocalAsseFavorite: mocks.updateLocalAsseFavorite,
      getKeyChainSelect: vi.fn().mockResolvedValue({ data: { keyChain: [] } }),
      getPasswordChainSelect: vi.fn().mockResolvedValue({ data: { passwordChain: [] } }),
      log: vi.fn()
    })
    vi.stubGlobal('navigator', { clipboard: { writeText: mocks.writeText } })
    wrapper = createWrapper()
    await flushPromises()
    mocks.getLocalAssetRoute.mockClear()
  })

  afterEach(() => {
    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('adds a host to the favorites and refreshes both host views', async () => {
    list().vm.$emit('asset-favorite', host)
    await flushPromises()

    expect(mocks.updateLocalAsseFavorite).toHaveBeenCalledExactlyOnceWith({ uuid: 'host-1', status: 1 })
    expect(mocks.getLocalAssetRoute).toHaveBeenCalledOnce()
    expect(mocks.emit).toHaveBeenCalledWith('LocalAssetMenu')
  })

  it('removes an existing favorite', async () => {
    list().vm.$emit('asset-favorite', { ...host, favorite: true })
    await flushPromises()
    expect(mocks.updateLocalAsseFavorite).toHaveBeenCalledExactlyOnceWith({ uuid: 'host-1', status: 2 })
  })

  it('reports a favorite update that the database rejected or that threw', async () => {
    mocks.updateLocalAsseFavorite.mockResolvedValueOnce({ data: { message: 'failed' } })
    list().vm.$emit('asset-favorite', host)
    await flushPromises()
    expect(mocks.error).toHaveBeenLastCalledWith('personal.favoriteUpdateFailure')

    mocks.updateLocalAsseFavorite.mockRejectedValueOnce(new Error('ipc down'))
    list().vm.$emit('asset-favorite', host)
    await flushPromises()
    expect(mocks.error).toHaveBeenLastCalledWith('personal.favoriteUpdateError')
    expect(mocks.getLocalAssetRoute).not.toHaveBeenCalled()
  })

  it('ignores the favorite toggle of a host without a uuid', async () => {
    list().vm.$emit('asset-favorite', { ...host, uuid: undefined })
    await flushPromises()
    expect(mocks.updateLocalAsseFavorite).not.toHaveBeenCalled()
  })

  it('toggles the favorite from the context menu and closes it', async () => {
    await openMenu(host)
    menu().vm.$emit('favorite')
    await flushPromises()

    expect(mocks.updateLocalAsseFavorite).toHaveBeenCalledExactlyOnceWith({ uuid: 'host-1', status: 1 })
    expect(menu().exists()).toBe(false)
  })

  it('copies the address and the SSH command from the context menu', async () => {
    await openMenu(host)
    menu().vm.$emit('copy-ip')
    await flushPromises()
    expect(mocks.writeText).toHaveBeenLastCalledWith('10.0.0.1')
    expect(mocks.success).toHaveBeenLastCalledWith('personal.copySuccess')

    await openMenu(host)
    menu().vm.$emit('copy-ssh-command')
    await flushPromises()
    expect(mocks.writeText).toHaveBeenLastCalledWith('ssh -p 2222 ops@10.0.0.1')
  })

  it('reports a failed copy and copies nothing for a host without an address', async () => {
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    await openMenu(host)
    menu().vm.$emit('copy-ip')
    await flushPromises()
    expect(mocks.error).toHaveBeenLastCalledWith('personal.copyFailed')

    mocks.writeText.mockClear()
    await openMenu({ ...host, ip: undefined })
    menu().vm.$emit('copy-ip')
    await flushPromises()
    expect(mocks.writeText).not.toHaveBeenCalled()
  })

  it('focuses the host search on Cmd/Ctrl+F only', async () => {
    const container = wrapper.find('.asset-config-container')
    await container.trigger('keydown', { key: 'f' })
    expect(mocks.focusSearch).not.toHaveBeenCalled()

    await container.trigger('keydown', { key: 'f', metaKey: true })
    await container.trigger('keydown', { key: 'F', ctrlKey: true })
    expect(mocks.focusSearch).toHaveBeenCalledTimes(2)
  })
})
