import { describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import AssetList from '../AssetList.vue'
import AssetCard from '../AssetCard.vue'
import type { AssetNode } from '../../utils/types'

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string) => key } }
}))

const groups: AssetNode[] = [
  {
    key: 'production',
    title: 'Production',
    children: [
      { key: 'web', uuid: 'web-1', title: 'Web 1', ip: '10.0.0.1', favorite: true, lastConnected: '2026-04-20 09:00:00' },
      { key: 'db', uuid: 'db-1', title: 'DB 1', ip: '10.0.0.2' }
    ]
  },
  {
    key: 'lab',
    title: 'Lab',
    children: [{ key: 'sandbox', uuid: 'sandbox-1', title: 'Sandbox', ip: '192.168.1.5', lastConnected: '2026-04-20 11:00:00' }]
  }
]

const createWrapper = (props = {}) => shallowMount(AssetList, { props: { assetGroups: groups, ...props } })
const cardTitles = (wrapper: ReturnType<typeof createWrapper>) => wrapper.findAllComponents(AssetCard).map((card) => card.props('asset').title)
const viewButton = (wrapper: ReturnType<typeof createWrapper>, index: number) => wrapper.findAll('.view-filter')[index]

describe('AssetList views', () => {
  it('shows the host count next to each group name', () => {
    const wrapper = createWrapper()
    expect(wrapper.findAll('.group-name').map((name) => name.text())).toEqual(['Production', 'Lab'])
    expect(wrapper.findAll('.group-count').map((count) => count.text())).toEqual(['2', '1'])
  })

  it('collapses and expands a group from its title', async () => {
    const wrapper = createWrapper()
    const toggle = wrapper.findAll('.group-toggle')[0]
    expect(toggle.attributes('aria-expanded')).toBe('true')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(cardTitles(wrapper)).toEqual(['Sandbox'])

    await toggle.trigger('click')
    expect(cardTitles(wrapper)).toEqual(['Web 1', 'DB 1', 'Sandbox'])
  })

  it('searches by address and passes the query to the cards for highlighting', () => {
    const wrapper = createWrapper({ searchValue: '192.168' })
    expect(cardTitles(wrapper)).toEqual(['Sandbox'])
    expect(wrapper.findComponent(AssetCard).props('highlight')).toBe('192.168')
  })

  it('filters to favorites and to recently connected hosts', async () => {
    const wrapper = createWrapper()
    expect(viewButton(wrapper, 0).classes()).toContain('active')

    await viewButton(wrapper, 1).trigger('click')
    expect(cardTitles(wrapper)).toEqual(['Web 1'])

    await viewButton(wrapper, 2).trigger('click')
    expect(wrapper.findAll('.group-name').map((name) => name.text())).toEqual(['common.recentConnections'])
    expect(cardTitles(wrapper)).toEqual(['Sandbox', 'Web 1'])
  })

  it('shows the no-results state, without create actions, when a view has no hosts', async () => {
    const wrapper = createWrapper({ assetGroups: [{ key: 'lab', title: 'Lab', children: [{ key: 'h', uuid: 'h', title: 'Host' }] }] })
    await viewButton(wrapper, 1).trigger('click')
    const empty = wrapper.findComponent({ name: 'EmptyState' })
    expect(empty.props('title')).toBe('common.noSearchResults')
    expect(empty.props('description')).toBeUndefined()
  })

  it('shows the first-run empty state, without view filters, when there are no hosts at all', () => {
    const wrapper = createWrapper({ assetGroups: [] })
    expect(wrapper.find('.view-filters').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'EmptyState' }).props('title')).toBe('personal.noAssets')
  })

  it('locks the view filter while hosts are being selected', () => {
    const wrapper = createWrapper({ selectionMode: true })
    expect(wrapper.findAll('.view-filter').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('forwards the favorite toggle of a card', () => {
    const wrapper = createWrapper()
    wrapper.findComponent(AssetCard).vm.$emit('favorite', groups[0].children![0])
    expect(wrapper.emitted('asset-favorite')).toEqual([[groups[0].children![0]]])
  })
})

describe('AssetList keyboard navigation', () => {
  // Real cards are stubbed out, so lay out plain focusable cards: two in the first row, one in the second.
  const mountWithCards = () => {
    const wrapper = shallowMount(AssetList, {
      props: { assetGroups: groups },
      attachTo: document.body,
      global: { stubs: { AssetCard: { template: '<div class="asset-card" tabindex="0"><button class="inner" /></div>' } } }
    })
    const positions = [
      { top: 0, left: 0 },
      { top: 0, left: 300 },
      { top: 100, left: 0 }
    ]
    const cards = wrapper.findAll('.asset-card')
    cards.forEach((card, index) => {
      card.element.getBoundingClientRect = () => positions[index] as DOMRect
    })
    return { wrapper, cards }
  }

  it('moves focus between cards with the arrow keys', async () => {
    const { wrapper, cards } = mountWithCards()
    await cards[0].trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cards[1].element)

    await cards[1].trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cards[2].element)
    wrapper.unmount()
  })

  it('leaves focus alone at the edge, for other keys and for keys pressed inside a card', async () => {
    const { wrapper, cards } = mountWithCards()
    ;(cards[0].element as HTMLElement).focus()

    await cards[0].trigger('keydown', { key: 'ArrowUp' })
    await cards[0].trigger('keydown', { key: 'a' })
    await cards[0].find('.inner').trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cards[0].element)
    wrapper.unmount()
  })
})
