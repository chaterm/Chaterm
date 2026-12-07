//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { createHmac } from 'crypto'
import { app, ipcMain, net } from 'electron'
import {
  NOTIFICATION_CHANNEL_TYPES,
  NOTIFICATION_EVENTS,
  type NotificationChannel,
  type NotificationChannelInput,
  type NotificationChannelType,
  type NotificationEvent
} from '@shared/notification-channel'
import { getUserConfig } from '@core/storage/state'
import { getNotificationTexts, resolveNotificationLocale, type NotificationTexts } from './texts'
import { condenseReport } from './condense'
import { ChatermDatabaseService } from '../../../storage/database'

const logger = createLogger('agent')

const SEND_TIMEOUT_MS = 10_000
// How long the model gets to shorten a message that is too long for a robot.
const CONDENSE_TIMEOUT_MS = 60_000
// Size limit of the message content per robot, in bytes. WeCom rejects markdown_v2 content over 4096 bytes;
// DingTalk and Feishu limit the whole request to about 20 KB, which leaves room for the rest of the body.
const MAX_CONTENT_BYTES: Record<NotificationChannelType, number> = { wecom: 4096, dingtalk: 18_000, feishu: 15_000 }
const CUT_MARK = '\n\n…'
// A Feishu markdown element renders at most this many tables.
const FEISHU_TABLES_PER_ELEMENT = 4

export interface WebhookMessage {
  title: string
  message?: string
}

/** Normalise and validate what the settings page sent. Throws with a readable reason. */
export function validateNotificationChannelInput(input: NotificationChannelInput): NotificationChannelInput {
  if (!NOTIFICATION_CHANNEL_TYPES.includes(input?.type)) throw new Error('Unknown channel type')
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name) throw new Error('Name is required')
  const webhookUrl = typeof input.webhookUrl === 'string' ? input.webhookUrl.trim() : ''
  if (!URL.canParse(webhookUrl) || new URL(webhookUrl).protocol !== 'https:') throw new Error('Webhook URL must be an https address')
  // WeCom robots have no signing secret.
  const secret = input.type !== 'wecom' && typeof input.secret === 'string' && input.secret.trim() ? input.secret.trim() : undefined
  const events = Array.isArray(input.events) ? NOTIFICATION_EVENTS.filter((event) => input.events.includes(event)) : []
  return { type: input.type, name, webhookUrl, secret, enabled: input.enabled === true, events }
}

/** Cut text over `maxBytes` at the end of a line, so no table row is left half written. */
export function cutToBytes(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text) <= maxBytes) return text
  // Cutting by bytes can split the last character, which then decodes to U+FFFD.
  const cut = Buffer.from(text)
    .subarray(0, maxBytes - Buffer.byteLength(CUT_MARK))
    .toString()
    .replace(/\uFFFD+$/, '')
  const lastLineEnd = cut.lastIndexOf('\n')
  return `${lastLineEnd > 0 ? cut.slice(0, lastLineEnd).trimEnd() : cut}${CUT_MARK}`
}

