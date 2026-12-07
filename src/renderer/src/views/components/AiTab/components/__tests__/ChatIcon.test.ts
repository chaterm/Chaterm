import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import ChatIcon from '../ChatIcon.vue'

describe('ChatIcon', () => {
  it('draws the named icon as an outline that follows the text color', () => {
    const wrapper = mount(ChatIcon, { props: { name: 'copy' } })

    const svg = wrapper.find('svg.chat-icon')
    expect(svg.attributes('stroke')).toBe('currentColor')
    expect(svg.attributes('fill')).toBe('none')
    expect(svg.attributes('data-icon')).toBe('copy')
    expect(wrapper.findAll('path')).toHaveLength(2)
  })

  it('draws a different icon for a different name', () => {
    const like = mount(ChatIcon, { props: { name: 'like' } })
      .findAll('path')
      .map((path) => path.attributes('d'))
    const dislike = mount(ChatIcon, { props: { name: 'dislike' } })
      .findAll('path')
      .map((path) => path.attributes('d'))

    expect(like).not.toEqual(dislike)
  })

  it('paints the shape solid when filled', () => {
    const wrapper = mount(ChatIcon, { props: { name: 'star', filled: true } })

    expect(wrapper.find('svg').attributes('fill')).toBe('currentColor')
  })
})
