import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ScrollToBottomButton from '../scrollToBottomButton.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('scrollToBottomButton', () => {
  it('emits scroll on click and labels the button', async () => {
    const wrapper = mount(ScrollToBottomButton, { props: { hasNewOutput: false } })
    const button = wrapper.find('button')

    expect(button.attributes('title')).toBe('ssh.scrollToBottom')
    expect(button.attributes('aria-label')).toBe('ssh.scrollToBottom')
    expect(wrapper.find('.scroll-to-bottom-dot').exists()).toBe(false)

    await button.trigger('click')
    expect(wrapper.emitted('scroll')).toHaveLength(1)
  })

  it('keeps focus in the terminal by cancelling mousedown', async () => {
    const wrapper = mount(ScrollToBottomButton, { props: { hasNewOutput: false } })
    const event = new MouseEvent('mousedown', { cancelable: true })
    wrapper.find('button').element.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('shows a dot when output arrived while scrolled up', () => {
    const wrapper = mount(ScrollToBottomButton, { props: { hasNewOutput: true } })

    expect(wrapper.find('.scroll-to-bottom-dot').exists()).toBe(true)
  })
})
