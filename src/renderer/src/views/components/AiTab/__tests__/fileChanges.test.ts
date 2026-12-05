import { describe, expect, it } from 'vitest'

import { collectFileChanges, parseFileChange, sumFileChangeLines } from '../fileChanges'
import type { ChatMessage } from '../types'

const message = (say: string, content: unknown): ChatMessage => ({ id: String(Math.random()), role: 'assistant', say, content: content as string })

describe('parseFileChange', () => {
  it('reads a complete change', () => {
    const payload = { path: '/etc/app.conf', host: '10.0.0.1', isNew: false, added: 2, removed: 1, diff: '@@ -1 +1 @@' }
    expect(parseFileChange(JSON.stringify(payload))).toEqual(payload)
  })

  it('drops fields with the wrong type', () => {
    expect(parseFileChange(JSON.stringify({ path: 'a', host: 1, isNew: 'yes', added: '2', diff: 3 }))).toEqual({
      path: 'a',
      host: undefined,
      isNew: false,
      added: undefined,
      removed: undefined,
      diff: undefined
    })
  })

  it.each([['not json'], ['null'], [JSON.stringify({ isNew: true })], [{ path: 'a' }]])('returns null for %j', (content) => {
    expect(parseFileChange(content)).toBeNull()
  })
})

describe('collectFileChanges and sumFileChangeLines', () => {
  it('keeps only valid file_changed messages and totals their line counts', () => {
    const changes = collectFileChanges([
      message('text', 'hello'),
      message('file_changed', JSON.stringify({ path: 'a', isNew: true, added: 3, removed: 0 })),
      message('file_changed', 'broken'),
      message('file_changed', JSON.stringify({ path: 'b', isNew: false }))
    ])

    expect(changes.map((change) => change.path)).toEqual(['a', 'b'])
    expect(sumFileChangeLines(changes)).toEqual({ added: 3, removed: 0 })
  })
})
