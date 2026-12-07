import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AssetSearch from '../AssetSearch.vue'

const mocks = vi.hoisted(() => ({ info: vi.fn() }))

vi.mock('ant-design-vue', () => ({
  Modal: { info: mocks.info },
  message: { success: vi.fn(), error: vi.fn() }
}))

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string) => key } }
}))

const focus = vi.fn()

const createWrapper = (props = {}) =>
  mount(AssetSearch, {
    props,
    global: {
      stubs: {
        'a-input': { template: '<div class="a-input"><slot name="prefix" /><slot name="suffix" /></div>', methods: { focus } },
        'a-button': { template: '<button class="a-button" v-bind="$attrs"><slot name="icon" /><slot /></button>' },
        'a-dropdown': { template: '<div class="a-dropdown"><slot /><slot name="overlay" /></div>' },
        'a-menu': { name: 'AMenu', template: '<div class="a-menu"><slot /></div>', emits: ['click'] },
        'a-menu-item': { template: '<div class="a-menu-item"><slot /></div>' },
        'a-menu-divider': true
      }
    }
  })

describe('AssetSearch toolbar', () => {
  it('makes adding a host the primary action and enters selection mode from the select button', async () => {
    const wrapper = createWrapper()
    const buttons = wrapper.findAll('.action-buttons > .a-button')
    expect(buttons[0].classes()).toContain('primary-action')
    expect(buttons[0].text()).toBe('personal.newHost')

    await buttons[0].trigger('click')
    await buttons[1].trigger('click')
    expect(wrapper.emitted('new-asset')).toHaveLength(1)
    expect(wrapper.emitted('batch-delete')).toHaveLength(1)
  })

  it('groups import, export and the import guide under the more menu', async () => {
    const wrapper = createWrapper()
    const menu = wrapper.findComponent({ name: 'AMenu' })
    expect(wrapper.findAll('.a-menu-item').map((item) => item.text())).toEqual(['personal.import', 'personal.export', 'personal.importHelp'])

    const fileInput = wrapper.find('input[type="file"]').element as HTMLInputElement
    const openPicker = vi.spyOn(fileInput, 'click').mockImplementation(() => {})

    menu.vm.$emit('click', { key: 'import' })
    expect(openPicker).toHaveBeenCalledOnce()

    menu.vm.$emit('click', { key: 'export' })
    expect(wrapper.emitted('export-assets')).toHaveLength(1)

    menu.vm.$emit('click', { key: 'importHelp' })
    expect(mocks.info).toHaveBeenCalledWith(expect.objectContaining({ title: 'personal.importFormatTitle' }))
  })

  it('shows the search shortcut and focuses the search box on request', () => {
    const wrapper = createWrapper()
    expect(wrapper.find('.search-shortcut').text()).toMatch(/F$/)
    wrapper.vm.focusSearch()
    expect(focus).toHaveBeenCalledOnce()
  })

  it('replaces the actions with a cancel button in selection mode', async () => {
    const wrapper = createWrapper({ selectionMode: true })
    expect(wrapper.find('.action-buttons').exists()).toBe(false)
    await wrapper.find('.a-button').trigger('click')
    expect(wrapper.emitted('cancel-selection')).toHaveLength(1)
  })
})
