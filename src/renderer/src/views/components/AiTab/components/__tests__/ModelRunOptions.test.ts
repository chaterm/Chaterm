import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ModelRunOptions from '../ModelRunOptions.vue'
import { useModelRunOptions } from '../../composables/useModelRunOptions'
import i18n from '@/locales'

const store = vi.hoisted(() => ({ state: {} as Record<string, unknown> }))

vi.mock('@renderer/agent/storage/state', () => ({
  getGlobalState: vi.fn(async (key: string) => store.state[key]),
  updateGlobalState: vi.fn(async (key: string, value: unknown) => {
    store.state[key] = value
  })
}))

const mountOptions = (supported = true) => mount(ModelRunOptions, { props: { supported }, global: { plugins: [i18n] } })

describe('ModelRunOptions', () => {
  beforeEach(async () => {
    store.state = {}
    await flushPromises()
    const { effort, fastMode } = useModelRunOptions()
    effort.value = undefined
    fastMode.value = false
  })

  it('starts with no effort picked and fast mode off', () => {
    const wrapper = mountOptions()

    expect(wrapper.findAll('.model-run-option.active')).toHaveLength(0)
    expect(wrapper.findAll('[data-testid^="reasoning-effort-"]').map((button) => button.text())).toEqual(['Low', 'Med', 'High', 'XHigh', 'Max'])
  })

  it('highlights the picked effort and fast mode', () => {
    const { effort, fastMode } = useModelRunOptions()
    effort.value = 'xhigh'
    fastMode.value = true

    const wrapper = mountOptions()

    expect(wrapper.get('[data-testid="reasoning-effort-xhigh"]').classes()).toContain('active')
    expect(wrapper.get('[data-testid="fast-mode-toggle"]').attributes('aria-pressed')).toBe('true')
  })

  it('saves the picked effort and clears it when the active level is clicked again', async () => {
    const wrapper = mountOptions()
    const high = wrapper.get('[data-testid="reasoning-effort-high"]')

    await high.trigger('click')
    expect(store.state.chatReasoningEffort).toBe('high')
    expect(high.classes()).toContain('active')

    await wrapper.get('[data-testid="reasoning-effort-max"]').trigger('click')
    expect(store.state.chatReasoningEffort).toBe('max')
    expect(high.classes()).not.toContain('active')

    await wrapper.get('[data-testid="reasoning-effort-max"]').trigger('click')
    expect(store.state.chatReasoningEffort).toBeUndefined()
    expect(wrapper.findAll('.model-run-option.active')).toHaveLength(0)
  })

  it('toggles fast mode', async () => {
    const wrapper = mountOptions()
    const toggle = wrapper.get('[data-testid="fast-mode-toggle"]')

    await toggle.trigger('click')
    expect(store.state.chatFastMode).toBe(true)
    expect(toggle.classes()).toContain('active')

    await toggle.trigger('click')
    expect(store.state.chatFastMode).toBe(false)
  })

  it('renders nothing when the provider does not apply the options', async () => {
    const wrapper = mountOptions(false)
    expect(wrapper.find('[data-testid="model-run-options"]').exists()).toBe(false)

    await wrapper.setProps({ supported: true })
    expect(wrapper.find('[data-testid="model-run-options"]').exists()).toBe(true)
  })
})
