import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { notification } from 'ant-design-vue'
import InputSendContainer from '../InputSendContainer.vue'
import { useSessionState, type ChatTab } from '../../composables/useSessionState'
import i18n from '@/locales'

vi.mock('@/utils/edition', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/utils/edition')>()), getDeployStatus: () => 1 }))
vi.mock('@/utils/telemetry', () => ({ captureButtonClick: vi.fn() }))
vi.mock('../voice/voiceInput.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../ContextSelectPopup.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../CommandSelectPopup.vue', () => ({ default: { template: '<span />' } }))

const stageChatAttachment = vi.fn(async ({ srcAbsPath }: { srcAbsPath: string }) => ({ mode: 'as_is', refPath: srcAbsPath }))
const kbReadFile = vi.fn()
const api = new Proxy({ stageChatAttachment, kbReadFile, getPathForFile: (file: File) => `/Users/demo/${file.name}` } as Record<string, unknown>, {
  get: (target, key: string) => target[key] ?? vi.fn().mockResolvedValue(undefined)
})
;(globalThis as any).window.api = api

const PNG = { type: 'image', mediaType: 'image/png', data: 'AAAA' }

describe('InputSendContainer attachments', () => {
  const setup = (chatInputParts: unknown[] = []) => {
    const state = useSessionState()
    const tab = reactive({
      id: 't1',
      title: 't1',
      hosts: [],
      chatType: 'agent',
      autoUpdateHost: false,
      session: state.createEmptySessionState(),
      chatInputParts,
      modelValue: '',
      welcomeTip: ''
    }) as unknown as ChatTab
    state.chatTabs.value = [tab]
    state.currentChatId.value = 't1'
    const wrapper = mount(InputSendContainer, {
      props: { isActiveTab: true, sendMessage: vi.fn(), handleInterrupt: vi.fn() },
      global: {
        plugins: [i18n],
        stubs: { 'a-tooltip': { template: '<span><slot /></span>' }, 'a-button': { template: '<button><slot /></button>' } }
      }
    })
    return { wrapper, tab }
  }

  const drop = async (wrapper: ReturnType<typeof setup>['wrapper'], dataTransfer: Record<string, unknown>) => {
    await wrapper.get('[data-testid="ai-message-input"]').trigger('drop', { dataTransfer: { getData: () => '', files: [], ...dataTransfer } })
    await flushPromises()
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('attaches files dropped from the operating system', async () => {
    const { wrapper, tab } = setup()

    await drop(wrapper, { files: [new File(['png'], 'shot.png', { type: 'image/png' }), new File(['log'], 'app.log', { type: 'text/plain' })] })

    // The image is read asynchronously before it is attached
    await vi.waitFor(() => expect(tab.chatInputParts).toContainEqual({ type: 'image', mediaType: 'image/png', data: btoa('png') }))
    await vi.waitFor(() => expect(stageChatAttachment).toHaveBeenCalled())
    expect(stageChatAttachment).toHaveBeenCalledWith({ taskId: 't1', srcAbsPath: '/Users/demo/app.log' })
  })

  it('ignores a drop that carries neither a context payload nor files', async () => {
    const { wrapper, tab } = setup()

    await drop(wrapper, {})

    expect(tab.chatInputParts).toEqual([])
    expect(stageChatAttachment).not.toHaveBeenCalled()
  })

  it('rejects a knowledge base image in a format the models do not accept', async () => {
    const warning = vi.spyOn(notification, 'warning').mockImplementation(() => undefined)
    const { wrapper, tab } = setup()
    const payload = encodeURIComponent(JSON.stringify({ contextType: 'image', relPath: 'img/logo.svg', name: 'logo.svg' }))

    await drop(wrapper, { getData: () => `<span data-chaterm-context="${payload}"></span>` })

    expect(kbReadFile).not.toHaveBeenCalled()
    expect(warning).toHaveBeenCalledTimes(1)
    expect(tab.chatInputParts).toEqual([])
  })

  it('warns when an image is attached for a model known to be text-only', async () => {
    const { wrapper, tab } = setup([PNG])
    const warning = () => wrapper.find('[data-testid="ai-image-model-warning"]')

    expect(warning().exists()).toBe(false)

    tab.modelValue = 'deepseek-chat'
    await flushPromises()
    expect(warning().exists()).toBe(true)
  })
})
