import Database from 'better-sqlite3'
const logger = createLogger('db')

/**
 * Add database support for scheduled agent tasks.
 * scheduled_tasks holds the task definitions; scheduled_task_runs holds one row per execution.
 */
export function upgradeScheduledTasksSupport(db: Database.Database): void {
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS scheduled_tasks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        prompt TEXT NOT NULL,
        hosts TEXT NOT NULL,
        schedule TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        allow_writes INTEGER NOT NULL DEFAULT 0,
        model_name TEXT,
        timeout_minutes INTEGER NOT NULL DEFAULT 15,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS scheduled_task_runs (
        id TEXT PRIMARY KEY,
        scheduled_task_id TEXT NOT NULL,
        chat_task_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        finished_at INTEGER,
        error TEXT,
        blocked_commands TEXT NOT NULL DEFAULT '[]',
        result TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_scheduled_task_runs_task ON scheduled_task_runs(scheduled_task_id, started_at);
    `)
    // Tables created before these columns existed.
    const columns = (db.prepare('PRAGMA table_info(scheduled_tasks)').all() as Array<{ name: string }>).map((column) => column.name)
    if (!columns.includes('model_name')) db.exec('ALTER TABLE scheduled_tasks ADD COLUMN model_name TEXT')
    if (!columns.includes('timeout_minutes')) db.exec('ALTER TABLE scheduled_tasks ADD COLUMN timeout_minutes INTEGER NOT NULL DEFAULT 15')
    const runColumns = (db.prepare('PRAGMA table_info(scheduled_task_runs)').all() as Array<{ name: string }>).map((column) => column.name)
    if (!runColumns.includes('result')) db.exec('ALTER TABLE scheduled_task_runs ADD COLUMN result TEXT')
  } catch (error) {
    logger.error('Failed to upgrade scheduled tasks support', { error: error })
    throw error
  }
}
