import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import SettingsNavIcon from '../SettingsNavIcon.vue'

describe('SettingsNavIcon', () => {
  it('draws the named icon as an outline that follows the text color', () => {
    const wrapper = mount(SettingsNavIcon, { props: { name: 'terminal' } })

    const svg = wrapper.find('svg.settings-nav-icon')
    expect(svg.attributes('stroke')).toBe('currentColor')
    expect(svg.attributes('fill')).toBe('none')
    expect(wrapper.findAll('path')).toHaveLength(3)
  })

  it('draws a different icon for a different name', () => {
    const about = mount(SettingsNavIcon, { props: { name: 'about' } })
      .find('path')
      .attributes('d')
    const privacy = mount(SettingsNavIcon, { props: { name: 'privacy' } })
      .find('path')
      .attributes('d')

    expect(about).not.toBe(privacy)
  })
})