/** `text` as a markdown code block, cut to `maxBytes`, so that a command keeps its line breaks and is shown as written. */
export function toCodeBlock(text: string, maxBytes: number): string {
  const body = cutToBytes(text.trim(), maxBytes)
  // The fence has to be longer than any run of backticks in the text.
  const fence = '`'.repeat(Math.max(3, ...(body.match(/`+/g) ?? []).map((run) => run.length + 1)))
  return `${fence}\n${body}\n${fence}`
}

const isTableLine = (line: string): boolean => line.trimStart().startsWith('|')
const tableCells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim())

/** Rewrite markdown tables as lists, one item per row with "header: value" pairs, for robots that cannot render tables. */
export function tablesToLists(markdown: string): string {
  const lines = markdown.split('\n')
  const output: string[] = []
  for (let index = 0; index < lines.length; index++) {
    const separator = lines[index + 1]
    if (!isTableLine(lines[index]) || separator === undefined || !/^\s*\|[\s:|-]+$/.test(separator)) {
      output.push(lines[index])
      continue
    }
    const headers = tableCells(lines[index])
    for (index += 2; index < lines.length && isTableLine(lines[index]); index++) {
      output.push(
        `- ${tableCells(lines[index])
          .map((cell, column) => (headers[column] ? `${headers[column]}: ${cell}` : cell))
          .join('; ')}`
      )
    }
    index--
  }
  return output.join('\n')
}

/** Split markdown into parts that each hold at most `maxTables` tables. */
export function splitByTables(markdown: string, maxTables: number): string[] {
  const parts: string[][] = [[]]
  let tables = 0
  let inTable = false
  for (const line of markdown.split('\n')) {
    const startsTable = isTableLine(line) && !inTable
    inTable = isTableLine(line)
    if (startsTable && ++tables > maxTables) {
      parts.push([])
      tables = 1
    }
    parts[parts.length - 1].push(line)
  }
  return parts.map((part) => part.join('\n').trim())
}

const hmacBase64 = (key: string, data: string): string => createHmac('sha256', key).update(data).digest('base64')

/**
 * The request each robot expects, signed when the channel has a secret. The message is markdown, as agents write it:
 * WeCom takes it as markdown_v2, Feishu as a card, and DingTalk as markdown with the tables rewritten as lists.
 */
export function buildWebhookRequest(
  channel: Pick<NotificationChannelInput, 'type' | 'webhookUrl' | 'secret'>,
  { title, message }: WebhookMessage,
  now = Date.now()
): { url: string; body: Record<string, unknown> } {
  const heading = `[Chaterm] ${title}`
  const maxBytes = MAX_CONTENT_BYTES[channel.type]
  switch (channel.type) {
    case 'feishu': {
      // The card header shows the heading; a message without details repeats it, as a card needs content.
      const elements = splitByTables(cutToBytes(message || heading, maxBytes), FEISHU_TABLES_PER_ELEMENT)
      const body: Record<string, unknown> = {
        msg_type: 'interactive',
        card: {
          schema: '2.0',
          header: { title: { tag: 'plain_text', content: heading }, template: 'blue' },
          body: { elements: elements.map((content) => ({ tag: 'markdown', content })) }
        }
      }
      if (channel.secret) {
        const timestamp = String(Math.floor(now / 1000))
        body.timestamp = timestamp
        body.sign = hmacBase64(`${timestamp}\n${channel.secret}`, '')
      }
      return { url: channel.webhookUrl, body }
    }
    case 'dingtalk': {
      const url = new URL(channel.webhookUrl)
      if (channel.secret) {
        url.searchParams.set('timestamp', String(now))
        url.searchParams.set('sign', hmacBase64(channel.secret, `${now}\n${channel.secret}`))
      }
      const text = cutToBytes(`**${heading}**${message ? `\n\n${tablesToLists(message)}` : ''}`, maxBytes)
      return { url: url.toString(), body: { msgtype: 'markdown', markdown: { title: heading, text } } }
    }
    default: {
      const content = cutToBytes(`**${heading}**${message ? `\n\n${message}` : ''}`, maxBytes)
      return { url: channel.webhookUrl, body: { msgtype: 'markdown_v2', markdown_v2: { content } } }
    }
  }
}

/** Post one message to a robot. Throws when the request fails or the robot rejects the message. */
export async function sendToChannel(
  channel: Pick<NotificationChannelInput, 'type' | 'webhookUrl' | 'secret'>,
  message: WebhookMessage
): Promise<void> {
  const { url, body } = buildWebhookRequest(channel, message)
  const response = await net.fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  // WeCom and DingTalk answer { errcode, errmsg }; Feishu answers { code, msg }. Zero means accepted.
  const result = (await response.json().catch(() => ({}))) as { errcode?: number; errmsg?: string; code?: number; msg?: string }
  const code = result.errcode ?? result.code ?? 0
  if (code !== 0) throw new Error(`${code}: ${result.errmsg ?? result.msg ?? 'rejected by the robot'}`)
}

/** Bytes the robot of `type` has for the message itself, after the heading that is sent with it. */
const messageBudget = (type: NotificationChannelType, title: string, maxMessageBytes: number): number =>
  Math.min(maxMessageBytes, MAX_CONTENT_BYTES[type] - (type === 'feishu' ? 0 : Buffer.byteLength(`**[Chaterm] ${title}**\n\n`)))

const exceedsBudget = (type: NotificationChannelType, title: string, message: string, maxMessageBytes: number): boolean =>
  Buffer.byteLength(type === 'dingtalk' ? tablesToLists(message) : message) > messageBudget(type, title, maxMessageBytes)

/**
 * Have the model shorten `message` to `maxBytes` and mark it as shortened.
 * Returns undefined when that fails; the message is then sent cut off instead.
 */
async function condenseMessage(message: string, maxBytes: number, modelName?: string): Promise<string | undefined> {
  let timer: NodeJS.Timeout | undefined
  try {
    const note = (await getNotificationMessages()).condensedNote
    // The limit is in bytes and models count characters; a CJK character takes three bytes.
    const maxChars = Math.floor((maxBytes - Buffer.byteLength(`\n\n${note}`)) / 3)
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out')), CONDENSE_TIMEOUT_MS)
    })
    return `${await Promise.race([condenseReport(message, maxChars, modelName), timeout])}\n\n${note}`
  } catch (error) {
    logger.warn('Could not condense a notification', { event: 'notification.condense.failed', message: String(error) })
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Send a message to every enabled channel subscribed to `event`. Never throws.
 * A message too long for a robot is shortened first, so it is not cut off: by the model named `modelName`,
 * or by the default model without one. `maxMessageBytes` has a message shortened that the robots would accept
 * but that is too long to read as a notification. A title given as a function is written in the language of the client.
 */
export async function notifyChannels(
  event: NotificationEvent,
  message: { title: string | ((texts: NotificationTexts) => string); message?: string },
  modelName?: string,
  maxMessageBytes = Infinity
): Promise<void> {
  try {
    const channels = (await ChatermDatabaseService.getInstance()).listNotificationChannels()
    const targets = channels.filter((channel) => channel.enabled && channel.events.includes(event))
    const title = typeof message.title === 'function' ? message.title(await getNotificationMessages()) : message.title
    const text = message.message ?? ''
    const tooLongFor = targets.filter((channel) => exceedsBudget(channel.type, title, text, maxMessageBytes))
    // One shortened version, sized for the tightest of the robots that need it.
    const condensed =
      tooLongFor.length > 0
        ? await condenseMessage(text, Math.min(...tooLongFor.map((channel) => messageBudget(channel.type, title, maxMessageBytes))), modelName)
        : undefined
    await Promise.all(
      targets.map((channel) =>
        sendToChannel(channel, { title, message: condensed && tooLongFor.includes(channel) ? condensed : message.message }).catch(() => {
          // The error text can contain the robot address, so only safe fields are logged.
          logger.warn('Webhook notification failed', { event: 'notification.webhook.failed', id: channel.id, type: channel.type, trigger: event })
        })
      )
    )
  } catch {
    logger.warn('Webhook notifications unavailable', { event: 'notification.webhook.unavailable', trigger: event })
  }
}

/** Notification texts in the language of the Chaterm client; the language of the system when the setting cannot be read. */
export async function getNotificationMessages(): Promise<NotificationTexts> {
  const config = await getUserConfig().catch(() => undefined)
  return getNotificationTexts(resolveNotificationLocale(config?.language, app.getLocale()))
}

const requireId = (id: unknown): string => {
  if (typeof id !== 'string' || !id) throw new Error('Invalid notification channel id')
  return id
}

/** Expose the notification channels to the renderer over IPC. */
export function registerNotificationChannels(): void {
  ipcMain.handle('notification-channels:list', async (): Promise<NotificationChannel[]> =>
    (await ChatermDatabaseService.getInstance()).listNotificationChannels()
  )
  ipcMain.handle('notification-channels:save', async (_event, input: NotificationChannelInput, id?: unknown) =>
    (await ChatermDatabaseService.getInstance()).saveNotificationChannel(
      validateNotificationChannelInput(input),
      id === undefined || id === null ? undefined : requireId(id)
    )
  )
  ipcMain.handle('notification-channels:delete', async (_event, id: unknown) =>
    (await ChatermDatabaseService.getInstance()).deleteNotificationChannel(requireId(id))
  )
  // Sends a test message with the values of the form, so a channel can be tried before it is saved.
  ipcMain.handle('notification-channels:test', async (_event, input: NotificationChannelInput) => {
    const channel = validateNotificationChannelInput(input)
    const messages = await getNotificationMessages()
    await sendToChannel(channel, { title: messages.testTitle, message: messages.testMessage })
  })
}
