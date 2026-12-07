import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'

import { upgradeScheduledTasksSupport } from '../../migrations/add-scheduled-tasks-support'
import {
  deleteScheduledTaskLogic,
  failInterruptedScheduledTaskRunsLogic,
  finishScheduledTaskRunLogic,
  getScheduledTaskLogic,
  listScheduledTaskRunsLogic,
  listScheduledTasksLogic,
  saveScheduledTaskLogic,
  startScheduledTaskRunLogic
} from '../scheduled-tasks'
import type { ScheduledTaskInput } from '@shared/scheduled-task'

const input: ScheduledTaskInput = {
  name: 'Disk check',
  prompt: 'Check disk usage',
  hosts: [{ host: '10.0.0.1', uuid: 'asset-1', connection: 'personal' }],
  schedule: { kind: 'daily', time: '08:00' },
  enabled: true,
  allowWrites: false,
  modelName: undefined,
  timeoutMinutes: 15
}

describe('scheduled task storage', () => {
  let db: Database.Database

  beforeEach(() => {
    db = new Database(':memory:')
    upgradeScheduledTasksSupport(db)
  })

  it('migration can be applied twice', () => {
    expect(() => upgradeScheduledTasksSupport(db)).not.toThrow()
  })

  it('migration adds the model and time limit columns to a table created without them', () => {
    const old = new Database(':memory:')
    old.exec(`CREATE TABLE scheduled_tasks (id TEXT PRIMARY KEY, name TEXT NOT NULL, prompt TEXT NOT NULL, hosts TEXT NOT NULL,
      schedule TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, allow_writes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`)
    old.prepare('INSERT INTO scheduled_tasks VALUES (?, ?, ?, ?, ?, 1, 0, 1, 1)').run('t1', 'n', 'p', '[]', '{"kind":"hourly","minute":0}')

    upgradeScheduledTasksSupport(old)

    expect(getScheduledTaskLogic(old, 't1')).toMatchObject({ modelName: undefined, timeoutMinutes: 15 })
  })

  it('migration adds the result column to a runs table created without it', () => {
    const old = new Database(':memory:')
    old.exec(`CREATE TABLE scheduled_task_runs (id TEXT PRIMARY KEY, scheduled_task_id TEXT NOT NULL, chat_task_id TEXT NOT NULL,
      status TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, error TEXT, blocked_commands TEXT NOT NULL DEFAULT '[]')`)
    old.exec("INSERT INTO scheduled_task_runs (id, scheduled_task_id, chat_task_id, status, started_at) VALUES ('r1', 't1', 'c1', 'success', 1)")

    upgradeScheduledTasksSupport(old)

    expect(listScheduledTaskRunsLogic(old, 't1')).toMatchObject([{ id: 'r1', result: null }])
  })

  it('creates, updates, lists and deletes tasks', () => {
    const created = saveScheduledTaskLogic(db, input, undefined, 1000)
    expect(created).toMatchObject({ ...input, createdAt: 1000, updatedAt: 1000 })

    const changes = { name: 'Renamed', allowWrites: true, enabled: false, modelName: 'my-model', timeoutMinutes: 45 }
    const updated = saveScheduledTaskLogic(db, { ...input, ...changes }, created.id, 2000)
    expect(updated).toMatchObject({ id: created.id, ...changes, createdAt: 1000, updatedAt: 2000 })
    expect(listScheduledTasksLogic(db)).toEqual([updated])

    startScheduledTaskRunLogic(db, created.id, 'chat-1')
    deleteScheduledTaskLogic(db, created.id)
    expect(getScheduledTaskLogic(db, created.id)).toBeNull()
    expect(listScheduledTaskRunsLogic(db, created.id)).toEqual([])
  })

  it('refuses to update a task that does not exist', () => {
    expect(() => saveScheduledTaskLogic(db, input, 'missing')).toThrow('Scheduled task not found')
  })

  it('records a run from start to finish, newest first', () => {
    const task = saveScheduledTaskLogic(db, input)
    const first = startScheduledTaskRunLogic(db, task.id, 'chat-1', 1000)
    expect(first).toMatchObject({ status: 'running', startedAt: 1000, finishedAt: null, error: null, result: null, blockedCommands: [] })

    finishScheduledTaskRunLogic(db, first.id, { status: 'failed', error: 'boom', blockedCommands: ['rm x'] }, 1500)
    const second = startScheduledTaskRunLogic(db, task.id, 'chat-2', 2000)
    finishScheduledTaskRunLogic(db, second.id, { status: 'success', result: 'All good', blockedCommands: [] }, 2500)

    expect(listScheduledTaskRunsLogic(db, task.id)).toEqual([
      { ...second, status: 'success', finishedAt: 2500, result: 'All good' },
      { ...first, status: 'failed', finishedAt: 1500, error: 'boom', blockedCommands: ['rm x'] }
    ])
  })

  it('keeps only the most recent 50 runs of a task', () => {
    const task = saveScheduledTaskLogic(db, input)
    for (let i = 0; i < 55; i++) startScheduledTaskRunLogic(db, task.id, `chat-${i}`, i)

    const runs = listScheduledTaskRunsLogic(db, task.id, 100)
    expect(runs).toHaveLength(50)
    expect(runs.at(-1)?.startedAt).toBe(5)
  })

  it('marks runs left running by a previous session as failed', () => {
    const task = saveScheduledTaskLogic(db, input)
    startScheduledTaskRunLogic(db, task.id, 'chat-1', 1000)

    failInterruptedScheduledTaskRunsLogic(db, 3000)

    expect(listScheduledTaskRunsLogic(db, task.id)[0]).toMatchObject({ status: 'failed', finishedAt: 3000 })
  })
})
