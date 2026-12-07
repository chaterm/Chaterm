import type { ChatermMessage, SubagentInfo } from '@shared/ExtensionMessage'

const SUBAGENT_STATUSES: ReadonlySet<string> = new Set(['queued', 'running', 'success', 'failed', 'timeout', 'cancelled'])

/** Parse the JSON payload of a `subagents` message. Returns null for anything malformed. */
export function parseSubagents(content: unknown): SubagentInfo[] | null {
  if (typeof content !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(content)
    if (!Array.isArray(parsed) || parsed.length === 0) return null
    const agents: SubagentInfo[] = []
    for (const item of parsed) {
      if (typeof item?.taskId !== 'string' || typeof item.host !== 'string' || !SUBAGENT_STATUSES.has(item.status)) return null
      agents.push({
        taskId: item.taskId,
        host: item.host,
        task: typeof item.task === 'string' ? item.task : '',
        status: item.status,
        durationMs: typeof item.durationMs === 'number' ? item.durationMs : undefined
      })
    }
    return agents
  } catch {
    return null
  }
}

// One line of what a subagent did, as shown when its row is expanded.
export interface SubagentStep {
  kind: 'command' | 'output' | 'text' | 'report' | 'error'
  text: string
}

/** Reduce the stored conversation of a subagent to the steps worth showing: what it ran, what came back and what it concluded. */
export function toSubagentSteps(messages: ChatermMessage[]): SubagentStep[] {
  const steps: SubagentStep[] = []
  // The first message is the task itself, which the row already shows.
  for (const message of messages.slice(1)) {
    const text = message.text?.trim()
    if (!text) continue
    const type = message.say ?? message.ask
    if (type === 'command') {
      steps.push({ kind: 'command', text })
    } else if (type === 'command_output') {
      steps.push({ kind: 'output', text })
    } else if (type === 'completion_result') {
      steps.push({ kind: 'report', text })
    } else if (type === 'command_blocked' || type === 'error' || type === 'api_req_failed' || type === 'ssh_con_failed') {
      steps.push({ kind: 'error', text })
    } else if (message.say === 'text') {
      steps.push({ kind: 'text', text })
    }
  }
  return steps
}

/** "42s" below a minute, "3m 05s" above. */
export function formatSubagentDuration(durationMs: number): string {
  const seconds = Math.round(durationMs / 1000)
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
}
