import { describe, expect, it } from 'vitest'
import { buildScrollbackFileName, getTerminalBufferText } from '../terminalBufferText'

type Row = { text: string; isWrapped?: boolean }

// translateToString(true) trims trailing cells the way xterm does.
const createTerminal = (rows: Array<Row | undefined>) => ({
  buffer: {
    active: {
      length: rows.length,
      getLine: (index: number) => {
        const row = rows[index]
        if (!row) return undefined
        return {
          isWrapped: row.isWrapped === true,
          translateToString: (trimRight?: boolean) => (trimRight ? row.text.trimEnd() : row.text)
        }
      }
    }
  }
})

describe('getTerminalBufferText', () => {
  it('joins the buffer rows with line breaks and trims trailing cells', () => {
    const terminal = createTerminal([{ text: '$ ls   ' }, { text: 'a.txt  b.txt' }])

    expect(getTerminalBufferText(terminal)).toBe('$ ls\na.txt  b.txt\n')
  })

  it('joins a wrapped row back onto the row it continues, keeping boundary spaces', () => {
    const terminal = createTerminal([{ text: 'echo one ' }, { text: 'two   ', isWrapped: true }, { text: 'next' }])

    expect(getTerminalBufferText(terminal)).toBe('echo one two\nnext\n')
  })

  it('drops the empty rows below the last output but keeps blank lines inside it', () => {
    const terminal = createTerminal([{ text: 'first' }, { text: '' }, { text: 'last' }, { text: '   ' }, { text: '' }])

    expect(getTerminalBufferText(terminal)).toBe('first\n\nlast\n')
  })

  it('returns an empty string for an empty buffer and skips missing rows', () => {
    expect(getTerminalBufferText(createTerminal([]))).toBe('')
    expect(getTerminalBufferText(createTerminal([undefined, { text: 'only' }]))).toBe('only\n')
  })

  it('treats a wrapped first row as a normal row', () => {
    expect(getTerminalBufferText(createTerminal([{ text: 'orphan', isWrapped: true }]))).toBe('orphan\n')
  })
})

describe('buildScrollbackFileName', () => {
  const date = new Date(2026, 0, 2, 3, 4, 5)

  it('uses the host label and a sortable timestamp', () => {
    expect(buildScrollbackFileName('10.0.0.1', date)).toBe('10.0.0.1_20260102-030405.txt')
  })

  it('replaces characters that are unsafe in file names', () => {
    expect(buildScrollbackFileName('../prod db', date)).toBe('prod_db_20260102-030405.txt')
    expect(buildScrollbackFileName('', date)).toBe('terminal_20260102-030405.txt')
  })
})
