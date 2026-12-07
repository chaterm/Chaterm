import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import TerminalStatusBar from '../terminalStatusBar.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'en-US',
  messages: {
    'en-US': {
      term: {
        statusConnected: 'Connected',
        statusDisconnected: 'Disconnected',
        statusRecording: 'Recording',
        statusLatency: 'Connection latency',
        statusEncoding: 'Encoding',
        statusSize: 'Terminal size'
      }
    }
  }
})

const mountBar = (props: Record<string, unknown> = {}) =>
  mount(TerminalStatusBar, {
    props: { host: '10.0.0.8', cols: 120, rows: 32, connected: true, ...props },
    global: { plugins: [i18n] }
  })

describe('terminalStatusBar', () => {
  it('shows user, host, working directory, latency, encoding and size', () => {
    const wrapper = mountBar({ user: 'root', cwd: '/var/log', latencyMs: 23 })

    expect(wrapper.find('.status-connection').text()).toBe('root@10.0.0.8')
    expect(wrapper.find('.status-connection').classes()).toContain('connected')
    expect(wrapper.find('.status-connection').attributes('title')).toBe('Connected')
    expect(wrapper.find('.status-cwd').text()).toBe('/var/log')
    expect(wrapper.find('.status-latency').text()).toBe('23 ms')
    expect(wrapper.text()).toContain('UTF-8')
    expect(wrapper.text()).toContain('120x32')
  })

  it('hides the fields it has no value for', () => {
    const wrapper = mountBar({ connected: false })

    expect(wrapper.find('.status-connection').text()).toBe('10.0.0.8')
    expect(wrapper.find('.status-connection').classes()).not.toContain('connected')
    expect(wrapper.find('.status-connection').attributes('title')).toBe('Disconnected')
    expect(wrapper.find('.status-cwd').exists()).toBe(false)
    expect(wrapper.find('.status-latency').exists()).toBe(false)
    expect(wrapper.find('.status-recording').exists()).toBe(false)
  })

  it.each([
    [0, 'fast'],
    [99, 'fast'],
    [100, 'medium'],
    [299, 'medium'],
    [300, 'slow']
  ])('colours a latency of %i ms as %s', (latencyMs, level) => {
    expect(mountBar({ latencyMs }).find('.status-latency').classes()).toContain(level)
  })

  it('shows the recording indicator and asks to reveal the log on click', async () => {
    const wrapper = mountBar({ recording: true, logFilePath: '/logs/host.log' })
    const recording = wrapper.find('.status-recording')

    expect(recording.text()).toBe('Recording')
    expect(recording.attributes('title')).toBe('/logs/host.log')

    await recording.trigger('click')
    expect(wrapper.emitted('revealLog')).toHaveLength(1)
  })
})
