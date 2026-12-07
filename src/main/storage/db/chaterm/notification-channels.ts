import Database from 'better-sqlite3'
import { v4 as uuidv4 } from 'uuid'
import type { NotificationChannel, NotificationChannelInput, NotificationChannelType } from '@shared/notification-channel'

interface ChannelRow {
  id: string
  type: NotificationChannelType
  name: string
  webhook_url: string
  secret: string | null
  enabled: number
  events: string
  created_at: number
  updated_at: number
}

const toChannel = (row: ChannelRow): NotificationChannel => ({
  id: row.id,
  type: row.type,
  name: row.name,
  webhookUrl: row.webhook_url,
  secret: row.secret ?? undefined,
  enabled: row.enabled === 1,
  events: JSON.parse(row.events),
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export function listNotificationChannelsLogic(db: Database.Database): NotificationChannel[] {
  return (db.prepare('SELECT * FROM notification_channels ORDER BY created_at').all() as ChannelRow[]).map(toChannel)
}

export function getNotificationChannelLogic(db: Database.Database, id: string): NotificationChannel | null {
  const row = db.prepare('SELECT * FROM notification_channels WHERE id = ?').get(id) as ChannelRow | undefined
  return row ? toChannel(row) : null
}

/** Insert a channel, or replace the definition of an existing one when `id` is given. */
export function saveNotificationChannelLogic(
  db: Database.Database,
  input: NotificationChannelInput,
  id?: string,
  now = Date.now()
): NotificationChannel {
  const values = [input.type, input.name, input.webhookUrl, input.secret || null, input.enabled ? 1 : 0, JSON.stringify(input.events)]
  if (id) {
    const result = db
      .prepare(
        'UPDATE notification_channels SET type = ?, name = ?, webhook_url = ?, secret = ?, enabled = ?, events = ?, updated_at = ? WHERE id = ?'
      )
      .run(...values, now, id)
    if (result.changes === 0) throw new Error('Notification channel not found')
    return getNotificationChannelLogic(db, id)!
  }
  const newId = uuidv4()
  db.prepare(
    'INSERT INTO notification_channels (type, name, webhook_url, secret, enabled, events, id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(...values, newId, now, now)
  return getNotificationChannelLogic(db, newId)!
}

export function deleteNotificationChannelLogic(db: Database.Database, id: string): void {
  db.prepare('DELETE FROM notification_channels WHERE id = ?').run(id)
}
