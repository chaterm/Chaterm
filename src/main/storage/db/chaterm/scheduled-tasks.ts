import Database from 'better-sqlite3'
import { v4 as uuidv4 } from 'uuid'
import type { ScheduledRunStatus, ScheduledTaskInput, ScheduledTaskRun } from '@shared/scheduled-task'

// A stored task definition, without the fields the scheduler computes (next run, last run).
export interface StoredScheduledTask extends ScheduledTaskInput {
  id: string
  createdAt: number
  updatedAt: number
}

interface TaskRow {
  id: string
  name: string
  prompt: string
  hosts: string
  schedule: string
  enabled: number
  allow_writes: number
  model_name: string | null
  timeout_minutes: number
  created_at: number
  updated_at: number
}

interface RunRow {
  id: string
  scheduled_task_id: string
  chat_task_id: string
  status: ScheduledRunStatus
  started_at: number
  finished_at: number | null
  error: string | null
  blocked_commands: string
  result: string | null
}

// Runs kept per task; older ones are deleted when a new run is recorded.
const MAX_RUNS_PER_TASK = 50

const toTask = (row: TaskRow): StoredScheduledTask => ({
  id: row.id,
  name: row.name,
  prompt: row.prompt,
  hosts: JSON.parse(row.hosts),
  schedule: JSON.parse(row.schedule),
  enabled: row.enabled === 1,
  allowWrites: row.allow_writes === 1,
  modelName: row.model_name ?? undefined,
  timeoutMinutes: row.timeout_minutes,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const toRun = (row: RunRow): ScheduledTaskRun => ({
  id: row.id,
  scheduledTaskId: row.scheduled_task_id,
  chatTaskId: row.chat_task_id,
  status: row.status,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  error: row.error,
  result: row.result,
  blockedCommands: JSON.parse(row.blocked_commands)
})

export function listScheduledTasksLogic(db: Database.Database): StoredScheduledTask[] {
  return (db.prepare('SELECT * FROM scheduled_tasks ORDER BY created_at').all() as TaskRow[]).map(toTask)
}

export function getScheduledTaskLogic(db: Database.Database, id: string): StoredScheduledTask | null {
  const row = db.prepare('SELECT * FROM scheduled_tasks WHERE id = ?').get(id) as TaskRow | undefined
  return row ? toTask(row) : null
}

/** Insert a task, or replace the definition of an existing one when `id` is given. */
export function saveScheduledTaskLogic(db: Database.Database, input: ScheduledTaskInput, id?: string, now = Date.now()): StoredScheduledTask {
  const values = [
    input.name,
    input.prompt,
    JSON.stringify(input.hosts),
    JSON.stringify(input.schedule),
    input.enabled ? 1 : 0,
    input.allowWrites ? 1 : 0,
    input.modelName || null,
    input.timeoutMinutes
  ]
  if (id) {
    const result = db
      .prepare(
        `UPDATE scheduled_tasks SET name = ?, prompt = ?, hosts = ?, schedule = ?, enabled = ?, allow_writes = ?, model_name = ?,
           timeout_minutes = ?, updated_at = ? WHERE id = ?`
      )
      .run(...values, now, id)
    if (result.changes === 0) throw new Error('Scheduled task not found')
    return getScheduledTaskLogic(db, id)!
  }
  const newId = uuidv4()
  db.prepare(
    `INSERT INTO scheduled_tasks (name, prompt, hosts, schedule, enabled, allow_writes, model_name, timeout_minutes, id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...values, newId, now, now)
  return getScheduledTaskLogic(db, newId)!
}

export function deleteScheduledTaskLogic(db: Database.Database, id: string): void {
  db.prepare('DELETE FROM scheduled_task_runs WHERE scheduled_task_id = ?').run(id)
  db.prepare('DELETE FROM scheduled_tasks WHERE id = ?').run(id)
}

export function startScheduledTaskRunLogic(db: Database.Database, scheduledTaskId: string, chatTaskId: string, now = Date.now()): ScheduledTaskRun {
  const id = uuidv4()
  db.prepare("INSERT INTO scheduled_task_runs (id, scheduled_task_id, chat_task_id, status, started_at) VALUES (?, ?, ?, 'running', ?)").run(
    id,
    scheduledTaskId,
    chatTaskId,
    now
  )
  db.prepare(
    `DELETE FROM scheduled_task_runs WHERE scheduled_task_id = ? AND id NOT IN (
       SELECT id FROM scheduled_task_runs WHERE scheduled_task_id = ? ORDER BY started_at DESC LIMIT ?
     )`
  ).run(scheduledTaskId, scheduledTaskId, MAX_RUNS_PER_TASK)
  return toRun(db.prepare('SELECT * FROM scheduled_task_runs WHERE id = ?').get(id) as RunRow)
}

export function finishScheduledTaskRunLogic(
  db: Database.Database,
  runId: string,
  outcome: { status: ScheduledRunStatus; error?: string; result?: string; blockedCommands: string[] },
  now = Date.now()
): void {
  db.prepare('UPDATE scheduled_task_runs SET status = ?, finished_at = ?, error = ?, result = ?, blocked_commands = ? WHERE id = ?').run(
    outcome.status,
    now,
    outcome.error ?? null,
    outcome.result ?? null,
    JSON.stringify(outcome.blockedCommands),
    runId
  )
}

export function listScheduledTaskRunsLogic(db: Database.Database, scheduledTaskId: string, limit = 20): ScheduledTaskRun[] {
  const rows = db
    .prepare('SELECT * FROM scheduled_task_runs WHERE scheduled_task_id = ? ORDER BY started_at DESC LIMIT ?')
    .all(scheduledTaskId, limit)
  return (rows as RunRow[]).map(toRun)
}

/** Runs left in the "running" state by a previous app session can never finish; mark them failed. */
export function failInterruptedScheduledTaskRunsLogic(db: Database.Database, now = Date.now()): void {
  db.prepare("UPDATE scheduled_task_runs SET status = 'failed', finished_at = ?, error = ? WHERE status = 'running'").run(
    now,
    'Interrupted: the app was closed during the run'
  )
}
