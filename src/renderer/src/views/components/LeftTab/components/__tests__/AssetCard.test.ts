import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import AssetCard from '../AssetCard.vue'
import type { AssetNode } from '../../utils/types'

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string) => key, locale: { value: 'en-US' } } }
}))

const asset: AssetNode = {
  key: 'host-key',
  uuid: 'host-uuid',
  title: 'web-prod-1',
  asset_type: 'person',
  username: 'root',
  ip: '10.0.0.8',
  port: 22
}

const createWrapper = (overrides: Partial<AssetNode> = {}, props = {}) =>
  shallowMount(AssetCard, { props: { asset: { ...asset, ...overrides }, ...props } })

describe('AssetCard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-20T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the connection string instead of a generic protocol label', () => {
    const wrapper = createWrapper()
    expect(wrapper.find('.asset-connection').text()).toBe('root@10.0.0.8:22')
    expect(wrapper.find('.asset-connection').attributes('title')).toBe('root@10.0.0.8:22')
  })

  it('falls back to the protocol label for a host without address or user', () => {
    const wrapper = createWrapper({ username: undefined, ip: undefined })
    expect(wrapper.find('.asset-connection').text()).toBe('personal.hostType')
  })

  it('highlights the search query in the name and the connection string', () => {
    const wrapper = createWrapper({}, { highlight: 'pro' })
    expect(wrapper.find('.asset-name-text mark').text()).toBe('pro')
    expect(wrapper.find('.asset-name-text').text()).toBe('web-prod-1')
    expect(wrapper.find('.asset-connection mark').exists()).toBe(false)

    const byAddress = createWrapper({}, { highlight: '10.0' })
    expect(byAddress.find('.asset-connection mark').text()).toBe('10.0')
  })

  it('picks the icon by host type and labels bastion hosts', () => {
    expect(createWrapper().findComponent({ name: 'LaptopOutlined' }).exists()).toBe(true)
    expect(createWrapper({ asset_type: 'person-switch-cisco' }).findComponent({ name: 'ClusterOutlined' }).exists()).toBe(true)

    const bastion = createWrapper({ asset_type: 'organization' })
    expect(bastion.findComponent({ name: 'GatewayOutlined' }).exists()).toBe(true)
    expect(bastion.find('.asset-tag').text()).toBe('personal.bastionHost')
    expect(createWrapper().find('.asset-tag').exists()).toBe(false)
  })

  it('tints the icon with the color tag of the host', () => {
    expect(createWrapper({ colorTag: 'red' }).find('.asset-card').attributes('style')).toContain('--asset-accent: #e5484d')
    expect(createWrapper().find('.asset-card').attributes('style')).toBeUndefined()
  })

  it('shows when the host was last connected', () => {
    expect(createWrapper({ lastConnected: '2026-04-20 09:00:00' }).find('.asset-last-connected').text()).toBe('3 hours ago')
    expect(createWrapper().find('.asset-last-connected').exists()).toBe(false)
  })

  it('marks favorite hosts and toggles the favorite from the card', async () => {
    const wrapper = createWrapper({ favorite: true })
    expect(wrapper.find('.asset-favorite-mark').exists()).toBe(true)
    expect(wrapper.find('.favorite-button').attributes('title')).toBe('personal.removeFromFavorites')
    await wrapper.find('.favorite-button').trigger('click')
    expect(wrapper.emitted('favorite')).toHaveLength(1)
    expect(wrapper.emitted('click')).toBeUndefined()

    const plain = createWrapper()
    expect(plain.find('.asset-favorite-mark').exists()).toBe(false)
    expect(plain.find('.favorite-button').attributes('title')).toBe('personal.addToFavorites')
    expect(createWrapper({ uuid: undefined }).find('.favorite-button').exists()).toBe(false)
  })

  it('connects from the connect button and from Enter on the focused card', async () => {
    const wrapper = createWrapper()
    await wrapper.find('.connect-button').trigger('click')
    await wrapper.find('.asset-card').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('double-click')).toHaveLength(2)
    expect(wrapper.emitted('click')).toBeUndefined()
    expect(wrapper.find('.asset-card').attributes('tabindex')).toBe('0')
  })

  it('does not connect when Enter is pressed on a button inside the card', async () => {
    const wrapper = createWrapper()
    await wrapper.find('.edit-button').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('double-click')).toBeUndefined()
  })

  it('toggles the selection with Enter in selection mode', async () => {
    const wrapper = createWrapper({}, { selectionMode: true })
    await wrapper.find('.asset-card').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')).toHaveLength(1)
    expect(wrapper.emitted('double-click')).toBeUndefined()
  })

  it('emits edit, delete and context menu actions', async () => {
    const wrapper = createWrapper()
    await wrapper.find('.edit-button').trigger('click')
    await wrapper.find('.delete-button').trigger('click')
    await wrapper.find('.asset-card').trigger('contextmenu')
    expect(wrapper.emitted('edit')).toHaveLength(1)
    expect(wrapper.emitted('delete')).toHaveLength(1)
    expect(wrapper.emitted('context-menu')).toHaveLength(1)
  })

  it('offers neither connect nor delete on the built-in bastion host', () => {
    const wrapper = createWrapper({ asset_type: 'organization' })
    expect(wrapper.find('.connect-button').exists()).toBe(false)
    expect(wrapper.find('.delete-button').exists()).toBe(false)
  })
})
