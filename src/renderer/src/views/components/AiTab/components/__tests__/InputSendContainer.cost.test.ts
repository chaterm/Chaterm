import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import InputSendContainer from '../InputSendContainer.vue'
import { useSessionState, type ChatTab } from '../../composables/useSessionState'
import i18n from '@/locales'

vi.mock('@/utils/edition', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/utils/edition')>()), getDeployStatus: () => 1 }))
vi.mock('@/utils/telemetry', () => ({ captureButtonClick: vi.fn() }))
vi.mock('../voice/voiceInput.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../ContextSelectPopup.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../CommandSelectPopup.vue', () => ({ default: { template: '<span />' } }))

const api = new Proxy({} as Record<string, unknown>, {
  get: (target, key: string) => target[key] ?? vi.fn().mockResolvedValue(undefined)
})
;(globalThis as any).window.api = api

describe('InputSendContainer usage ring', () => {
  const apiReq = (info: Record<string, unknown>, say = 'api_req_started') => ({ ts: 1, type: 'say', say, text: JSON.stringify(info) })

  const ringTooltip = (lastStateChatermMessages: unknown[]) => {
    const state = useSessionState()
    const tab = reactive({
      id: 't1',
      title: 't1',
      hosts: [],
      chatType: 'agent',
      autoUpdateHost: false,
      session: { ...state.createEmptySessionState(), lastStateChatermMessages },
      chatInputParts: [],
      modelValue: '',
      welcomeTip: ''
    }) as unknown as ChatTab
    state.chatTabs.value = [tab]
    state.currentChatId.value = 't1'
    const wrapper = mount(InputSendContainer, {
      props: { isActiveTab: true, sendMessage: vi.fn(), handleInterrupt: vi.fn() },
      global: {
        plugins: [i18n],
        stubs: {
          'a-tooltip': { props: ['title'], template: '<span class="tooltip" :data-title="title"><slot /></span>' },
          'a-button': { template: '<button><slot /></button>' }
        }
      }
    })
    return wrapper
      .findAll('.tooltip')
      .find((tooltip) => tooltip.find('.context-usage-ring').exists())
      ?.attributes('data-title')
  }

  it('adds the accumulated cost of every request to the tooltip', () => {
    const tooltip = ringTooltip([
      apiReq({ cost: 0.5 }, 'deleted_api_reqs'),
      apiReq({ tokensIn: 100, tokensOut: 50, cost: 0.0123, contextWindow: 1000 }),
      { ts: 2, type: 'say', say: 'text', text: 'not a request' },
      apiReq({ tokensIn: 300, tokensOut: 100, cost: 0.02, contextWindow: 1000 })
    ])

    expect(tooltip).toContain('40%')
    expect(tooltip).toContain('$0.5323')
  })

  it('shows dollars with two decimals from one dollar up', () => {
    expect(ringTooltip([apiReq({ tokensIn: 100, cost: 1.239, contextWindow: 1000 })])).toContain('$1.24')
  })

  it('leaves the cost out when the provider reports none', () => {
    const tooltip = ringTooltip([apiReq({ tokensIn: 100, tokensOut: 50, contextWindow: 1000 })])

    expect(tooltip).toContain('15%')
    expect(tooltip).not.toContain('$')
  })
})
