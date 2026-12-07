import type { ChatMessage } from './types'
import type { UserAssistantPair, UserAssistantPairItem } from './composables/useSessionState'

export interface RunSummary {
  durationMs: number
  toolCalls: number
}

// Message kinds that each stand for one tool call made by the agent
const TOOL_CALL_KINDS = new Set(['command', 'mcp_tool_call', 'db_sql_approval', 'file_changed', 'search_result'])

const isToolCall = (message: ChatMessage): boolean => TOOL_CALL_KINDS.has(message.ask ?? message.say ?? '')

/**
 * Summary of the work between a user message and the final reply of that run.
 * Returns null when the run made no tool call, since there is no process worth folding.
 */
export function summarizeRun(pair: UserAssistantPair): RunSummary | null {
  const process = pair.assistants.slice(0, -1)
  const toolCalls = process.filter((item) => isToolCall(item.message)).length
  if (toolCalls === 0) return null

  const startedAt = pair.user?.message.ts ?? pair.assistants[0].message.ts
  const endedAt = pair.assistants[pair.assistants.length - 1].message.ts
  const durationMs = startedAt !== undefined && endedAt !== undefined ? Math.max(0, endedAt - startedAt) : 0
  return { durationMs, toolCalls }
}

/** Messages to render for a run: only the final reply while its process is folded. */
export function visibleAssistants(pair: UserAssistantPair, folded: boolean): UserAssistantPairItem[] {
  return folded ? pair.assistants.slice(-1) : pair.assistants
}

/** Split a duration into whole minutes and the remaining seconds. */
export function splitDuration(ms: number): { minutes: number; seconds: number } {
  const totalSeconds = Math.round(ms / 1000)
  return { minutes: Math.floor(totalSeconds / 60), seconds: totalSeconds % 60 }
}
