import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AssetContextMenu from '../AssetContextMenu.vue'
import type { AssetNode } from '../../utils/types'

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string) => key } }
}))

const host: AssetNode = { key: 'host', uuid: 'host-1', title: 'Host', asset_type: 'person', ip: '10.0.0.1' }

const createWrapper = (asset: AssetNode) =>
  mount(AssetContextMenu, {
    props: { visible: true, position: { x: 10, y: 10 }, asset },
    global: { stubs: { teleport: true } }
  })

const labels = (wrapper: ReturnType<typeof createWrapper>) => wrapper.findAll('.context-menu-item').map((item) => item.text())
const clickItem = (wrapper: ReturnType<typeof createWrapper>, label: string) =>
  wrapper
    .findAll('.context-menu-item')
    .find((item) => item.text().startsWith(label))!
    .trigger('click')

describe('AssetContextMenu', () => {
  it('offers favorite and copy actions for a host', async () => {
    const wrapper = createWrapper(host)
    expect(labels(wrapper)).toEqual([
      'common.connectEnter',
      'common.edit',
      'common.clone',
      'personal.addToFavorites',
      'personal.copyIp',
      'personal.copySshCommand',
      'common.remove'
    ])

    await clickItem(wrapper, 'personal.addToFavorites')
    await clickItem(wrapper, 'personal.copyIp')
    await clickItem(wrapper, 'personal.copySshCommand')
    expect(wrapper.emitted('favorite')).toHaveLength(1)
    expect(wrapper.emitted('copyIp')).toHaveLength(1)
    expect(wrapper.emitted('copySshCommand')).toHaveLength(1)
  })

  it('offers to remove an existing favorite', () => {
    expect(labels(createWrapper({ ...host, favorite: true }))).toContain('personal.removeFromFavorites')
  })

  it('hides the copy actions without an address and the SSH command for bastion hosts', () => {
    expect(labels(createWrapper({ ...host, ip: undefined }))).not.toContain('personal.copyIp')

    const bastion = labels(createWrapper({ ...host, asset_type: 'organization' }))
    expect(bastion).toContain('personal.copyIp')
    expect(bastion).not.toContain('personal.copySshCommand')
  })
})
