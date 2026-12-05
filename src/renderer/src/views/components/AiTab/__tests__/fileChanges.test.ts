import { describe, expect, it } from 'vitest'

import { collectFileChanges, parseFileChange, sumFileChangeLines } from '../fileChanges'
import type { ChatMessage } from '../types'

const message = (say: string, content: unknown): ChatMessage => ({ id: String(Math.random()), role: 'assistant', say, content: content as string })

describe('parseFileChange', () => {
  it('reads a complete change', () => {
    const payload = { path: '/etc/app.conf', host: '10.0.0.1', isNew: false, added: 2, removed: 1, diff: '@@ -1 +1 @@' }
    expect(parseFileChange(JSON.stringify(payload))).toEqual({ ...payload, backup: undefined, reverted: false })
  })

  it('reads the undo state of a change', () => {
    const backup = { id: 'b1', existed: true, checksum: '1 2' }
    expect(parseFileChange(JSON.stringify({ path: 'a', isNew: false, backup, reverted: true }))).toMatchObject({ backup, reverted: true })
  })

  it('drops fields with the wrong type', () => {
    expect(parseFileChange(JSON.stringify({ path: 'a', host: 1, isNew: 'yes', added: '2', diff: 3 }))).toEqual({
      path: 'a',
      host: undefined,
      isNew: false,
      added: undefined,
      removed: undefined,
      diff: undefined,
      backup: undefined,
      reverted: false
    })
  })

  it.each([['not json'], ['null'], [JSON.stringify({ isNew: true })], [{ path: 'a' }]])('returns null for %j', (content) => {
    expect(parseFileChange(content)).toBeNull()
  })
})

describe('collectFileChanges and sumFileChangeLines', () => {
  it('keeps only valid file_changed messages that were not undone and totals their line counts', () => {
    const changes = collectFileChanges([
      message('text', 'hello'),
      message('file_changed', JSON.stringify({ path: 'a', isNew: true, added: 3, removed: 0 })),
      message('file_changed', 'broken'),
      message('file_changed', JSON.stringify({ path: 'b', isNew: false })),
      message('file_changed', JSON.stringify({ path: 'undone', isNew: false, added: 9, reverted: true }))
    ])

    expect(changes.map((change) => change.path)).toEqual(['a', 'b'])
    expect(sumFileChangeLines(changes)).toEqual({ added: 3, removed: 0 })
  })
})
