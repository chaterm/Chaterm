import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ScheduledTaskRunner, buildUnattendedPrompt, validateScheduledTaskInput, type ScheduledTaskRunnerDeps } from '../index'
import type { StoredScheduledTask } from '../../../../storage/db/chaterm/scheduled-tasks'
import type { ScheduledTaskInput, ScheduledTaskRun } from '@shared/scheduled-task'
import type { UnattendedRunHandler } from '@core/task'

const input: ScheduledTaskInput = {
  name: ' Disk check ',
  prompt: ' Check disk usage ',
  hosts: [{ host: '10.0.0.1', uuid: 'asset-1', connection: 'personal' }],
  schedule: { kind: 'daily', time: '08:00' },
  enabled: true,
  allowWrites: false,
  timeoutMinutes: 15
}

const stored = (overrides: Partial<StoredScheduledTask> = {}): StoredScheduledTask => ({
  ...input,
  id: 'task-1',
  createdAt: 1,
  updatedAt: 1,
  ...overrides
})

// 08:00 local time on an arbitrary day.
const dueTime = new Date(2026, 11, 7, 8, 0, 5)

function createRunner(tasks: StoredScheduledTask[]) {
  const runs: ScheduledTaskRun[] = []
  const handlers: UnattendedRunHandler[] = []
  const deps = {
    store: {
      list: vi.fn(async () => tasks),
      get: vi.fn(async (id: string) => tasks.find((task) => task.id === id) ?? null),
      save: vi.fn(async (_input: ScheduledTaskInput) => tasks[0]),
      delete: vi.fn(async () => undefined),
      startRun: vi.fn(async (scheduledTaskId: string, chatTaskId: string) => {
        const run: ScheduledTaskRun = {
          id: `run-${runs.length + 1}`,
          scheduledTaskId,
          chatTaskId,
          status: 'running',
          startedAt: 1,
          finishedAt: null,
          error: null,
          result: null,
          blockedCommands: []
        }
        runs.push(run)
        return run
      }),
      finishRun: vi.fn(async () => undefined),
      listRuns: vi.fn(async () => runs.slice(-1)),
      failInterruptedRuns: vi.fn(async () => undefined)
    },
    startChatTask: vi.fn(async (params: { handler: UnattendedRunHandler }) => {
      handlers.push(params.handler)
    }),
    stopChatTask: vi.fn(async () => undefined),
    onRunFinished: vi.fn()
  }
  return { runner: new ScheduledTaskRunner(deps as unknown as ScheduledTaskRunnerDeps), deps, handlers }
}

describe('validateScheduledTaskInput', () => {
  it('trims text and keeps only known host fields', () => {
    const result = validateScheduledTaskInput({
      ...input,
      hosts: [{ host: '10.0.0.1', uuid: 'asset-1', connection: 'personal', assetType: 'person', extra: 'x' } as never]
    })
    expect(result).toEqual({
      ...input,
      name: 'Disk check',
      prompt: 'Check disk usage',
      hosts: [{ host: '10.0.0.1', uuid: 'asset-1', connection: 'personal', assetType: 'person' }]
    })
  })

  it('defaults the time limit to 15 minutes and drops a blank model name', () => {
    const result = validateScheduledTaskInput({ ...input, timeoutMinutes: undefined, modelName: '  ' } as never)
    expect(result).toMatchObject({ timeoutMinutes: 15, modelName: undefined })
    expect(validateScheduledTaskInput({ ...input, timeoutMinutes: 90, modelName: ' gpt-x ' })).toMatchObject({
      timeoutMinutes: 90,
      modelName: 'gpt-x'
    })
  })

  it('defaults enabled and allowWrites to false unless they are exactly true', () => {
    const result = validateScheduledTaskInput({ ...input, enabled: 'yes', allowWrites: 1 } as never)
    expect(result).toMatchObject({ enabled: false, allowWrites: false })
  })

  it.each([
    [{ ...input, name: '  ' }, 'Name is required'],
    [{ ...input, prompt: '' }, 'Prompt is required'],
    [{ ...input, hosts: [] }, 'Select at least one host'],
    [{ ...input, hosts: [{ host: 1 }] }, 'Invalid host'],
    [{ ...input, schedule: { kind: 'cron', expression: 'bad' } }, 'five fields'],
    [{ ...input, schedule: { kind: 'once', at: 'tonight' } }, 'Invalid run time'],
    [{ ...input, timeoutMinutes: 0 }, 'Time limit'],
    [{ ...input, timeoutMinutes: 1.5 }, 'Time limit'],
    [{ ...input, timeoutMinutes: 1441 }, 'Time limit']
  ])('rejects invalid input %#', (bad, message) => {
    expect(() => validateScheduledTaskInput(bad as never)).toThrow(message)
  })

  it('accepts a one-time task only while its run time is still ahead, unless it is disabled', () => {
    const once = { ...input, schedule: { kind: 'once', at: '2026-12-07 08:00' } } as const
    const before = new Date(2026, 11, 7, 7, 59, 30)

    expect(validateScheduledTaskInput(once, before)).toMatchObject({ schedule: once.schedule, enabled: true })
    expect(() => validateScheduledTaskInput(once, dueTime)).toThrow('Run time must be in the future')
    expect(validateScheduledTaskInput({ ...once, enabled: false }, dueTime)).toMatchObject({ enabled: false })
  })
})

