//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { v4 as uuidv4 } from 'uuid'
import type { Host } from '@shared/WebviewMessage'
import {
  DEFAULT_RUN_TIMEOUT_MINUTES,
  MAX_RUN_TIMEOUT_MINUTES,
  type ScheduledRunStatus,
  type ScheduledTask,
  type ScheduledTaskInput,
  type ScheduledTaskRun
} from '@shared/scheduled-task'
import type { UnattendedRunHandler } from '@core/task'
import type { StoredScheduledTask } from '../../../storage/db/chaterm/scheduled-tasks'
import { isDue, nextRun, validateSchedule } from './schedule'

const logger = createLogger('agent')

const TICK_INTERVAL_MS = 20 * 1000

export interface ScheduledTaskStore {
  list(): Promise<StoredScheduledTask[]>
  get(id: string): Promise<StoredScheduledTask | null>
  save(input: ScheduledTaskInput, id?: string): Promise<StoredScheduledTask>
  delete(id: string): Promise<void>
  startRun(scheduledTaskId: string, chatTaskId: string): Promise<ScheduledTaskRun>
  finishRun(runId: string, outcome: { status: ScheduledRunStatus; error?: string; result?: string; blockedCommands: string[] }): Promise<void>
  listRuns(scheduledTaskId: string, limit?: number): Promise<ScheduledTaskRun[]>
  failInterruptedRuns(): Promise<void>
}

export interface ScheduledTaskRunnerDeps {
  store: ScheduledTaskStore
  startChatTask(params: { chatTaskId: string; prompt: string; hosts: Host[]; modelName?: string; handler: UnattendedRunHandler }): Promise<void>
  stopChatTask(chatTaskId: string): Promise<void>
  // `detail` is the error of a failed run, or the agent's report of a successful one.
  onRunFinished(task: StoredScheduledTask, status: ScheduledRunStatus, detail?: string): void
}

/** Text sent to the agent: the user's prompt plus the rules of an unattended run. */
export function buildUnattendedPrompt(task: Pick<StoredScheduledTask, 'prompt' | 'allowWrites'>): string {
  const rules = ['This is a scheduled task running unattended: nobody can answer questions or approve commands.']
  if (task.allowWrites !== true) {
    rules.push(
      'Only read-only commands are allowed; anything that changes the system will be refused.',
      'Use separate tool calls for independent checks. Avoid shell loops, variables, command substitution and scripts.',
      'Use native time, field and row limits to fetch only the evidence needed. Analyze the data yourself.',
      'Write section headings and format results in your report.',
      'After a refusal, try a simpler permitted query only if it covers the same host, scope and time window. Never repeat a refused command.',
      'Do not bypass restrictions with wrappers, interpreters or elevated privileges. If no equivalent query is available, mark that check unverified.',
      'Prefer native batch queries such as systemctl is-active nginx sshd or systemctl is-enabled nginx sshd. Use the actual unit names.',
      'For service lists use systemctl list-units for runtime state and systemctl list-unit-files for enablement, with --no-pager.',
      'For container checks prefer docker ps, docker stats --no-stream, or kubectl get and top. Use the configured target and limit logs with --tail.'
    )
  }
  rules.push(
    'Report each check per host with its scope and evidence. Mark blocked, failed, or truncated checks as unverified unless an equivalent query succeeded.',
    'Do not infer current health from missing log entries. Distinguish all units from a single unit type.',
    'When you are done, finish with a concise report of what you found.'
  )
  return `${task.prompt}\n\n(${rules.join(' ')})`
}

/** Normalise and validate what the settings page sent. Throws with a readable reason. */
export function validateScheduledTaskInput(input: ScheduledTaskInput, now = new Date()): ScheduledTaskInput {
  const name = typeof input?.name === 'string' ? input.name.trim() : ''
  const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : ''
  if (!name) throw new Error('Name is required')
  if (!prompt) throw new Error('Prompt is required')
  if (!Array.isArray(input.hosts) || input.hosts.length === 0) throw new Error('Select at least one host')
  const hosts = input.hosts.map((host) => {
    if (typeof host?.host !== 'string' || typeof host?.uuid !== 'string') throw new Error('Invalid host')
    return {
      host: host.host,
      uuid: host.uuid,
      connection: typeof host.connection === 'string' ? host.connection : '',
      ...(typeof host.organizationUuid === 'string' ? { organizationUuid: host.organizationUuid } : {}),
      ...(typeof host.assetType === 'string' ? { assetType: host.assetType } : {})
    }
  })
  validateSchedule(input.schedule)
  const enabled = input.enabled === true
  if (enabled && input.schedule.kind === 'once' && !nextRun(input.schedule, now)) throw new Error('Run time must be in the future')
  const timeoutMinutes = input.timeoutMinutes ?? DEFAULT_RUN_TIMEOUT_MINUTES
  if (!Number.isInteger(timeoutMinutes) || timeoutMinutes < 1 || timeoutMinutes > MAX_RUN_TIMEOUT_MINUTES) {
    throw new Error(`Time limit must be a whole number of minutes between 1 and ${MAX_RUN_TIMEOUT_MINUTES}`)
  }
  const modelName = typeof input.modelName === 'string' && input.modelName.trim() ? input.modelName.trim() : undefined
  return {
    name,
    prompt,
    hosts,
    schedule: input.schedule,
    enabled,
    allowWrites: input.allowWrites === true,
    modelName,
    timeoutMinutes
  }
}

export class ScheduledTaskRunner {
  private timer: NodeJS.Timeout | undefined
  private lastTickMinute = 0
  private interruptedRunsHandled = false
  // Scheduled task id -> stop function of its current run.
  private readonly running = new Map<string, (status: ScheduledRunStatus, error?: string) => Promise<void>>()

