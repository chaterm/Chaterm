import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { nextTick } from 'vue'
import AssetConfig from '../assetConfig.vue'
import type { AssetFormData, AssetNode } from '../../utils/types'

const mocks = vi.hoisted(() => ({
  createAsset: vi.fn(),
  updateAsset: vi.fn()
}))

vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  notification: { error: vi.fn() }
}))

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string) => key } }
}))

vi.mock('@/utils/eventBus', () => ({
  default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() }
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
  default: { name: 'AssetSearch', emits: ['new-asset'], template: '<div />' }
}))
vi.mock('../../components/AssetList.vue', () => ({ default: { name: 'AssetList', template: '<div />' } }))
vi.mock('../../components/AssetForm.vue', () => ({
  default: { name: 'AssetForm', props: ['initialData', 'isEditMode'], emits: ['submit'], template: '<div />' }
}))
vi.mock('../../components/AssetContextMenu.vue', () => ({ default: { name: 'AssetContextMenu', template: '<div />' } }))

const taggedHost: AssetNode = {
  key: 'Hosts_10.0.0.1',
  uuid: 'host-1',
  title: 'prod-db',
  label: 'prod-db',
  ip: '10.0.0.1',
  port: 22,
  username: 'root',
  auth_type: 'password',
  asset_type: 'person',
  group_name: 'Hosts',
  colorTag: 'red'
}

const submitted: AssetFormData = {
  username: 'root',
  password: 'secret',
  ip: '10.0.0.1',
  label: 'prod-db',
  group_name: 'Hosts',
  auth_type: 'password',
  port: 22,
  asset_type: 'person',
  needProxy: false,
  proxyName: '',
  colorTag: 'orange'
}

describe('host configuration color tag', () => {
  let wrapper: ReturnType<typeof shallowMount>

  const form = () => wrapper.findComponent({ name: 'AssetForm' })
  const vm = () => wrapper.vm as unknown as { handleAssetEdit: (asset: AssetNode) => void; handleAssetClone: (asset: AssetNode) => void }

  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.createAsset.mockResolvedValue({ data: { message: 'success' } })
    mocks.updateAsset.mockResolvedValue({ data: { message: 'success' } })
    vi.stubGlobal('api', {
      getLocalAssetRoute: vi.fn().mockResolvedValue({ data: { routers: [] } }),
      createAsset: mocks.createAsset,
      updateAsset: mocks.updateAsset,
      getAssetGroup: vi.fn().mockResolvedValue({ data: { groups: ['Hosts'] } }),
      getKeyChainSelect: vi.fn().mockResolvedValue({ data: { keyChain: [] } }),
      getPasswordChainSelect: vi.fn().mockResolvedValue({ data: { passwordChain: [] } }),
      log: vi.fn()
    })
    wrapper = shallowMount(AssetConfig, {
      global: { stubs: { 'a-modal': true, 'a-input': true, 'a-button': true, 'a-tree': true } }
    })
    await flushPromises()
  })

  it('starts a new host without a color tag and sends the chosen tag on create', async () => {
    wrapper.findComponent({ name: 'AssetSearch' }).vm.$emit('new-asset')
    await nextTick()
    expect(form().props('initialData').colorTag).toBe('')

    form().vm.$emit('submit', submitted)
    await flushPromises()

    expect(mocks.createAsset).toHaveBeenCalledWith({ form: expect.objectContaining({ ip: '10.0.0.1', colorTag: 'orange' }) })
  })

  it('loads the tag of the edited host into the form and sends the changed tag on save', async () => {
    vm().handleAssetEdit(taggedHost)
    await nextTick()
    expect(form().props('initialData').colorTag).toBe('red')

    form().vm.$emit('submit', { ...submitted, colorTag: '' })
    await flushPromises()

    expect(mocks.updateAsset).toHaveBeenCalledWith({ form: expect.objectContaining({ uuid: 'host-1', colorTag: '' }) })
  })

  it('clears a previous tag when editing a host that has none', async () => {
    vm().handleAssetEdit(taggedHost)
    vm().handleAssetEdit({ ...taggedHost, uuid: 'host-2', colorTag: undefined })
    await nextTick()

    expect(form().props('initialData').colorTag).toBe('')
  })

  it('copies the tag when cloning a host', async () => {
    vm().handleAssetClone(taggedHost)
    await nextTick()

    expect(form().props('isEditMode')).toBe(false)
    expect(form().props('initialData').colorTag).toBe('red')
  })
})
