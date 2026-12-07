import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import EmptyState from '../EmptyState.vue'

describe('EmptyState', () => {
  it('renders only the title when nothing else is given', () => {
    const wrapper = mount(EmptyState, { props: { title: 'No Data' } })
    expect(wrapper.find('.empty-title').text()).toBe('No Data')
    expect(wrapper.classes()).not.toContain('empty-state--compact')
    expect(wrapper.find('.empty-icon').exists()).toBe(false)
    expect(wrapper.find('.empty-description').exists()).toBe(false)
    expect(wrapper.find('.empty-actions').exists()).toBe(false)
  })

  it('renders the icon, description and actions when they are provided', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'No hosts', description: 'Add one to get started', compact: true },
      slots: { icon: '<i class="icon"></i>', default: '<button>Add</button>' }
    })
    expect(wrapper.classes()).toContain('empty-state--compact')
    expect(wrapper.find('.empty-icon .icon').exists()).toBe(true)
    expect(wrapper.find('.empty-description').text()).toBe('Add one to get started')
    expect(wrapper.find('.empty-actions button').text()).toBe('Add')
  })
})