  constructor(private readonly deps: ScheduledTaskRunnerDeps) {}

  /** Begin checking the schedules. Runs missed while the app was closed are not made up. */
  start(now = new Date()): void {
    if (this.timer) return
    this.lastTickMinute = Math.floor(now.getTime() / 60_000)
    this.timer = setInterval(() => void this.tick(), TICK_INTERVAL_MS)
  }

  /**
   * Runs left "running" by a previous app session can never finish; mark them failed.
   * The database is only reachable after login, so this is retried until it succeeds once,
   * and always before this session starts a run of its own.
   */
  private async failInterruptedRunsOnce(): Promise<void> {
    if (this.interruptedRunsHandled) return
    await this.deps.store.failInterruptedRuns()
    this.interruptedRunsHandled = true
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
  }

  /** Start every enabled task that is due in the current minute. Fires at most once per minute. */
  async tick(now = new Date()): Promise<void> {
    const minute = Math.floor(now.getTime() / 60_000)
    if (minute === this.lastTickMinute) return
    this.lastTickMinute = minute
    try {
      await this.failInterruptedRunsOnce()
      const tasks = await this.deps.store.list()
      await Promise.all(tasks.filter((task) => task.enabled).map((task) => this.runIfDue(task, now)))
    } catch (error) {
      logger.error('Scheduled task tick failed', { event: 'scheduler.tick.failed', message: String(error) })
    }
  }

  private async runIfDue(task: StoredScheduledTask, now: Date): Promise<void> {
    if (task.schedule.kind !== 'once') {
      if (isDue(task.schedule, now)) await this.run(task)
      return
    }
    if (nextRun(task.schedule, now)) return
    // A one-time task is switched off before it runs, so it can never fire twice.
    await this.deps.store.save({ ...task, enabled: false }, task.id)
    if (isDue(task.schedule, now)) {
      await this.run(task)
      return
    }
    // Its time passed while the app was closed or asleep. Running it late could do harm, so report it instead.
    const error = 'Missed: Chaterm was not running at the scheduled time'
    const run = await this.deps.store.startRun(task.id, '')
    await this.deps.store.finishRun(run.id, { status: 'failed', error, blockedCommands: [] })
    logger.info('One-time scheduled task missed', { event: 'scheduler.run.missed', id: task.id })
    this.deps.onRunFinished(task, 'failed', error)
  }

  async runNow(id: string): Promise<void> {
    const task = await this.deps.store.get(id)
    if (!task) throw new Error('Scheduled task not found')
    if (this.running.has(id)) throw new Error('This task is already running')
    await this.run(task)
  }

  private async run(task: StoredScheduledTask): Promise<void> {
    // A run that is still going when the next one is due makes the next one skip.
    if (this.running.has(task.id)) {
      logger.info('Skipping scheduled run: previous run still in progress', { event: 'scheduler.run.skipped', id: task.id })
      return
    }
    await this.failInterruptedRunsOnce()
    const chatTaskId = uuidv4()
    const run = await this.deps.store.startRun(task.id, chatTaskId)
    const blockedCommands: string[] = []
    let finished = false
    let timeout: NodeJS.Timeout | undefined

    const finish = async (status: ScheduledRunStatus, error?: string, result?: string): Promise<void> => {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      this.running.delete(task.id)
      logger.info('Scheduled run finished', { event: 'scheduler.run.finished', id: task.id, status, blockedCount: blockedCommands.length })
      await this.deps.store.finishRun(run.id, { status, error, result, blockedCommands }).catch((storeError) => {
        logger.error('Failed to record scheduled run result', { event: 'scheduler.run.record_failed', message: String(storeError) })
      })
      this.deps.onRunFinished(task, status, status === 'success' ? result : error)
      // Release the task's connections; also stops a run that is still going (timeout, delete).
      await this.deps.stopChatTask(chatTaskId).catch(() => undefined)
    }
    timeout = setTimeout(() => void finish('timeout', `Stopped after ${task.timeoutMinutes} minutes`), task.timeoutMinutes * 60_000)
    this.running.set(task.id, finish)

    try {
      await this.deps.startChatTask({
        chatTaskId,
        prompt: buildUnattendedPrompt(task),
        hosts: task.hosts,
        modelName: task.modelName,
        handler: {
          allowWrites: task.allowWrites,
          onBlockedCommand: (command) => blockedCommands.push(command),
          onFinished: (outcome) => void finish(outcome.status, outcome.error, outcome.result)
        }
      })
    } catch (error) {
      await finish('failed', error instanceof Error ? error.message : String(error))
    }
  }

  async list(now = new Date()): Promise<ScheduledTask[]> {
    await this.failInterruptedRunsOnce()
    const tasks = await this.deps.store.list()
    return Promise.all(
      tasks.map(async (task) => ({
        ...task,
        nextRunAt: task.enabled ? (nextRun(task.schedule, now)?.getTime() ?? null) : null,
        lastRun: (await this.deps.store.listRuns(task.id, 1))[0] ?? null
      }))
    )
  }

  /** Returns the id of the saved task. */
  async save(input: ScheduledTaskInput, id?: string): Promise<string> {
    return (await this.deps.store.save(validateScheduledTaskInput(input), id)).id
  }

  async delete(id: string): Promise<void> {
    await this.running.get(id)?.('failed', 'The scheduled task was deleted during the run')
    await this.deps.store.delete(id)
  }

  listRuns(id: string): Promise<ScheduledTaskRun[]> {
    return this.deps.store.listRuns(id)
  }
}
