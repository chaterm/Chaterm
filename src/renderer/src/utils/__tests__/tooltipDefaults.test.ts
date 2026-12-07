import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { Tooltip } from 'ant-design-vue'
import { applyTooltipDefaults, TOOLTIP_MOUSE_ENTER_DELAY } from '../tooltipDefaults'

describe('applyTooltipDefaults', () => {
  it('delays tooltips that do not set their own delay and leaves explicit delays alone', () => {
    applyTooltipDefaults()

    const byDefault = mount(Tooltip, { props: { title: 'tip' }, slots: { default: () => h('span', 'target') } })
    expect(byDefault.props('mouseEnterDelay')).toBe(TOOLTIP_MOUSE_ENTER_DELAY)

    const explicit = mount(Tooltip, { props: { title: 'tip', mouseEnterDelay: 1 }, slots: { default: () => h('span', 'target') } })
    expect(explicit.props('mouseEnterDelay')).toBe(1)
  })
})
