import { describe, expect, it } from 'vitest'
import { splitDuration, summarizeRun, visibleAssistants } from '../runSummary'
import type { ChatMessage } from '../types'
import type { UserAssistantPair } from '../composables/useSessionState'

const item = (id: string, overrides: Partial<ChatMessage> = {}, historyIndex = 0) => ({
  message: { id, role: 'assistant', content: '', ...overrides } as ChatMessage,
  historyIndex
})

const makePair = (assistants: ReturnType<typeof item>[], userTs?: number): UserAssistantPair => ({
  user: { message: { id: 'user', role: 'user', content: 'go', ts: userTs }, historyIndex: 0 },
  assistants
})

describe('summarizeRun', () => {
  it('counts tool calls before the final reply and measures the run from the user message', () => {
    const pair = makePair(
      [
        item('a', { say: 'text', ts: 2_000 }),
        item('b', { ask: 'command', ts: 3_000 }),
        item('c', { say: 'command', ts: 4_000 }),
        item('d', { say: 'command_output', ts: 5_000 }),
        item('untyped', { ts: 5_500 }),
        item('e', { ask: 'mcp_tool_call', ts: 6_000 }),
        item('f', { say: 'file_changed', ts: 7_000 }),
        item('g', { say: 'completion_result', ts: 253_000 })
      ],
      1_000
    )

    expect(summarizeRun(pair)).toEqual({ durationMs: 252_000, toolCalls: 4 })
  })

  it('returns null when the run made no tool call', () => {
    expect(summarizeRun(makePair([item('a', { say: 'text' }), item('b', { say: 'completion_result' })]))).toBeNull()
    // The only tool call is the final message itself, so nothing precedes it to fold
    expect(summarizeRun(makePair([item('a', { ask: 'command' })]))).toBeNull()
    expect(summarizeRun({ assistants: [] })).toBeNull()
  })

  it('falls back to the first reply for the start time and to zero when timestamps are missing', () => {
    const assistants = [item('a', { say: 'command', ts: 10_000 }), item('b', { say: 'completion_result', ts: 15_000 })]

    expect(summarizeRun({ assistants })).toEqual({ durationMs: 5_000, toolCalls: 1 })
    expect(summarizeRun(makePair([item('a', { say: 'command' }), item('b', { say: 'completion_result' })]))).toEqual({
      durationMs: 0,
      toolCalls: 1
    })
  })
})

describe('visibleAssistants', () => {
  it('keeps only the final reply while folded', () => {
    const pair = makePair([item('a', { say: 'command' }), item('b', { say: 'completion_result' })])

    expect(visibleAssistants(pair, true).map((entry) => entry.message.id)).toEqual(['b'])
    expect(visibleAssistants(pair, false)).toBe(pair.assistants)
  })
})

describe('splitDuration', () => {
  it('splits milliseconds into minutes and seconds', () => {
    expect(splitDuration(252_000)).toEqual({ minutes: 4, seconds: 12 })
    expect(splitDuration(8_400)).toEqual({ minutes: 0, seconds: 8 })
  })
})
