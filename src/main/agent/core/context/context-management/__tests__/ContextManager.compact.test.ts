import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../storage/disk', () => ({
  saveContextHistoryStorage: vi.fn(),
  ensureTaskExists: vi.fn(async () => false),
  getContextHistoryStorage: vi.fn()
}))

import { ContextManager } from '../ContextManager'

const longText = (label: string) => `${label} ${'detail '.repeat(40)}`

// 14 messages: the first pair is always kept, the last two are kept, the rest is truncated.
const history = Array.from({ length: 14 }, (_, index) => ({
  role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
  content: [{ type: 'text' as const, text: longText(`message ${index}`) }]
}))

const apiWith = (createMessage: () => AsyncGenerator<unknown>) =>
  ({ createMessage, getModel: () => ({ id: 'm', info: { contextWindow: 200_000, supportsPromptCache: false } }) }) as any

describe('ContextManager manual compaction', () => {
  it('does not truncate until truncation is requested', () => {
    const manager = new ContextManager()
    const api = apiWith(async function* () {
      yield { type: 'text', text: 'unused' }
    })

    expect(manager.needsTruncation([], api, -1)).toBe(false)
    manager.requestTruncation()
    expect(manager.needsTruncation([], api, -1)).toBe(true)
  })

  it('summarizes and truncates once when requested, even before any API request was recorded', async () => {
    const manager = new ContextManager()
    const summaryText = `Summary of the earlier work. ${'fact '.repeat(20)}`
    const api = apiWith(async function* () {
      yield { type: 'text', text: summaryText }
    })

    manager.requestTruncation()
    const result = await manager.getNewContextMessagesAndMetadata(history, [], api, undefined, -1, 'task-1')

    expect(result.updatedConversationHistoryDeletedRange).toBe(true)
    expect(result.conversationHistoryDeletedRange).toEqual([2, 11])
    expect(result.truncatedConversationHistory).toHaveLength(4)
    expect(JSON.stringify(result.truncatedConversationHistory[1].content)).toContain('Summary of the earlier work.')
    // The request is consumed by the first build.
    expect(manager.needsTruncation([], api, -1)).toBe(false)
  })

  it('leaves the history untouched when stopped while the summarizer is stalled', async () => {
    const manager = new ContextManager()
    let cancelled = false
    const api = apiWith(async function* () {
      // Stalls before the first chunk, like a summarizer that never answers.
      await new Promise(() => {})
      yield { type: 'text', text: 'unreachable' }
    })

    manager.requestTruncation()
    const pending = manager.getNewContextMessagesAndMetadata(history, [], api, undefined, -1, 'task-1', () => cancelled)
    setTimeout(() => {
      cancelled = true
    }, 20)
    const result = await pending

    expect(result.updatedConversationHistoryDeletedRange).toBe(false)
    expect(result.conversationHistoryDeletedRange).toBeUndefined()
    expect(result.truncatedConversationHistory).toHaveLength(history.length)
  })
})
