import Database from 'better-sqlite3'

/**
 * Add database support for webhook notification channels (WeCom, DingTalk, Feishu robots).
 */
export function upgradeNotificationChannelsSupport(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notification_channels (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      webhook_url TEXT NOT NULL,
      secret TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      events TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `)
}
