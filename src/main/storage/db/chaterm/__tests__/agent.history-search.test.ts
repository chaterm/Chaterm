import type Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@logging/index', () => ({
  createLogger: vi.fn(() => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }))
}))

import { createChatDb } from './helpers/chatSchema'
import { upgradeScheduledTasksSupport } from '../../migrations/add-scheduled-tasks-support'

const { getTaskListLogic, searchTaskMessagesLogic } = await import('../agent')

describe('chat history list and search', () => {
  let db: Database.Database

  const addTask = (taskId: string, updatedAt: number) =>
    db.prepare('INSERT INTO agent_task_metadata_v1 (task_id, title, updated_at) VALUES (?, ?, ?)').run(taskId, taskId, updatedAt)

  const addMessage = (taskId: string, ts: number, sayType: string, text: string) =>
    db.prepare("INSERT INTO agent_ui_messages_v1 (task_id, ts, type, say_type, text) VALUES (?, ?, 'say', ?, ?)").run(taskId, ts, sayType, text)

  beforeEach(() => {
    db = createChatDb()
    upgradeScheduledTasksSupport(db)
  })

  it('marks chats started by a scheduled task with the task they belong to', async () => {
    addTask('manual-chat', 100)
    addTask('scheduled-chat', 200)
    db.prepare(
      "INSERT INTO scheduled_tasks (id, name, prompt, hosts, schedule, created_at, updated_at) VALUES ('job-1', 'Disk check', 'p', '[]', '{}', 1, 1)"
    ).run()
    db.prepare(
      "INSERT INTO scheduled_task_runs (id, scheduled_task_id, chat_task_id, status, started_at) VALUES ('run-1', 'job-1', 'scheduled-chat', 'success', 1)"
    ).run()

    const list = await getTaskListLogic(db, 'server')

    expect(list.map((item) => [item.id, item.source, item.scheduledTaskId, item.scheduledTaskName])).toEqual([
      ['scheduled-chat', 'scheduled', 'job-1', 'Disk check'],
      ['manual-chat', 'manual', undefined, undefined]
    ])
  })

  it('finds chats by conversation text and returns a snippet around the earliest match', () => {
    addMessage('chat-a', 1, 'user_feedback', `${'x'.repeat(100)} restart NGINX now ${'y'.repeat(100)}`)
    addMessage('chat-a', 2, 'text', 'nginx restarted')
    addMessage('chat-b', 3, 'text', 'unrelated')
    addMessage('chat-c', 4, 'api_req_started', '{"request":"nginx"}')

    const matches = searchTaskMessagesLogic(db, ' nginx ')

    expect(matches).toHaveLength(1)
    expect(matches[0].taskId).toBe('chat-a')
    expect(matches[0].snippet).toMatch(/^\.\.\.x+ restart NGINX now y+\.\.\.$/)
    expect(matches[0].snippet.length).toBeLessThan(100)
  })

  it('treats LIKE wildcards in the query literally and ignores an empty query', () => {
    addMessage('chat-a', 1, 'text', 'usage is 100% now')
    addMessage('chat-b', 2, 'text', 'usage is 100 percent')

    expect(searchTaskMessagesLogic(db, '100%')).toEqual([{ taskId: 'chat-a', snippet: 'usage is 100% now' }])
    expect(searchTaskMessagesLogic(db, '   ')).toEqual([])
  })
})
