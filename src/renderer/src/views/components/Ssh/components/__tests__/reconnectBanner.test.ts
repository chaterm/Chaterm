import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ReconnectBanner from '../reconnectBanner.vue'
import type { ReconnectBannerState } from '../../utils/reconnectBanner'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  })
}))

const mountBanner = (state: ReconnectBannerState) => mount(ReconnectBanner, { props: { state } })

describe('reconnectBanner', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the disconnected hint with a reconnect button', async () => {
    const wrapper = mountBanner({ status: 'disconnected' })

    expect(wrapper.find('.reconnect-banner-text').text()).toBe('ssh.disconnected ssh.pressEnterToReconnect')
    expect(wrapper.find('.reconnect-banner').classes()).toContain('is-disconnected')
    expect(wrapper.find('.reconnect-banner-spinner').exists()).toBe(false)

    await wrapper.find('.reconnect-banner-button').trigger('click')
    expect(wrapper.emitted('reconnect')).toHaveLength(1)
  })

  it('keeps focus in the terminal by cancelling mousedown on the button', () => {
    const wrapper = mountBanner({ status: 'disconnected' })
    const event = new MouseEvent('mousedown', { cancelable: true })
    wrapper.find('.reconnect-banner-button').element.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('shows a spinner and no button while connecting', () => {
    const manual = mountBanner({ status: 'connecting' })
    expect(manual.find('.reconnect-banner-text').text()).toBe('ssh.reconnecting')
    expect(manual.find('.reconnect-banner-spinner').exists()).toBe(true)
    expect(manual.find('.reconnect-banner-button').exists()).toBe(false)

    const auto = mountBanner({ status: 'attempting', current: 2, max: 3 })
    expect(auto.find('.reconnect-banner-text').text()).toBe('ssh.autoReconnect.attemptProgress:{"current":2,"max":3}')
    expect(auto.find('.reconnect-banner-spinner').exists()).toBe(true)
    expect(auto.find('.reconnect-banner-button').exists()).toBe(false)
  })

  it('shows the offline and failed states', () => {
    const offline = mountBanner({ status: 'offline' })
    expect(offline.find('.reconnect-banner-text').text()).toBe('ssh.autoReconnect.networkOfflineWaitingRestoration')
    expect(offline.find('.reconnect-banner-button').exists()).toBe(false)

    const failed = mountBanner({ status: 'failed', max: 3 })
    expect(failed.find('.reconnect-banner-text').text()).toBe('ssh.autoReconnect.stoppedAfterMaxAttempts:{"max":3}')
    expect(failed.find('.reconnect-banner-button').exists()).toBe(true)
  })

  it('counts the retry delay down and stops at one second', async () => {
    const wrapper = mountBanner({ status: 'waitingRetry', seconds: 3 })
    const text = () => wrapper.find('.reconnect-banner-text').text()

    expect(text()).toBe('ssh.autoReconnect.retryingInSeconds:{"seconds":3}')

    await vi.advanceTimersByTimeAsync(1000)
    expect(text()).toBe('ssh.autoReconnect.retryingInSeconds:{"seconds":2}')

    await vi.advanceTimersByTimeAsync(5000)
    expect(text()).toBe('ssh.autoReconnect.retryingInSeconds:{"seconds":1}')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('restarts the countdown for a new retry and stops it when the state moves on', async () => {
    const wrapper = mountBanner({ status: 'waitingRetry', seconds: 2 })
    await vi.advanceTimersByTimeAsync(1000)

    await wrapper.setProps({ state: { status: 'waitingRetry', seconds: 4 } })
    expect(wrapper.find('.reconnect-banner-text').text()).toBe('ssh.autoReconnect.retryingInSeconds:{"seconds":4}')

    await wrapper.setProps({ state: { status: 'attempting', current: 2, max: 3 } })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears the countdown on unmount', () => {
    const wrapper = mountBanner({ status: 'waitingRetry', seconds: 5 })
    expect(vi.getTimerCount()).toBe(1)

    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
