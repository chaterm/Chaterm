import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import Antd from 'ant-design-vue'
import InputSendContainer from '../InputSendContainer.vue'
import { useSessionState, type ChatTab } from '../../composables/useSessionState'
import { useModelConfiguration } from '../../composables/useModelConfiguration'
import { useModelRunOptions } from '../../composables/useModelRunOptions'
import i18n from '@/locales'

vi.mock('@renderer/agent/storage/state', () => ({
  getGlobalState: vi.fn().mockResolvedValue(undefined),
  updateGlobalState: vi.fn().mockResolvedValue(undefined),
  storeSecret: vi.fn(),
  getSecret: vi.fn()
}))
vi.mock('@/utils/telemetry', () => ({ captureButtonClick: vi.fn() }))

const uploads = vi.hoisted(() => ({ handleImageUpload: vi.fn(), handleFileUpload: vi.fn() }))
vi.mock('../../composables/useUserInteractions', async () => {
  const { ref } = await import('vue')
  return {
    useUserInteractions: () => ({
      imageInputRef: ref(),
      autoSendAfterVoice: ref(false),
      handleTranscriptionComplete: vi.fn(),
      handleTranscriptionError: vi.fn(),
      handleImageSelected: vi.fn(),
      hasClipboardImages: vi.fn(() => false),
      handlePasteImage: vi.fn(),
      ...uploads
    })
  }
})
vi.mock('../voice/voiceInput.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../ContextSelectPopup.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../CommandSelectPopup.vue', () => ({ default: { template: '<span />' } }))
;(globalThis as any).window.api = new Proxy({} as Record<string, unknown>, {
  get: (target, key: string) => target[key] ?? vi.fn().mockResolvedValue(undefined)
})

const MODELS = [
  { label: 'claude-opus-5-5', value: 'claude-opus-5-5', apiProvider: 'litellm' },
  { label: 'gpt-5.6', value: 'gpt-5.6', apiProvider: 'litellm' },
  { label: 'my-custom-model', value: 'my-custom-model', apiProvider: 'litellm' },
  { label: 'nova-pro', value: 'nova-pro', apiProvider: 'bedrock' }
]

describe('InputSendContainer model selector', () => {
  const setup = async (modelValue: string) => {
    const state = useSessionState()
    const tab = reactive({
      id: 't1',
      title: 't1',
      hosts: [],
      chatType: 'agent',
      autoUpdateHost: false,
      session: state.createEmptySessionState(),
      chatInputParts: [],
      modelValue,
      welcomeTip: ''
    }) as unknown as ChatTab
    state.chatTabs.value = [tab]
    state.currentChatId.value = 't1'
    useModelConfiguration().AgentAiModelsOptions.value = MODELS
    const wrapper = mount(InputSendContainer, {
      props: { isActiveTab: true, sendMessage: vi.fn(), handleInterrupt: vi.fn() },
      global: { plugins: [i18n, Antd] },
      attachTo: document.body
    })
    await flushPromises()
    return wrapper
  }

  const selected = (wrapper: Awaited<ReturnType<typeof setup>>) => wrapper.get('.model-select-responsive .ant-select-selection-item')

  beforeEach(async () => {
    await flushPromises()
    const { effort, fastMode } = useModelRunOptions()
    effort.value = undefined
    fastMode.value = false
  })

  it('renders the vendor logo for a model with a known vendor', async () => {
    const wrapper = await setup('claude-opus-5-5')

    expect(selected(wrapper).get('img.model-logo').classes()).not.toContain('model-logo-mono')
    expect(selected(wrapper).find('[data-testid="model-run-badges"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the logo in the selector only when the selector is wide enough for the full name', async () => {
    // jsdom has no layout, so report the selector width through a stubbed ResizeObserver.
    let reportWidth: (width: number) => void = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: unknown[]) => void) {
          reportWidth = (width) => callback([{ borderBoxSize: [{ inlineSize: width, blockSize: 24 }], contentRect: { width, height: 24 } }])
        }
        observe = vi.fn()
        unobserve = vi.fn()
        disconnect = vi.fn()
      }
    )
    const wrapper = await setup('claude-opus-5-5')
    const select = wrapper.get('.model-select-responsive')
    expect(select.classes()).not.toContain('show-selected-logo')

    reportWidth(360)
    await flushPromises()
    expect(select.classes()).toContain('show-selected-logo')

    reportWidth(60)
    await flushPromises()
    expect(select.classes()).not.toContain('show-selected-logo')
    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('lets single-colour logos follow the theme colour', async () => {
    const wrapper = await setup('gpt-5.6')

    expect(selected(wrapper).get('img.model-logo').classes()).toContain('model-logo-mono')
    wrapper.unmount()
  })

  it('offers image and file upload from the attach menu', async () => {
    const wrapper = await setup('claude-opus-5-5')

    await wrapper.get('[data-testid="attach-btn"]').trigger('click')
    await flushPromises()
    document.querySelector<HTMLElement>('[data-testid="attach-image"]')!.click()
    document.querySelector<HTMLElement>('[data-testid="attach-file"]')!.click()

    expect(uploads.handleImageUpload).toHaveBeenCalledTimes(1)
    expect(uploads.handleFileUpload).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('falls back to a generic icon for models without a known vendor', async () => {
    const wrapper = await setup('my-custom-model')

    expect(selected(wrapper).find('img.model-logo').exists()).toBe(false)
    expect(selected(wrapper).find('svg.model-logo[data-icon="robot"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the picked effort and fast mode next to the selected model', async () => {
    const wrapper = await setup('claude-opus-5-5')
    const { effort, fastMode } = useModelRunOptions()

    effort.value = 'xhigh'
    await flushPromises()
    expect(selected(wrapper).get('[data-testid="model-run-badges"]').text()).toBe('XHigh')
    expect(selected(wrapper).find('.model-run-badge-icon').exists()).toBe(false)

    effort.value = undefined
    fastMode.value = true
    await flushPromises()
    expect(selected(wrapper).find('.model-run-badge').exists()).toBe(false)
    expect(selected(wrapper).find('.model-run-badge-icon').exists()).toBe(true)
    wrapper.unmount()
  })

  it('hides the badges for providers that do not apply the options', async () => {
    const { effort, fastMode } = useModelRunOptions()
    effort.value = 'high'
    fastMode.value = true

    const wrapper = await setup('nova-pro')

    expect(selected(wrapper).find('[data-testid="model-run-badges"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
