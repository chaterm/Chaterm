import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { messageMock, notifyMock } = vi.hoisted(() => ({
  messageMock: { success: vi.fn() },
  notifyMock: { success: vi.fn(), error: vi.fn() }
}))

const translate = (key: string) => key
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: translate }) }))
vi.mock('ant-design-vue', () => ({ message: messageMock, notification: notifyMock }))

import NotificationConfig from '../NotificationConfig.vue'

const api = {
  listNotificationChannels: vi.fn(),
  saveNotificationChannel: vi.fn(),
  deleteNotificationChannel: vi.fn(),
  testNotificationChannel: vi.fn(),
  openExternalUrl: vi.fn()
}

const channel = (overrides: Record<string, unknown> = {}) => ({
  id: 'channel-1',
  type: 'dingtalk',
  name: 'Ops group',
  webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc',
  secret: 'SEC',
  enabled: true,
  events: ['scheduledTask'],
  createdAt: 1,
  updatedAt: 1,
  ...overrides
})

const valueStub = (tag: string) => ({
  template: `<${tag} :value="value" @input="$emit('update:value', $event.target.value)" />`,
  props: ['value'],
  emits: ['update:value']
})

const mounted: Array<{ unmount: () => void }> = []

const mountConfig = async () => {
  const wrapper = mount(NotificationConfig, {
    global: {
      mocks: { $t: translate },
      stubs: {
        MessageFilled: true,
        'a-form': { template: '<form><slot /></form>' },
        'a-form-item': { template: '<div><slot /></div>' },
        'a-button': { template: '<button><slot /></button>' },
        'a-popconfirm': {
          template: '<span><slot /><button class="popconfirm-ok" @click="$emit(\'confirm\')"></button></span>',
          emits: ['confirm']
        },
        'a-input': valueStub('input'),
        'a-input-password': valueStub('input'),
        'a-select': {
          template:
            '<select :value="value" @change="$emit(\'update:value\', $event.target.value)"><option v-for="o in options" :key="o.value">{{ o.value }}</option></select>',
          props: ['value', 'options'],
          emits: ['update:value']
        },
        'a-checkbox-group': {
          template: '<div class="events-stub" @click="$emit(\'update:value\', [\'aiTaskCompleted\'])">{{ value.join(",") }}</div>',
          props: ['value', 'options'],
          emits: ['update:value']
        },
        'a-switch': {
          template: '<button @click="$emit(\'change\', !checked)" />',
          props: ['checked'],
          emits: ['change']
        }
      }
    }
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('NotificationConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(globalThis as unknown as { createRendererLogger: unknown }).createRendererLogger = vi.fn(() => ({ error: vi.fn() }))
    ;(window as unknown as { api: typeof api }).api = api
    api.listNotificationChannels.mockResolvedValue([
      channel(),
      channel({ id: 'channel-2', type: 'wecom', name: 'Silent', enabled: false, events: [] })
    ])
    api.saveNotificationChannel.mockResolvedValue(channel())
    api.deleteNotificationChannel.mockResolvedValue(undefined)
    api.testNotificationChannel.mockResolvedValue(undefined)
  })

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  })

  it('lists the channels with their type, events and disabled state', async () => {
    const wrapper = await mountConfig()

    const rows = wrapper.findAll('.channel-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].find('.channel-badge').classes()).toContain('is-dingtalk')
    expect(rows[0].find('.channel-sub').text()).toBe('notification.types.dingtalk · notification.event.scheduledTask')
    expect(rows[1].classes()).toContain('disabled')
    expect(rows[1].find('.channel-sub').text()).toContain('notification.noEvents')
    expect(wrapper.find('.empty-state').exists()).toBe(false)
  })

  it('shows the empty state, also when loading fails', async () => {
    api.listNotificationChannels.mockRejectedValue(new Error('db closed'))

    const wrapper = await mountConfig()

    expect(wrapper.find('.empty-state').text()).toBe('notification.empty')
  })

  it('opens the setup guide while there is no channel and links to the docs of each platform', async () => {
    api.listNotificationChannels.mockResolvedValue([])
    const wrapper = await mountConfig()

    expect(wrapper.findAll('.guide-step-title').map((title) => title.text())).toEqual([
      'notification.guide.addRobotTitle',
      'notification.guide.copyUrlTitle',
      'notification.guide.addChannelTitle',
      'notification.guide.testTitle'
    ])
    expect(wrapper.findAll('.guide-platform-path').map((path) => path.text())).toEqual([
      'notification.guide.path.wecom',
      'notification.guide.path.dingtalk',
      'notification.guide.path.feishu'
    ])

    await wrapper.findAll('.guide-docs-link')[2].trigger('click')
    expect(api.openExternalUrl).toHaveBeenCalledWith('https://open.feishu.cn/document/client-docs/bot-v3/add-custom-bot')
  })

  it('keeps the setup guide closed when channels exist, until it is asked for', async () => {
    const wrapper = await mountConfig()
    expect(wrapper.find('.channel-guide').exists()).toBe(false)

    await wrapper.find('.guide-btn').trigger('click')
    expect(wrapper.find('.channel-guide').exists()).toBe(true)

    await wrapper.find('.guide-btn').trigger('click')
    expect(wrapper.find('.channel-guide').exists()).toBe(false)
  })

  it('adds a channel: WeCom has no secret field, the other types do', async () => {
    api.listNotificationChannels.mockResolvedValue([])
    const wrapper = await mountConfig()

    await wrapper.find('.add-channel-btn').trigger('click')
    expect(wrapper.find('.channel-secret-input').exists()).toBe(false)
    expect(wrapper.find('.events-stub').text()).toBe('scheduledTask,aiTaskCompleted,aiApprovalRequired')

    await wrapper.find('.channel-type-select').setValue('feishu')
    await wrapper.find('.channel-name-input').setValue('Ops group')
    await wrapper.find('.channel-url-input').setValue('https://open.feishu.cn/open-apis/bot/v2/hook/abc')
    await wrapper.find('.channel-secret-input').setValue('SEC')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveNotificationChannel).toHaveBeenCalledWith(
      {
        type: 'feishu',
        name: 'Ops group',
        webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/abc',
        secret: 'SEC',
        enabled: true,
        events: ['scheduledTask', 'aiTaskCompleted', 'aiApprovalRequired']
      },
      undefined
    )
    expect(messageMock.success).toHaveBeenCalledWith('common.saved', 2)
    expect(wrapper.find('.channel-form').exists()).toBe(false)
    expect(api.listNotificationChannels).toHaveBeenCalledTimes(2)
  })

  it('edits a channel, keeps the form open when saving fails, and closes it on cancel', async () => {
    api.saveNotificationChannel.mockRejectedValue(new Error("Error invoking remote method 'notification-channels:save': Error: Name is required"))
    const wrapper = await mountConfig()

    await wrapper.find('.row-edit-btn').trigger('click')
    expect((wrapper.find('.channel-name-input').element as HTMLInputElement).value).toBe('Ops group')
    await wrapper.find('.events-stub').trigger('click')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveNotificationChannel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ops group', events: ['aiTaskCompleted'] }), 'channel-1')
    expect(notifyMock.error).toHaveBeenCalledWith(expect.objectContaining({ description: 'Name is required' }))
    expect(wrapper.find('.channel-form').exists()).toBe(true)

    await wrapper.find('.cancel-btn').trigger('click')
    expect(wrapper.find('.channel-form').exists()).toBe(false)
  })

  it('turns a channel on or off from the list', async () => {
    const wrapper = await mountConfig()

    await wrapper.findAll('.channel-switch')[0].trigger('click')
    await flushPromises()
    expect(api.saveNotificationChannel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ops group', enabled: false }), 'channel-1')

    api.saveNotificationChannel.mockRejectedValue(new Error('db closed'))
    await wrapper.findAll('.channel-switch')[1].trigger('click')
    await flushPromises()
    expect(notifyMock.error).toHaveBeenCalledTimes(1)
  })

  it('sends a test message from a row and from the form, and reports a failure', async () => {
    const wrapper = await mountConfig()

    await wrapper.find('.row-test-btn').trigger('click')
    await flushPromises()
    expect(api.testNotificationChannel).toHaveBeenCalledWith(expect.objectContaining({ webhookUrl: channel().webhookUrl, secret: 'SEC' }))
    expect(messageMock.success).toHaveBeenCalledWith('notification.testSent', 3)

    api.testNotificationChannel.mockRejectedValue(new Error('HTTP 404'))
    await wrapper.find('.add-channel-btn').trigger('click')
    await wrapper.find('.test-btn').trigger('click')
    await flushPromises()
    expect(notifyMock.error).toHaveBeenCalledWith(expect.objectContaining({ description: 'HTTP 404' }))
  })

  it('deletes a channel after confirmation and closes its open form', async () => {
    const wrapper = await mountConfig()
    await wrapper.find('.row-edit-btn').trigger('click')

    await wrapper.find('.row-delete-btn').trigger('click')
    expect(api.deleteNotificationChannel).not.toHaveBeenCalled()
    await wrapper.find('.popconfirm-ok').trigger('click')
    await flushPromises()

    expect(api.deleteNotificationChannel).toHaveBeenCalledWith('channel-1')
    expect(wrapper.find('.channel-form').exists()).toBe(false)

    api.deleteNotificationChannel.mockRejectedValue(new Error('db closed'))
    await wrapper.find('.popconfirm-ok').trigger('click')
    await flushPromises()
    expect(notifyMock.error).toHaveBeenCalledTimes(1)
  })
})
