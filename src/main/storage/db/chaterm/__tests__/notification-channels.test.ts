import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'

import { upgradeNotificationChannelsSupport } from '../../migrations/add-notification-channels-support'
import {
  deleteNotificationChannelLogic,
  getNotificationChannelLogic,
  listNotificationChannelsLogic,
  saveNotificationChannelLogic
} from '../notification-channels'
import type { NotificationChannelInput } from '@shared/notification-channel'

const input: NotificationChannelInput = {
  type: 'feishu',
  name: 'Ops group',
  webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/abc',
  secret: 'SEC',
  enabled: true,
  events: ['scheduledTask', 'aiTaskCompleted']
}

describe('notification channel storage', () => {
  let db: Database.Database

  beforeEach(() => {
    db = new Database(':memory:')
    upgradeNotificationChannelsSupport(db)
  })

  it('migration can be applied twice', () => {
    expect(() => upgradeNotificationChannelsSupport(db)).not.toThrow()
  })

  it('saves a new channel and lists channels in creation order', () => {
    const first = saveNotificationChannelLogic(db, input, undefined, 100)
    const second = saveNotificationChannelLogic(
      db,
      { ...input, type: 'wecom', name: 'Second', secret: undefined, enabled: false, events: [] },
      undefined,
      200
    )

    expect(first).toMatchObject({ ...input, createdAt: 100, updatedAt: 100 })
    expect(second).toMatchObject({ type: 'wecom', secret: undefined, enabled: false, events: [] })
    expect(listNotificationChannelsLogic(db).map((channel) => channel.id)).toEqual([first.id, second.id])
  })

  it('updates an existing channel and rejects an unknown id', () => {
    const saved = saveNotificationChannelLogic(db, input, undefined, 100)

    const updated = saveNotificationChannelLogic(db, { ...input, name: 'Renamed', enabled: false }, saved.id, 300)

    expect(updated).toMatchObject({ id: saved.id, name: 'Renamed', enabled: false, createdAt: 100, updatedAt: 300 })
    expect(() => saveNotificationChannelLogic(db, input, 'missing')).toThrow('Notification channel not found')
  })

  it('deletes a channel', () => {
    const saved = saveNotificationChannelLogic(db, input)

    deleteNotificationChannelLogic(db, saved.id)

    expect(getNotificationChannelLogic(db, saved.id)).toBeNull()
    expect(listNotificationChannelsLogic(db)).toEqual([])
  })
})
