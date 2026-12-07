import { createHmac } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers, fetchMock, dbService, getInstanceMock, getUserConfigMock, condenseReportMock } = vi.hoisted(() => {
  const dbService = {
    listNotificationChannels: vi.fn((): unknown[] => []),
    saveNotificationChannel: vi.fn((input: unknown) => ({ id: 'channel-1', ...(input as object) })),
    deleteNotificationChannel: vi.fn()
  }
  return {
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
    fetchMock: vi.fn(),
    dbService,
    getInstanceMock: vi.fn(async () => dbService),
    getUserConfigMock: vi.fn(),
    condenseReportMock: vi.fn()
  }
})

vi.mock('electron', () => ({
  app: { getLocale: () => 'fr' },
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => handlers.set(channel, handler) },
  net: { fetch: fetchMock }
}))
vi.mock('@core/storage/state', () => ({ getUserConfig: getUserConfigMock }))
vi.mock('../condense', () => ({ condenseReport: condenseReportMock }))
vi.mock('../../../../storage/database', () => ({ ChatermDatabaseService: { getInstance: getInstanceMock } }))

import {
  buildWebhookRequest,
  cutToBytes,
  getNotificationMessages,
  notifyChannels,
  toCodeBlock,
  registerNotificationChannels,
  sendToChannel,
  splitByTables,
  tablesToLists,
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
    getUserConfigMock.mockResolvedValue({ language: 'en-US' })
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

  describe('cutToBytes', () => {
    it('keeps text that fits and cuts longer text at the end of a line', () => {
      expect(cutToBytes('short', 100)).toBe('short')
      const row = '| 根分区 | 81% |'
      const cut = cutToBytes(Array(400).fill(row).join('\n'), 4096)

      expect(Buffer.byteLength(cut)).toBeLessThanOrEqual(4096)
      expect(Buffer.byteLength(cut)).toBeGreaterThan(4096 - Buffer.byteLength(row) - 8)
      expect(cut.endsWith(`${row}\n\n…`)).toBe(true)
    })

    it('cuts a single long line between characters', () => {
      const cut = cutToBytes('盘'.repeat(3000), 4096)

      expect(Buffer.byteLength(cut)).toBeLessThanOrEqual(4096)
      expect(cut).toMatch(/^盘+\n\n…$/)
    })
  })

  describe('toCodeBlock', () => {
    it('keeps the line breaks of a command and cuts a long one inside the block', () => {
      expect(toCodeBlock('  for h in a b; do\n  ssh $h uptime\ndone\n', 100)).toBe('```\nfor h in a b; do\n  ssh $h uptime\ndone\n```')
      expect(toCodeBlock('echo one\necho two\necho three', 20)).toBe('```\necho one\n\n…\n```')
    })

    it('uses a fence longer than the backticks in the command', () => {
      expect(toCodeBlock('echo "```"', 100)).toBe('````\necho "```"\n````')
    })
  })

  describe('tablesToLists', () => {
    it('turns each table row into a list item of header and value pairs', () => {
      const report = 'Usage:\n\n| Mount | Use | Free |\n|---|:---:|---|\n| / | **81%** | 3.9G |\n| /boot | 13% | 8.7M | extra |\n\nDone'

      expect(tablesToLists(report)).toBe('Usage:\n\n- Mount: /; Use: **81%**; Free: 3.9G\n- Mount: /boot; Use: 13%; Free: 8.7M; extra\n\nDone')
    })

    it('leaves text without a table alone, also lines that only look like one', () => {
      expect(tablesToLists('plain\n- item')).toBe('plain\n- item')
      expect(tablesToLists('| not a table\nnext line')).toBe('| not a table\nnext line')
      expect(tablesToLists('| last line')).toBe('| last line')
    })
  })

  it('splits markdown so that no part holds more tables than allowed', () => {
    const table = (name: string) => `${name}\n\n| A |\n|---|\n| 1 |`

    expect(splitByTables('no tables', 2)).toEqual(['no tables'])
    expect(splitByTables([table('one'), table('two'), table('three')].join('\n\n'), 2)).toEqual([
      `${table('one')}\n\n${table('two')}\n\nthree`,
      '| A |\n|---|\n| 1 |'
    ])
  })

  describe('buildWebhookRequest', () => {
    const report = 'Usage:\n\n| Mount | Use |\n|---|---|\n| / | 81% |'

    it('builds a WeCom markdown_v2 message that keeps the tables and is cut at 4096 bytes', () => {
      const channel = { type: 'wecom' as const, webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=k' }

      expect(buildWebhookRequest(channel, { title: 'Done', message: report })).toEqual({
        url: channel.webhookUrl,
        body: { msgtype: 'markdown_v2', markdown_v2: { content: `**[Chaterm] Done**\n\n${report}` } }
      })
      expect(buildWebhookRequest(channel, { title: 'Done' }).body).toEqual({ msgtype: 'markdown_v2', markdown_v2: { content: '**[Chaterm] Done**' } })
      const long = buildWebhookRequest(channel, { title: 'Done', message: 'line\n'.repeat(2000) }).body as { markdown_v2: { content: string } }
      expect(Buffer.byteLength(long.markdown_v2.content)).toBeLessThanOrEqual(4096)
    })

    it('builds a DingTalk markdown message with the tables as lists', () => {
      const channel = { type: 'dingtalk' as const, webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc' }

      expect(buildWebhookRequest(channel, { title: 'Done', message: report }).body).toEqual({
        msgtype: 'markdown',
        markdown: { title: '[Chaterm] Done', text: '**[Chaterm] Done**\n\nUsage:\n\n- Mount: /; Use: 81%' }
      })
      expect(buildWebhookRequest(channel, { title: 'Done' }).body).toEqual({
        msgtype: 'markdown',
        markdown: { title: '[Chaterm] Done', text: '**[Chaterm] Done**' }
      })
    })

    it('signs a DingTalk request in the URL when a secret is set', () => {
      const unsigned = buildWebhookRequest({ type: 'dingtalk', webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc' }, { title: 'hi' })
      expect(unsigned.url).toBe('https://oapi.dingtalk.com/robot/send?access_token=abc')

      const signed = new URL(
        buildWebhookRequest(
          { type: 'dingtalk', webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=abc', secret: 'SEC' },
          { title: 'hi' },
          1700000000000
        ).url
      )
      expect(signed.searchParams.get('access_token')).toBe('abc')
      expect(signed.searchParams.get('timestamp')).toBe('1700000000000')
      expect(signed.searchParams.get('sign')).toBe(createHmac('sha256', 'SEC').update('1700000000000\nSEC').digest('base64'))
    })

    it('builds a Feishu card with the title in the header, signed in the body when a secret is set', () => {
      const url = 'https://open.feishu.cn/open-apis/bot/v2/hook/abc'
      const card = (content: string[]) => ({
        schema: '2.0',
        header: { title: { tag: 'plain_text', content: '[Chaterm] Done' }, template: 'blue' },
        body: { elements: content.map((text) => ({ tag: 'markdown', content: text })) }
      })

      expect(buildWebhookRequest({ type: 'feishu', webhookUrl: url }, { title: 'Done', message: report }).body).toEqual({
        msg_type: 'interactive',
        card: card([report])
      })
      expect(buildWebhookRequest({ type: 'feishu', webhookUrl: url, secret: 'SEC' }, { title: 'Done' }, 1700000000999)).toEqual({
        url,
        body: {
          msg_type: 'interactive',
          card: card(['[Chaterm] Done']),
          timestamp: '1700000000',
          sign: createHmac('sha256', '1700000000\nSEC').update('').digest('base64')
        }
      })
    })

    it('spreads a Feishu report with more than four tables over several markdown elements', () => {
      const tables = Array.from({ length: 5 }, (_, index) => `| T${index} |\n|---|\n| 1 |`).join('\n\n')
      const { card } = buildWebhookRequest({ type: 'feishu', webhookUrl: 'https://open.feishu.cn/hook' }, { title: 'Done', message: tables })
        .body as { card: { body: { elements: Array<{ content: string }> } } }

      expect(card.body.elements.map((element) => element.content.match(/\| T\d/g))).toEqual([['| T0', '| T1', '| T2', '| T3'], ['| T4']])
    })
  })

  describe('sendToChannel', () => {
    const channel = { type: 'wecom' as const, webhookUrl: 'https://qyapi.weixin.qq.com/hook?key=k' }

    it('posts the message as JSON', async () => {
      await sendToChannel(channel, { title: 'Done', message: 'All good' })

      expect(fetchMock).toHaveBeenCalledWith(channel.webhookUrl, expect.objectContaining({ method: 'POST' }))
      expect(sentBody()).toEqual({ msgtype: 'markdown_v2', markdown_v2: { content: '**[Chaterm] Done**\n\nAll good' } })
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
      expect(condenseReportMock).not.toHaveBeenCalled()
    })

    const sentTo = (key: string) => JSON.parse(fetchMock.mock.calls.find(([url]) => String(url).includes(key))![1].body)
    // 9000 bytes: too long for WeCom (4096), fine for DingTalk (18000) and Feishu (15000).
    const longReport = Array(600).fill('| 根分区 | 81% |').join('\n')
    const note = '(Shortened by AI to fit the message limit. The full result is in Chaterm.)'

    it('has the model shorten a message for the robots it is too long for, and sends the others the full message', async () => {
      dbService.listNotificationChannels.mockReturnValue([
        stored({}),
        stored({ id: 'channel-2', type: 'feishu', webhookUrl: 'https://open.feishu.cn/hook/two' })
      ])
      condenseReportMock.mockResolvedValue('Root is 81% full')

      await notifyChannels('scheduledTask', { title: 'Done', message: longReport }, 'opus-5-5')

      expect(condenseReportMock).toHaveBeenCalledTimes(1)
      // 4096 bytes, less the heading and the note, at three bytes per character.
      expect(condenseReportMock).toHaveBeenCalledWith(longReport, 1333, 'opus-5-5')
      expect(sentTo('key=one').markdown_v2.content).toBe(`**[Chaterm] Done**\n\nRoot is 81% full\n\n${note}`)
      expect(sentTo('hook/two').card.body.elements[0].content).toBe(longReport)
    })

    it('has the model shorten a message over the limit of the caller, although the robot would accept it', async () => {
      dbService.listNotificationChannels.mockReturnValue([stored({})])
      condenseReportMock.mockResolvedValue('Root is 81% full')
      // 1700 bytes.
      const report = Array(80).fill('| 根分区 | 81% |').join('\n')

      await notifyChannels('scheduledTask', { title: 'Done', message: report }, undefined, 2000)
      expect(condenseReportMock).not.toHaveBeenCalled()
      expect(sentTo('key=one').markdown_v2.content).toBe(`**[Chaterm] Done**\n\n${report}`)

      fetchMock.mockClear()
      await notifyChannels('scheduledTask', { title: 'Done', message: report }, undefined, 1500)
      // 1500 bytes, less the note, at three bytes per character.
      expect(condenseReportMock).toHaveBeenCalledWith(report, 474, undefined)
      expect(sentTo('key=one').markdown_v2.content).toBe(`**[Chaterm] Done**\n\nRoot is 81% full\n\n${note}`)
    })

    it('counts a DingTalk message with its tables rewritten as lists', async () => {
      dbService.listNotificationChannels.mockReturnValue([
        stored({ type: 'dingtalk', webhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=one' })
      ])
      condenseReportMock.mockResolvedValue('Short')
      // 14000 bytes as a table, over 18000 once every row repeats the headers.
      const table = `| 挂载点 | 空间使用率 |\n|---|---|\n${Array(700).fill('| 根分区 | 81% |').join('\n')}`

      await notifyChannels('scheduledTask', { title: 'Done', message: table })

      expect(sentTo('access_token=one').markdown.text).toBe(`**[Chaterm] Done**\n\nShort\n\n${note}`)
    })

    it('sends the message cut off when the model fails or takes too long', async () => {
      dbService.listNotificationChannels.mockReturnValue([stored({})])
      condenseReportMock.mockRejectedValue(new Error('no model'))

      await notifyChannels('scheduledTask', { title: 'Done', message: longReport })
      expect(sentTo('key=one').markdown_v2.content.endsWith('| 根分区 | 81% |\n\n…')).toBe(true)

      vi.useFakeTimers()
      try {
        fetchMock.mockClear()
        condenseReportMock.mockReturnValue(new Promise(() => undefined))
        const sending = notifyChannels('scheduledTask', { title: 'Done', message: longReport })
        await vi.advanceTimersByTimeAsync(60_000)
        await sending
      } finally {
        vi.useRealTimers()
      }
      expect(sentTo('key=one').markdown_v2.content.endsWith('\n\n…')).toBe(true)
    })

    it('writes a title given as a function in the language of the client', async () => {
      dbService.listNotificationChannels.mockReturnValue([stored({})])
      getUserConfigMock.mockResolvedValue({ language: 'ko-KR' })

      await notifyChannels('aiTaskCompleted', { title: (texts) => texts.taskCompleted, message: 'ok' })
      expect(fetchMock).not.toHaveBeenCalled()

      await notifyChannels('scheduledTask', { title: (texts) => texts.taskCompleted, message: 'ok' })
      expect(sentTo('key=one').markdown_v2.content).toBe('**[Chaterm] 작업 완료**\n\nok')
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
      expect(sentBody().markdown).toEqual({
        title: '[Chaterm] Test notification',
        text: '**[Chaterm] Test notification**\n\nThis channel is ready to receive notifications.'
      })
    })

    it('sends the test message in the language of the client', async () => {
      getUserConfigMock.mockResolvedValue({ language: 'zh-CN' })
      await invoke('notification-channels:test', input)

      expect(sentBody().markdown.title).toBe('[Chaterm] 测试通知')
    })
  })

  describe('getNotificationMessages', () => {
    it('follows the language of the client, and the language of the system when the setting says so or cannot be read', async () => {
      getUserConfigMock.mockResolvedValue({ language: 'ja-JP' })
      expect((await getNotificationMessages()).testTitle).toBe('テスト通知')

      getUserConfigMock.mockResolvedValue({ language: 'system' })
      expect((await getNotificationMessages()).testTitle).toBe('Notification de test')
      getUserConfigMock.mockRejectedValue(new Error('Main window not initialized'))
      expect((await getNotificationMessages()).testTitle).toBe('Notification de test')
    })
  })
})
