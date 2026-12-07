import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SkeletonRows from '../SkeletonRows.vue'

describe('SkeletonRows', () => {
  it('renders three placeholder lines by default and announces the loading label', () => {
    const wrapper = mount(SkeletonRows, { props: { label: 'Loading' } })
    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.attributes('aria-label')).toBe('Loading')
    expect(wrapper.findAll('.skeleton-rows__line')).toHaveLength(3)
  })

  it('renders the requested number of lines and cycles their widths', () => {
    const wrapper = mount(SkeletonRows, { props: { label: 'Loading', rows: 4 } })
    const widths = wrapper.findAll('.skeleton-rows__line').map((line) => (line.element as HTMLElement).style.width)
    expect(widths).toEqual(['72%', '54%', '64%', '72%'])
  })
})
