import { createHmac } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers, fetchMock, dbService, getInstanceMock } = vi.hoisted(() => {
  const dbService = {
    listNotificationChannels: vi.fn((): unknown[] => []),
    saveNotificationChannel: vi.fn((input: unknown) => ({ id: 'channel-1', ...(input as object) })),
    deleteNotificationChannel: vi.fn()
  }
  return {
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
    fetchMock: vi.fn(),
    dbService,
    getInstanceMock: vi.fn(async () => dbService)
  }
})

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => handlers.set(channel, handler) },
  net: { fetch: fetchMock }
}))
vi.mock('../../../../storage/database', () => ({ ChatermDatabaseService: { getInstance: getInstanceMock } }))

import {
  buildWebhookRequest,
  formatWebhookText,
  notifyChannels,
  registerNotificationChannels,
  sendToChannel,
  validateNotificationChannelInput
} from '../webhook'
import type { NotificationChannelInput } from '@shared/notification-channel'

const input: NotificationChannelInput = {
  type: 'dingtalk',
  name: ' Ops group ',
  webhookUrl: ' https://oapi.dingtalk.com/robot/send?access_token=abc ',
  secret: ' SECabc ',
  enabled: true,
  events: ['scheduledTask', 'aiTaskCompleted']
}

const respond = (body: unknown, ok = true, status = 200) => fetchMock.mockResolvedValue({ ok, status, json: async () => body })
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body)
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

