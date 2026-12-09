import { describe, expect, it } from 'vitest'
import { buildCursorClickSequence, type CursorClickLine } from '../terminalCursorClick'

const PROMPT = 'root@host:~# '
const LEFT = '\x1b[D'
const RIGHT = '\x1b[C'

type Cell = { chars: string; width: number }

// Lay text out the way xterm does: a wide character takes a cell of width 2
// followed by an empty cell of width 0, and one that does not fit leaves the
// last column empty and moves to the next row.
const layout = (text: string, cols: number): Cell[][] => {
  const rows: Cell[][] = [[]]
  for (const char of text) {
    const width = /[\u3000-\u9fff\uff00-\uffef]/.test(char) ? 2 : 1
    let row = rows[rows.length - 1]
    if (row.length + width > cols) {
      while (row.length < cols) row.push({ chars: '', width: 1 })
      row = []
      rows.push(row)
    }
    row.push({ chars: char, width })
    if (width === 2) row.push({ chars: '', width: 0 })
  }
  return rows
}

const toLine = (cells: Cell[], isWrapped: boolean): CursorClickLine => ({
  isWrapped,
  getCell: (column: number) => {
    const cell = cells[column] ?? { chars: '', width: 1 }
    return { getChars: () => cell.chars, getWidth: () => cell.width }
  },
  translateToString: () =>
    cells
      .map((cell) => cell.chars)
      .join('')
      .trimEnd()
})

// Each entry is one logical line, wrapped onto as many rows as it needs.
const buildBuffer = (logicalLines: string[], cols: number) => {
  const lines: CursorClickLine[] = []
  for (const text of logicalLines) {
    layout(text, cols).forEach((cells, index) => lines.push(toLine(cells, index > 0)))
  }
  return { cols, lineCount: lines.length, getLine: (y: number) => lines[y] }
}

const COMMAND = 'docker run -p 8080:80 nginx'

