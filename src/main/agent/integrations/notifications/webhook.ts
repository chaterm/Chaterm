//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { createHmac } from 'crypto'
import { ipcMain, net } from 'electron'
import {
  NOTIFICATION_CHANNEL_TYPES,
  NOTIFICATION_EVENTS,
  type NotificationChannel,
  type NotificationChannelInput,
  type NotificationEvent
} from '@shared/notification-channel'
import { ChatermDatabaseService } from '../../../storage/database'

const logger = createLogger('agent')

const SEND_TIMEOUT_MS = 10_000
// WeCom rejects text longer than 2048 bytes; this leaves room for multi-byte characters.
const MAX_TEXT_LENGTH = 600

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

export function formatWebhookText({ title, message }: WebhookMessage): string {
  const text = `[Chaterm] ${title}${message ? `\n${message}` : ''}`
  return text.length <= MAX_TEXT_LENGTH ? text : `${text.slice(0, MAX_TEXT_LENGTH - 1)}…`
}

const hmacBase64 = (key: string, data: string): string => createHmac('sha256', key).update(data).digest('base64')

/** The request each robot expects for a plain text message, signed when the channel has a secret. */
export function buildWebhookRequest(
  channel: Pick<NotificationChannelInput, 'type' | 'webhookUrl' | 'secret'>,
  text: string,
  now = Date.now()
): { url: string; body: Record<string, unknown> } {
  switch (channel.type) {
    case 'feishu': {
      const body: Record<string, unknown> = { msg_type: 'text', content: { text } }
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
      return { url: url.toString(), body: { msgtype: 'text', text: { content: text } } }
    }
    default:
      return { url: channel.webhookUrl, body: { msgtype: 'text', text: { content: text } } }
  }
}

/** Post one message to a robot. Throws when the request fails or the robot rejects the message. */
export async function sendToChannel(
  channel: Pick<NotificationChannelInput, 'type' | 'webhookUrl' | 'secret'>,
  message: WebhookMessage
): Promise<void> {
  const { url, body } = buildWebhookRequest(channel, formatWebhookText(message))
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

/** Send a message to every enabled channel subscribed to `event`. Never throws. */
export async function notifyChannels(event: NotificationEvent, message: WebhookMessage): Promise<void> {
  try {
    const channels = (await ChatermDatabaseService.getInstance()).listNotificationChannels()
    await Promise.all(
      channels
        .filter((channel) => channel.enabled && channel.events.includes(event))
        .map((channel) =>
          sendToChannel(channel, message).catch(() => {
            // The error text can contain the robot address, so only safe fields are logged.
            logger.warn('Webhook notification failed', { event: 'notification.webhook.failed', id: channel.id, type: channel.type, trigger: event })
          })
        )
    )
  } catch {
    logger.warn('Webhook notifications unavailable', { event: 'notification.webhook.unavailable', trigger: event })
  }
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
  ipcMain.handle('notification-channels:test', (_event, input: NotificationChannelInput) =>
    sendToChannel(validateNotificationChannelInput(input), { title: 'Test notification', message: 'This channel is ready to receive notifications.' })
  )
}
