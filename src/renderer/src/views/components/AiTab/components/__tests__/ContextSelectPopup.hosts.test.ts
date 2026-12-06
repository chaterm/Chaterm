import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import ContextSelectPopup from '../ContextSelectPopup.vue'
import { contextInjectionKey } from '../../composables/useContext'
import type { Host, HostOption } from '../../types'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}))

const group = (key: string, type: 'group' | 'bastion', extra: Partial<HostOption> = {}): HostOption => ({
  key,
  label: key,
  value: key,
  uuid: key,
  connect: '',
  type,
  selectable: false,
  level: 0,
  childrenCount: 3,
  ...extra
})

const hostRow = (key: string, level: number): HostOption => ({
  key,
  label: key,
  title: `${key}-remark`,
  value: key,
  uuid: key,
  connect: 'person',
  type: 'personal',
  selectable: true,
  level
})

const iconNames = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('.group-icon').map((icon) => icon.attributes('name'))

const mountHosts = (options: { chatType?: string; selection?: Record<string, { selected: number; total: number }>; hosts?: Host[] } = {}) => {
  const selection = options.selection ?? {}
  const context = {
    showContextPopup: ref(true),
    currentMenuLevel: ref('hosts'),
    searchValue: ref(''),
    hovered: ref(null),
    keyboardSelectedIndex: ref(-1),
    popupPosition: ref(null),
    popupReady: ref(true),
    currentMode: ref('create'),
    searchInputRef: ref(null),
    chatTypeValue: ref(options.chatType ?? 'agent'),
    hosts: ref(options.hosts ?? []),
    filteredHostOptions: ref([
      group('prod', 'group', { expanded: true }),
      hostRow('web-1', 1),
      group('jump', 'bastion', { title: 'Jump name' }),
      group('empty', 'group', { childrenCount: 0 }),
      group('favorites_personal', 'group'),
      hostRow('solo', 0)
    ]),
    hostOptionsLoading: ref(false),
    isHostSelected: (item: HostOption) => item.key === 'web-1',
    onHostClick: vi.fn(),
    toggleJumpserverExpand: vi.fn(),
    groupSelection: (item: HostOption) => selection[item.key] ?? { selected: 0, total: item.childrenCount ?? 0 },
    toggleGroupSelection: vi.fn(),
    selectAllHosts: vi.fn(),
    clearAllHosts: vi.fn(),
    allVisibleHostsSelected: ref(false),
    displayedOpenedHosts: ref([]),
    handleMouseOver: vi.fn(),
    handleSearchKeyDown: vi.fn()
  }
  const wrapper = mount(ContextSelectPopup, {
    global: {
      stubs: { teleport: true, 'a-input': true, ChatIcon: true },
      mocks: { $t: (key: string, params?: { count: number }) => (params ? `${key}:${params.count}` : key) },
      provide: { [contextInjectionKey as symbol]: context }
    }
  })
  return { wrapper, context }
}

describe('ContextSelectPopup host groups', () => {
  it('renders group rows with their name, count and selection state', () => {
    const { wrapper } = mountHosts({
      selection: { prod: { selected: 3, total: 3 }, jump: { selected: 1, total: 3 }, empty: { selected: 0, total: 0 } }
    })
    const groups = wrapper.findAll('.select-group')

    expect(groups).toHaveLength(4)
    // Asset groups and folders, bastion hosts and the favorites each have their own icon
    expect(iconNames(wrapper)).toEqual(['folder', 'terminal', 'folder', 'star'])
    expect(groups[0].classes()).toContain('expanded')
    expect(groups[0].find('.group-count').text()).toBe('3/3')
    expect(groups[0].find('.group-checkbox').classes()).toContain('is-checked')
    expect(groups[0].find('.group-checkbox').attributes('aria-checked')).toBe('true')

    // A bastion shows its name first and its address as the remark
    expect(groups[1].find('.group-label').text()).toContain('Jump name')
    expect(groups[1].find('.host-item-remark').text()).toBe('jump')
    expect(groups[1].find('.group-count').text()).toBe('1/3')
    expect(groups[1].find('.group-checkbox').classes()).toContain('is-partial')
    expect(groups[1].find('.group-checkbox').attributes('aria-checked')).toBe('mixed')

    // A group with nothing selectable has no checkbox
    expect(groups[2].find('.group-count').text()).toBe('0')
    expect(groups[2].find('.group-checkbox').exists()).toBe(false)
  })

  it('selects the group from its checkbox and expands it from the row', async () => {
    const { wrapper, context } = mountHosts()
    const prod = wrapper.findAll('.select-group')[0]

    expect(prod.find('.group-checkbox').attributes('aria-checked')).toBe('false')
    expect(prod.find('.group-count').classes()).not.toContain('has-selected')

    await prod.find('.group-checkbox').trigger('click')
    expect(context.toggleGroupSelection).toHaveBeenCalledWith(expect.objectContaining({ key: 'prod' }))
    expect(context.toggleJumpserverExpand).not.toHaveBeenCalled()

    await prod.trigger('click')
    expect(context.toggleJumpserverExpand).toHaveBeenCalledWith('prod')

    await prod.trigger('mouseover')
    expect(context.handleMouseOver).toHaveBeenCalledWith('prod', 0)
  })

  it('marks selected hosts and indents the hosts of a group', async () => {
    const { wrapper, context } = mountHosts()
    const rows = wrapper.findAll('.select-item:not(.select-group)')

    expect(rows[0].classes()).toEqual(expect.arrayContaining(['select-child', 'is-selected']))
    expect(rows[0].text()).toContain('web-1-remark')
    expect(rows[1].classes()).not.toContain('select-child')
    expect(rows[1].classes()).not.toContain('is-selected')

    await rows[1].trigger('click')
    expect(context.onHostClick).toHaveBeenCalledWith(expect.objectContaining({ key: 'solo' }))
  })

  it('shows the selected count in the footer only when hosts are selected', () => {
    expect(mountHosts().wrapper.find('.batch-selected-count').exists()).toBe(false)

    const { wrapper } = mountHosts({ hosts: [{ host: 'web-1', uuid: 'web-1', connection: 'person' }] })
    expect(wrapper.find('.batch-selected-count').text()).toBe('ai.selectedHostCount:1')
  })

  it('hides group checkboxes outside agent mode', () => {
    const { wrapper } = mountHosts({ chatType: 'cmd' })
    expect(wrapper.find('.group-checkbox').exists()).toBe(false)
    expect(wrapper.find('.host-batch-footer').exists()).toBe(false)
  })
})