describe('webhook notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    handlers.clear()
    getInstanceMock.mockResolvedValue(dbService)
    respond({ errcode: 0 })
  })

  describe('validateNotificationChannelInput', () => {
    it('trims the fields and keeps known events only', () => {
      expect(validateNotificationChannelInput({ ...input, events: ['aiTaskCompleted', 'unknown' as never] })).toEqual({
        type: 'dingtalk',
        name: 'Ops group',
        webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc',
        secret: 'SECabc',
        enabled: true,
        events: ['aiTaskCompleted']
      })
    })

    it('drops the secret of a WeCom channel and tolerates missing optional fields', () => {
      expect(validateNotificationChannelInput({ ...input, type: 'wecom' }).secret).toBeUndefined()
      const minimal = validateNotificationChannelInput({ type: 'feishu', name: 'a', webhookUrl: 'https://open.feishu.cn/hook' } as never)
      expect(minimal).toMatchObject({ secret: undefined, enabled: false, events: [] })
    })

    it('rejects an unknown type, a missing name and a webhook that is not https', () => {
      expect(() => validateNotificationChannelInput({ ...input, type: 'slack' as never })).toThrow('Unknown channel type')
      expect(() => validateNotificationChannelInput(undefined as never)).toThrow('Unknown channel type')
      expect(() => validateNotificationChannelInput({ ...input, name: ' ' })).toThrow('Name is required')
      expect(() => validateNotificationChannelInput({ ...input, name: 1 as never })).toThrow('Name is required')
      expect(() => validateNotificationChannelInput({ ...input, webhookUrl: 'http://example.com/hook' })).toThrow('https')
      expect(() => validateNotificationChannelInput({ ...input, webhookUrl: 'not a url' })).toThrow('https')
      expect(() => validateNotificationChannelInput({ ...input, webhookUrl: undefined as never })).toThrow('https')
    })
  })

  it('formats the text with a Chaterm prefix and cuts long text', () => {
    expect(formatWebhookText({ title: 'Done' })).toBe('[Chaterm] Done')
    expect(formatWebhookText({ title: 'Done', message: 'All good' })).toBe('[Chaterm] Done\nAll good')
    const long = formatWebhookText({ title: 'Done', message: 'x'.repeat(2000) })
    expect(long).toHaveLength(600)
    expect(long.endsWith('…')).toBe(true)
  })

  describe('buildWebhookRequest', () => {
    it('builds a WeCom text message', () => {
      expect(buildWebhookRequest({ type: 'wecom', webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=k' }, 'hi')).toEqual({
        url: 'https://qyapi.weixin.qq.com/hook?key=k',
        body: { msgtype: 'text', text: { content: 'hi' } }
      })
    })

    it('signs a DingTalk request in the URL when a secret is set', () => {
      const unsigned = buildWebhookRequest({ type: 'dingtalk', webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc' }, 'hi')
      expect(unsigned.url).toBe('https://oapi.dingtalk.com/robot/send?access_token=abc')

      const signed = new URL(
        buildWebhookRequest(
          { type: 'dingtalk', webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc', secret: 'SEC' },
          'hi',
          1700000000000
        ).url
      )
      expect(signed.searchParams.get('access_token')).toBe('abc')
      expect(signed.searchParams.get('timestamp')).toBe('1700000000000')
      expect(signed.searchParams.get('sign')).toBe(createHmac('sha256', 'SEC').update('1700000000000\nSEC').digest('base64'))
    })

    it('signs a Feishu request in the body when a secret is set', () => {
      const url = 'https://open.feishu.cn/open-apis/bot/v2/hook/abc'
      expect(buildWebhookRequest({ type: 'feishu', webhookUrl: url }, 'hi').body).toEqual({ msg_type: 'text', content: { text: 'hi' } })
      expect(buildWebhookRequest({ type: 'feishu', webhookUrl: url, secret: 'SEC' }, 'hi', 1700000000999)).toEqual({
        url,
        body: {
          msg_type: 'text',
          content: { text: 'hi' },
          timestamp: '1700000000',
          sign: createHmac('sha256', '1700000000\nSEC').update('').digest('base64')
        }
      })
    })
  })

  describe('sendToChannel', () => {
    const channel = { type: 'wecom' as const, webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=k' }

    it('posts the message as JSON', async () => {
      await sendToChannel(channel, { title: 'Done', message: 'All good' })

      expect(fetchMock).toHaveBeenCalledWith(channel.webhookUrl, expect.objectContaining({ method: 'POST' }))
      expect(sentBody()).toEqual({ msgtype: 'text', text: { content: '[Chaterm] Done\nAll good' } })
    })

    it('accepts a response without a JSON body', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => Promise.reject(new Error('no body')) })
      await expect(sendToChannel(channel, { title: 'Done' })).resolves.toBeUndefined()
    })

    it('fails on an HTTP error and when the robot rejects the message', async () => {
      respond({}, false, 404)
      await expect(sendToChannel(channel, { title: 'Done' })).rejects.toThrow('HTTP 404')
      respond({ errcode: 93000, errmsg: 'invalid webhook url' })
      await expect(sendToChannel(channel, { title: 'Done' })).rejects.toThrow('93000: invalid webhook url')
      respond({ code: 19021, msg: 'sign match fail' })
      await expect(sendToChannel(channel, { title: 'Done' })).rejects.toThrow('19021: sign match fail')
      respond({ code: 1 })
      await expect(sendToChannel(channel, { title: 'Done' })).rejects.toThrow('1: rejected by the robot')
    })
  })

  describe('notifyChannels', () => {
    const stored = (overrides: Record<string, unknown>) => ({
      id: 'channel-1',
      type: 'wecom',
      name: 'Ops',
      webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=one',
      enabled: true,
      events: ['scheduledTask'],
      ...overrides
    })

    it('sends to enabled channels subscribed to the event only', async () => {
      dbService.listNotificationChannels.mockReturnValue([
        stored({}),
        stored({ id: 'channel-2', webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=two', enabled: false }),
        stored({ id: 'channel-3', webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=three', events: ['aiTaskCompleted'] })
      ])

      await notifyChannels('scheduledTask', { title: 'Scheduled task succeeded: Disk check' })

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(fetchMock.mock.calls[0][0]).toBe('https://qyapi.weixin.qq.com/hook?key=one')
    })

    it('does not throw when a channel fails or the database is not available', async () => {
      dbService.listNotificationChannels.mockReturnValue([stored({})])
      fetchMock.mockRejectedValue(new Error('offline'))
      await expect(notifyChannels('scheduledTask', { title: 'x' })).resolves.toBeUndefined()

      getInstanceMock.mockRejectedValue(new Error('not logged in'))
      await expect(notifyChannels('scheduledTask', { title: 'x' })).resolves.toBeUndefined()
    })
  })

  describe('IPC', () => {
    beforeEach(() => registerNotificationChannels())

    it('lists, saves and deletes channels', async () => {
      await invoke('notification-channels:list')
      await invoke('notification-channels:save', input, undefined)
      await invoke('notification-channels:save', input, 'channel-1')
      await invoke('notification-channels:delete', 'channel-1')

      expect(dbService.listNotificationChannels).toHaveBeenCalled()
      expect(dbService.saveNotificationChannel).toHaveBeenNthCalledWith(1, expect.objectContaining({ name: 'Ops group' }), undefined)
      expect(dbService.saveNotificationChannel).toHaveBeenNthCalledWith(2, expect.objectContaining({ name: 'Ops group' }), 'channel-1')
      expect(dbService.deleteNotificationChannel).toHaveBeenCalledWith('channel-1')
    })

    it('rejects invalid input and ids', async () => {
      await expect(invoke('notification-channels:save', { ...input, name: '' })).rejects.toThrow('Name is required')
      await expect(invoke('notification-channels:save', input, 42)).rejects.toThrow('Invalid notification channel id')
      await expect(invoke('notification-channels:delete', '')).rejects.toThrow('Invalid notification channel id')
    })

    it('sends a test message with the values of the form', async () => {
      await invoke('notification-channels:test', { ...input, secret: '' })

      expect(fetchMock.mock.calls[0][0]).toBe('https://oapi.dingtalk.com/robot/send?access_token=abc')
      expect(sentBody().text.content).toContain('Test notification')
    })
  })
})