describe('buildUnattendedPrompt', () => {
  it('mentions the read-only rule only for read-only tasks', () => {
    const readOnly = buildUnattendedPrompt({ prompt: 'Check services', allowWrites: false })
    const writable = buildUnattendedPrompt({ prompt: 'Check services', allowWrites: true })
    for (const rule of [
      'Only read-only commands are allowed',
      'Use separate tool calls for independent checks',
      'Avoid shell loops',
      'Write section headings and format results in your report',
      'Use native time, field and row limits',
      'same host, scope and time window',
      'Never repeat a refused command',
      'Do not bypass restrictions',
      'mark that check unverified',
      'systemctl is-active',
      'systemctl is-enabled',
      'list-unit-files',
      'docker stats --no-stream',
      'kubectl get'
    ]) {
      expect(readOnly).toContain(rule)
      expect(writable).not.toContain(rule)
    }
  })
})

describe('ScheduledTaskRunner', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts enabled tasks that are due, once per minute, in read-only mode by default', async () => {
    const { runner, deps, handlers } = createRunner([
      stored(),
      stored({ id: 'task-2', enabled: false }),
      stored({ id: 'task-3', schedule: { kind: 'daily', time: '09:00' } })
    ])

    await runner.tick(dueTime)
    await runner.tick(new Date(dueTime.getTime() + 20_000))

    expect(deps.store.startRun).toHaveBeenCalledTimes(1)
    expect(deps.store.startRun).toHaveBeenCalledWith('task-1', expect.any(String))
    expect(handlers[0].allowWrites).toBe(false)
    expect(deps.startChatTask).toHaveBeenCalledWith(
      expect.objectContaining({ hosts: input.hosts, prompt: expect.stringContaining('Check disk usage') })
    )
  })

  it('records blocked commands and the outcome, then releases the chat task', async () => {
    const { runner, deps, handlers } = createRunner([stored()])
    await runner.tick(dueTime)

    handlers[0].onBlockedCommand('rm -rf /tmp/x')
    handlers[0].onFinished({ status: 'success', result: 'Disk usage is fine' })
    handlers[0].onFinished({ status: 'failed', error: 'late duplicate' })
    await vi.advanceTimersByTimeAsync(0)

    expect(deps.store.finishRun).toHaveBeenCalledTimes(1)
    expect(deps.store.finishRun).toHaveBeenCalledWith('run-1', {
      status: 'success',
      error: undefined,
      result: 'Disk usage is fine',
      blockedCommands: ['rm -rf /tmp/x']
    })
    expect(deps.stopChatTask).toHaveBeenCalledTimes(1)
    expect(deps.onRunFinished).toHaveBeenCalledTimes(1)
    expect(deps.onRunFinished).toHaveBeenCalledWith(expect.objectContaining({ id: 'task-1' }), 'success', 'Disk usage is fine')
  })

  it('reports a failed run', async () => {
    const { runner, deps, handlers } = createRunner([stored()])
    await runner.tick(dueTime)

    handlers[0].onFinished({ status: 'failed', error: 'ssh_con_failed: refused' })
    await vi.advanceTimersByTimeAsync(0)

    expect(deps.onRunFinished).toHaveBeenCalledWith(expect.objectContaining({ id: 'task-1' }), 'failed', 'ssh_con_failed: refused')
  })

  it('runs a one-time task at its time and switches it off first, so it cannot fire again', async () => {
    const once = stored({ schedule: { kind: 'once', at: '2026-12-07 08:00' } })
    const { runner, deps } = createRunner([once, stored({ id: 'task-2', schedule: { kind: 'once', at: '2026-12-07 08:01' } })])

    await runner.tick(dueTime)

    expect(deps.store.save).toHaveBeenCalledTimes(1)
    expect(deps.store.save).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, schedule: once.schedule }), 'task-1')
    expect(deps.store.save.mock.invocationCallOrder[0]).toBeLessThan(deps.store.startRun.mock.invocationCallOrder[0])
    expect(deps.store.startRun).toHaveBeenCalledTimes(1)
    expect(deps.startChatTask).toHaveBeenCalledTimes(1)
  })

  it('does not run a one-time task whose time passed while the app was not running; it reports the miss', async () => {
    const { runner, deps } = createRunner([stored({ schedule: { kind: 'once', at: '2026-12-07 02:00' } })])

    await runner.tick(dueTime)

    expect(deps.startChatTask).not.toHaveBeenCalled()
    expect(deps.store.save).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }), 'task-1')
    expect(deps.store.finishRun).toHaveBeenCalledWith('run-1', { status: 'failed', error: expect.stringContaining('Missed'), blockedCommands: [] })
    expect(deps.onRunFinished).toHaveBeenCalledWith(expect.objectContaining({ id: 'task-1' }), 'failed', expect.stringContaining('Missed'))
  })

  it('skips a due run while the previous run of the same task is still going', async () => {
    const { runner, deps } = createRunner([stored({ schedule: { kind: 'cron', expression: '* * * * *' } })])

    await runner.tick(dueTime)
    await runner.tick(new Date(dueTime.getTime() + 60_000))

    expect(deps.store.startRun).toHaveBeenCalledTimes(1)
    await expect(runner.runNow('task-1')).rejects.toThrow('already running')
  })

  it('stops a run that exceeds the time limit set on the task', async () => {
    const { runner, deps } = createRunner([stored({ timeoutMinutes: 2 })])
    await runner.tick(dueTime)

    await vi.advanceTimersByTimeAsync(2 * 60_000 - 1)
    expect(deps.store.finishRun).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(deps.store.finishRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ status: 'timeout' }))
    expect(deps.stopChatTask).toHaveBeenCalledTimes(1)
    expect(deps.onRunFinished).toHaveBeenCalledWith(expect.anything(), 'timeout', expect.any(String))
  })

  it('records a failure when the chat task cannot be started', async () => {
    const { runner, deps } = createRunner([stored()])
    deps.startChatTask.mockRejectedValueOnce(new Error('controller not ready'))

    await runner.runNow('task-1')

    expect(deps.store.finishRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ status: 'failed', error: 'controller not ready' }))
  })

  it('runNow rejects an unknown task', async () => {
    const { runner } = createRunner([])
    await expect(runner.runNow('missing')).rejects.toThrow('not found')
  })

  it('lists tasks with their next run time and last run; disabled tasks have no next run', async () => {
    const { runner } = createRunner([stored(), stored({ id: 'task-2', enabled: false })])
    await runner.runNow('task-1')

    const [first, second] = await runner.list(dueTime)

    expect(first.nextRunAt).toBe(new Date(2026, 11, 8, 8, 0, 0, 0).getTime())
    expect(first.lastRun).toMatchObject({ id: 'run-1' })
    expect(second.nextRunAt).toBeNull()
  })

  it('lists a one-time task with its run time as the next run until that time has come', async () => {
    const { runner } = createRunner([stored({ schedule: { kind: 'once', at: '2026-12-07 09:30' } })])

    expect((await runner.list(dueTime))[0].nextRunAt).toBe(new Date(2026, 11, 7, 9, 30).getTime())
    expect((await runner.list(new Date(2026, 11, 7, 9, 30, 10)))[0].nextRunAt).toBeNull()
  })

  it('validates before saving', async () => {
    const { runner, deps } = createRunner([stored()])

    await expect(runner.save(input, 'task-1')).resolves.toBe('task-1')
    expect(deps.store.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Disk check' }), 'task-1')
    await expect(runner.save({ ...input, name: '' })).rejects.toThrow('Name is required')
  })

  it('stops the current run when its task is deleted', async () => {
    const { runner, deps } = createRunner([stored()])
    await runner.runNow('task-1')

    await runner.delete('task-1')

    expect(deps.store.finishRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ status: 'failed' }))
    expect(deps.store.delete).toHaveBeenCalledWith('task-1')
  })

  it('ticks on a timer after start, and stop ends the timer', async () => {
    const { runner, deps } = createRunner([stored({ schedule: { kind: 'cron', expression: '* * * * *' } })])

    runner.start()
    runner.start()

    await vi.advanceTimersByTimeAsync(61_000)
    expect(deps.store.startRun).toHaveBeenCalledTimes(1)

    runner.stop()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(deps.store.startRun).toHaveBeenCalledTimes(1)
    expect(await runner.listRuns('task-1')).toHaveLength(1)
  })

  it('marks interrupted runs once, retrying while the database is not reachable yet', async () => {
    const { runner, deps } = createRunner([stored()])
    deps.store.failInterruptedRuns.mockRejectedValueOnce(new Error('User ID is required'))

    // Before login: the tick is skipped and nothing starts.
    await runner.tick(dueTime)
    expect(deps.store.startRun).not.toHaveBeenCalled()

    await runner.list(dueTime)
    await runner.list(dueTime)
    await runner.runNow('task-1')

    expect(deps.store.failInterruptedRuns).toHaveBeenCalledTimes(2)
    expect(deps.store.failInterruptedRuns.mock.invocationCallOrder[1]).toBeLessThan(deps.store.startRun.mock.invocationCallOrder[0])
  })

  it('survives a store failure during a tick', async () => {
    const { runner, deps } = createRunner([stored()])
    deps.store.list.mockRejectedValueOnce(new Error('db closed'))

    await expect(runner.tick(dueTime)).resolves.toBeUndefined()
  })
})
