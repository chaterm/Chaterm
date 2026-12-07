import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const mockK8sStore = vi.hoisted(() => ({
  clusters: [] as Array<{ id: string; name: string }>,
  activeClusterId: null as string | null,
  loading: false,
  loadClusters: vi.fn()
}))

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/store/k8sStore', () => ({ useK8sStore: () => mockK8sStore }))
vi.mock('@/utils/eventBus', () => ({ default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }))
vi.mock('../ClusterItem.vue', () => ({
  default: { name: 'ClusterItem', props: ['cluster', 'isActive'], template: '<div class="cluster-item">{{ cluster.name }}</div>' }
}))
vi.mock('../ClusterSettings.vue', () => ({ default: { name: 'ClusterSettings', template: '<div />' } }))

import ClusterSidebar from '../ClusterSidebar.vue'

const mountSidebar = () =>
  mount(ClusterSidebar, {
    props: { collapsed: false },
    global: { stubs: { 'a-button': true, 'a-empty': { template: '<div class="a-empty" />' } } }
  })

describe('ClusterSidebar loading state', () => {
  beforeEach(() => {
    mockK8sStore.clusters = []
    mockK8sStore.loading = false
  })

  it('shows placeholder rows while the first cluster load is pending', () => {
    mockK8sStore.loading = true
    const wrapper = mountSidebar()

    expect(wrapper.find('.cluster-list .skeleton-rows').exists()).toBe(true)
    expect(wrapper.find('.empty-clusters').exists()).toBe(false)
  })

  it('shows the empty state once loading settles with no clusters', () => {
    const wrapper = mountSidebar()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(false)
    expect(wrapper.find('.empty-clusters').exists()).toBe(true)
  })

  it('keeps the clusters visible while they refresh', () => {
    mockK8sStore.loading = true
    mockK8sStore.clusters = [{ id: 'c1', name: 'prod' }]
    const wrapper = mountSidebar()

    expect(wrapper.find('.skeleton-rows').exists()).toBe(false)
    expect(wrapper.find('.cluster-item').text()).toBe('prod')
  })
})
