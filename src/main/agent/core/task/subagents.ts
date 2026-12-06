//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import { randomUUID } from 'crypto'
import type { SubagentInfo } from '@shared/ExtensionMessage'
import type { Host } from '@shared/WebviewMessage'

// A subagent is a separate, unattended task bound to one host. Several run at the same time and
// only their final reports go back to the agent that spawned them.

export const MAX_SUBAGENTS = 16
// How many subagents run at the same time; the others of a call wait for a free slot.
export const MAX_CONCURRENT_SUBAGENTS = 8
export const SUBAGENT_TIMEOUT_MS = 10 * 60_000

export interface SubagentSpec {
  host: string
  task: string
}

export type SubagentStatus = Exclude<SubagentInfo['status'], 'queued' | 'running'>

export interface SubagentResult {
  host: string
  status: SubagentStatus
  // The report on success, the reason otherwise.
  text: string
  blockedCommands: string[]
  durationMs: number
}

/** What a subagent reports back while it runs. Structurally the handler of an unattended task. */
export interface SubagentRunHandler {
  allowWrites: boolean
  onBlockedCommand(command: string): void
  onFinished(outcome: { status: 'success' | 'failed'; error?: string; result?: string }): void
}

/** Starts and stops the tasks behind subagents. Provided by the controller. */
export interface SubagentLauncher {
  start(input: { taskId: string; prompt: string; hosts: Host[]; modelName: string; handler: SubagentRunHandler }): Promise<void>
  stop(taskId: string): Promise<void>
}

/** Parse the `agents` parameter of spawn_agents. Throws with a reason the model can act on. */
export function parseSubagentSpecs(raw: string | undefined): SubagentSpec[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw ?? '')
  } catch {
    throw new Error('agents must be a JSON array of {"host": "...", "task": "..."} objects')
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('agents must be a non-empty JSON array')
  }
  if (parsed.length > MAX_SUBAGENTS) {
    throw new Error(`at most ${MAX_SUBAGENTS} agents can be spawned in one call`)
  }
  const specs = parsed.map((item, index) => {
    const host = typeof item?.host === 'string' ? item.host.trim() : ''
    const task = typeof item?.task === 'string' ? item.task.trim() : ''
    if (!host || !task) {
      throw new Error(`agents[${index}] needs a non-empty "host" and "task"`)
    }
    return { host, task }
  })
  const hosts = new Set(specs.map((spec) => spec.host))
  if (hosts.size !== specs.length) {
    throw new Error('each host can appear only once; put everything for one host into a single task')
  }
  return specs
}

/** The first message of a subagent: its task plus the rules of running unattended. */
export function buildSubagentPrompt(spec: SubagentSpec): string {
  const rules = [
    `You are a subagent working only on host ${spec.host}; another agent gave you this task and will read your report.`,
    'Nobody can answer questions or approve commands.',
    'Only read-only commands are allowed; anything that changes the system will be refused.',
    'When you are done, finish with a concise report of what you found, including the evidence that matters.'
  ]
  return `${spec.task}\n\n(${rules.join(' ')})`
}

export interface SubagentRun {
  // The state of every subagent right after the start, in the order of the specs.
  agents: SubagentInfo[]
  // Resolves once every subagent has finished, in the order of the specs. Never rejects.
  results: Promise<SubagentResult[]>
  // Stop the subagents that are still running. They finish as `cancelled`.
  cancel(): void
}

/**
 * Run one subagent per spec, at most `concurrency` of them at the same time. The rest wait as `queued`
 * and start as running ones finish, so a large batch does not open every model stream and connection at once.
 * @param onProgress - called with the state of every subagent each time one of them finishes
 */
export function runSubagents(
  agents: Array<{ spec: SubagentSpec; host: Host }>,
  launcher: SubagentLauncher,
  modelName: string,
  timeoutMs = SUBAGENT_TIMEOUT_MS,
  onProgress?: (agents: SubagentInfo[]) => void,
  concurrency = MAX_CONCURRENT_SUBAGENTS
): SubagentRun {
  const cancels: Array<() => void> = []
  const states: SubagentInfo[] = agents.map(({ spec }) => ({ taskId: randomUUID(), host: spec.host, task: spec.task, status: 'queued' }))
  // Starters of the subagents that wait for a slot, in the order of the specs.
  const waiting: Array<() => void> = []
  let active = 0

  const results = agents.map(
    ({ spec, host }, index) =>
      new Promise<SubagentResult>((resolve) => {
        const taskId = states[index].taskId
        const blockedCommands: string[] = []
        let startedAt: number | undefined
        let timer: ReturnType<typeof setTimeout> | undefined
        let settled = false

        const settle = (status: SubagentStatus, text: string) => {
          if (settled) return
          settled = true
          if (startedAt === undefined) {
            // Cancelled while waiting: nothing was started, so there is nothing to stop.
            states[index] = { ...states[index], status }
            onProgress?.([...states])
            resolve({ host: spec.host, status, text, blockedCommands, durationMs: 0 })
            return
          }
          clearTimeout(timer)
          // Release the connections of the task; also stops one that is still going.
          void launcher.stop(taskId).catch(() => undefined)
          const durationMs = Date.now() - startedAt
          states[index] = { ...states[index], status, durationMs }
          // Hand the freed slot to the next waiting subagent before reporting, so one update shows both changes.
          active--
          waiting.shift()?.()
          onProgress?.([...states])
          resolve({ host: spec.host, status, text, blockedCommands, durationMs })
        }

        const start = () => {
          active++
          startedAt = Date.now()
          states[index] = { ...states[index], status: 'running' }
          // The time limit counts from the start, not from the time spent waiting.
          timer = setTimeout(() => settle('timeout', `Stopped after ${Math.round(timeoutMs / 60_000)} minutes`), timeoutMs)
          launcher
            .start({
              taskId,
              prompt: buildSubagentPrompt(spec),
              hosts: [host],
              modelName,
              handler: {
                allowWrites: false,
                onBlockedCommand: (command) => blockedCommands.push(command),
                onFinished: (outcome) =>
                  outcome.status === 'success'
                    ? settle('success', outcome.result?.trim() || 'Finished without a report')
                    : settle('failed', outcome.error || 'Failed without a reason')
              }
            })
            .catch((error) => settle('failed', error instanceof Error ? error.message : String(error)))
        }

        cancels.push(() => settle('cancelled', 'Stopped before it finished'))
        if (active < concurrency) {
          start()
        } else {
          waiting.push(start)
        }
      })
  )

  return {
    agents: [...states],
    results: Promise.all(results),
    cancel: () => {
      // Drop the queue first, so stopping a running subagent does not start a waiting one.
      waiting.length = 0
      cancels.forEach((cancel) => cancel())
    }
  }
}

/** The tool result handed to the spawning agent: one section per host. */
export function formatSubagentResults(results: SubagentResult[]): string {
  return results
    .map((result) => {
      const lines = [`## ${result.host} (${result.status}, ${Math.round(result.durationMs / 1000)}s)`, result.text]
      if (result.blockedCommands.length > 0) {
        lines.push('Commands refused because subagents are read-only:', ...result.blockedCommands.map((command) => `- ${command}`))
      }
      return lines.join('\n')
    })
    .join('\n\n')
}