describe('buildCursorClickSequence', () => {
  it('moves left to the clicked character', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)
    const end = PROMPT.length + COMMAND.length
    const target = PROMPT.length + COMMAND.indexOf('8080')

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: target },
      cursor: { line: 0, column: end },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT.repeat(end - target))
  })

  it('moves right when the click is after the cursor', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: PROMPT.length + 10 },
      cursor: { line: 0, column: PROMPT.length + 4 },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(RIGHT.repeat(6))
  })

  it('sends SS3 arrows in application cursor keys mode', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: PROMPT.length + 2 },
      cursor: { line: 0, column: PROMPT.length + 4 },
      applicationCursorKeys: true
    })

    expect(sequence).toBe('\x1bOD\x1bOD')
  })

  it('returns an empty sequence when the cursor is already on the clicked cell', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: PROMPT.length + 4 },
      cursor: { line: 0, column: PROMPT.length + 4 },
      applicationCursorKeys: false
    })

    expect(sequence).toBe('')
  })

  it('clamps a click past the end of the command to its end', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: 200 },
      cursor: { line: 0, column: PROMPT.length },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(RIGHT.repeat(COMMAND.length))
  })

  it('keeps the cursor in place when it sits after erased trailing cells', () => {
    const buffer = buildBuffer([PROMPT + 'ls'], 80)
    const cursorColumn = PROMPT.length + 4

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: 60 },
      cursor: { line: 0, column: cursorColumn },
      applicationCursorKeys: false
    })

    expect(sequence).toBe('')
  })

  it('clamps a click on the prompt to the start of the command', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: 2 },
      cursor: { line: 0, column: PROMPT.length + 5 },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT.repeat(5))
  })

  it('finds the command start behind a prompt that contains wide characters', () => {
    const prompt = 'root@host:~/项目# '
    const buffer = buildBuffer([prompt + 'ls -la'], 80)
    // The two wide characters take four cells.
    const commandStart = prompt.length + 2

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: 0 },
      cursor: { line: 0, column: commandStart + 6 },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT.repeat(6))
  })

  it('does not move when only the prompt is on the row', () => {
    const buffer = buildBuffer([PROMPT.trimEnd()], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: 3 },
      cursor: { line: 0, column: PROMPT.length },
      applicationCursorKeys: false
    })

    expect(sequence).toBe('')
  })

  it('crosses wrapped rows of a long command', () => {
    const cols = 20
    const text = PROMPT + COMMAND
    const buffer = buildBuffer(['previous output', text], cols)
    expect(buffer.lineCount).toBe(3)

    // Cursor at the end, on the second row of the command; click on the first.
    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 1, column: PROMPT.length + 2 },
      cursor: { line: 2, column: text.length - cols },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT.repeat(COMMAND.length - 2))
  })

  it('moves down onto a wrapped row from the first row', () => {
    const cols = 20
    const buffer = buildBuffer([PROMPT + COMMAND], cols)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 1, column: 3 },
      cursor: { line: 0, column: PROMPT.length },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(RIGHT.repeat(cols + 3 - PROMPT.length))
  })

  it('handles a cursor parked past the last column while a wrap is pending', () => {
    const cols = 20
    const text = PROMPT + 'abcdefg'
    expect(text.length).toBe(cols)
    const buffer = buildBuffer([text], cols)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: PROMPT.length + 3 },
      cursor: { line: 0, column: cols },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT.repeat(4))
  })

  it('counts a wide character as one arrow key', () => {
    const command = 'echo 你好世界 ok'
    const buffer = buildBuffer([PROMPT + command], 80)
    // Cell width of the command: four wide characters take eight cells.
    const end = PROMPT.length + command.length + 4

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: PROMPT.length + 5 },
      cursor: { line: 0, column: end },
      applicationCursorKeys: false
    })

    // '你好世界 ok' is seven characters.
    expect(sequence).toBe(LEFT.repeat(7))
  })

  it('snaps a click on the right half of a wide character to that character', () => {
    const command = 'echo 你好'
    const buffer = buildBuffer([PROMPT + command], 80)
    const end = PROMPT.length + command.length + 2

    const sequence = buildCursorClickSequence({
      ...buffer,
      // Right half of the second wide character.
      clicked: { line: 0, column: PROMPT.length + 8 },
      cursor: { line: 0, column: end },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT)
  })

  it('skips the padding cell left by a wide character that wrapped', () => {
    const cols = 20
    // 'abcdef' fills the row up to its last column, so the wide character wraps.
    const command = 'abcdef你x'
    const buffer = buildBuffer([PROMPT + command], cols)
    expect(buffer.lineCount).toBe(2)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 0, column: PROMPT.length },
      cursor: { line: 1, column: 3 },
      applicationCursorKeys: false
    })

    expect(sequence).toBe(LEFT.repeat(command.length))
  })

  it('returns null for a click outside the command being edited', () => {
    const buffer = buildBuffer([PROMPT + 'ls', 'a.txt  b.txt', PROMPT + COMMAND], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 1, column: 3 },
      cursor: { line: 2, column: PROMPT.length + COMMAND.length },
      applicationCursorKeys: false
    })

    expect(sequence).toBeNull()
  })

  it('returns null when the cursor row does not open with a shell prompt', () => {
    const buffer = buildBuffer(['top - 10:00:00 up 1 day', 'Tasks: 120 total'], 80)

    const sequence = buildCursorClickSequence({
      ...buffer,
      clicked: { line: 1, column: 2 },
      cursor: { line: 1, column: 10 },
      applicationCursorKeys: false
    })

    expect(sequence).toBeNull()
  })

  it('returns null when the cursor row is missing or the terminal has no columns', () => {
    const buffer = buildBuffer([PROMPT + COMMAND], 80)

    expect(
      buildCursorClickSequence({
        ...buffer,
        clicked: { line: 5, column: 0 },
        cursor: { line: 5, column: 0 },
        applicationCursorKeys: false
      })
    ).toBeNull()
    expect(
      buildCursorClickSequence({
        ...buffer,
        cols: 0,
        clicked: { line: 0, column: 0 },
        cursor: { line: 0, column: 0 },
        applicationCursorKeys: false
      })
    ).toBeNull()
  })
})
