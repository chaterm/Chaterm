import { matchPromptLineStart } from './terminalBlocks'

/** Minimal view of an xterm buffer cell. */
export type CursorClickCell = {
  getWidth: () => number
  getChars: () => string
}

/** Minimal view of an xterm buffer row, so the lookup stays independent of xterm. */
export type CursorClickLine = {
  isWrapped: boolean
  getCell: (column: number) => CursorClickCell | undefined
  translateToString: (trimRight?: boolean) => string
}

export type CursorClickOptions = {
  /** Clicked cell: absolute buffer row and zero-based column. */
  clicked: { line: number; column: number }
  /** Cursor cell: absolute buffer row and zero-based column. */
  cursor: { line: number; column: number }
  cols: number
  lineCount: number
  getLine: (y: number) => CursorClickLine | undefined
  /** DECCKM state: readline expects SS3 arrows instead of CSI arrows when it is set. */
  applicationCursorKeys: boolean
}

/**
 * Translate a click on the command being edited into the arrow keys that move
 * the shell cursor to the clicked character.
 *
 * Returns null when the click is not on the live command line, so the caller
 * can fall through to its other click handling, and an empty string when the
 * click is on it but the cursor is already there.
 */
export const buildCursorClickSequence = ({ clicked, cursor, cols, lineCount, getLine, applicationCursorKeys }: CursorClickOptions): string | null => {
  if (cols <= 0) return null

  // The command is one logical line: the cursor row plus every row it wraps onto.
  let startLine = cursor.line
  while (startLine > 0 && getLine(startLine)?.isWrapped) startLine -= 1
  let endLine = cursor.line
  while (endLine + 1 < lineCount && getLine(endLine + 1)?.isWrapped) endLine += 1

  if (clicked.line < startLine || clicked.line > endLine) return null

  // Only a row that opens with a shell prompt is a command being edited. A
  // program drawing on the normal screen (top, less -X) must keep its arrow keys.
  const firstRow = getLine(startLine)
  if (!firstRow) return null
  const firstRowText = firstRow.translateToString(true).trimEnd()
  const prompt = matchPromptLineStart(firstRowText)
  if (!prompt) return null

  // Positions are cell offsets from the start of the logical line, which also
  // covers a cursor parked past the last column while a wrap is pending.
  const offsetOf = (line: number, column: number) => (line - startLine) * cols + column
  const cellAt = (offset: number) => getLine(startLine + Math.floor(offset / cols))?.getCell(offset % cols)

  const cursorOffset = offsetOf(cursor.line, cursor.column)

  // The command ends after its last written cell. Cells the shell erased behind
  // the cursor are empty, so the cursor itself also bounds the end.
  let contentEnd = offsetOf(endLine, cols)
  while (contentEnd > 0 && (cellAt(contentEnd - 1)?.getChars() ?? '') === '') contentEnd -= 1
  contentEnd = Math.max(contentEnd, cursorOffset)

  // The command is the tail of the prompt row, so the prompt takes the characters
  // before it. Walk the cells to turn that character count into a column.
  const promptLength = firstRowText.length - prompt.command.length
  let contentStart = 0
  for (let seen = 0; contentStart < cols && seen < promptLength; contentStart += 1) {
    seen += (firstRow.getCell(contentStart)?.getChars() ?? '').length
  }
  // The cursor never sits left of the command start, and with nothing typed
  // yet it is the command start.
  contentStart = prompt.command ? Math.min(contentStart, cursorOffset) : cursorOffset

  let targetOffset = offsetOf(clicked.line, Math.min(Math.max(clicked.column, 0), cols - 1))
  targetOffset = Math.min(Math.max(targetOffset, contentStart), contentEnd)
  // The right half of a wide character belongs to the cell before it.
  if (targetOffset > 0 && cellAt(targetOffset)?.getWidth() === 0) targetOffset -= 1

  // One arrow key moves one character, not one cell.
  let steps = 0
  for (let offset = Math.min(cursorOffset, targetOffset); offset < Math.max(cursorOffset, targetOffset); offset += 1) {
    const cell = cellAt(offset)
    if (cell?.getWidth() === 0) continue
    // A wide character that does not fit leaves the last column of its row empty.
    const isWrapPadding = offset % cols === cols - 1 && offset < offsetOf(endLine, 0) && (cell?.getChars() ?? '') === ''
    if (isWrapPadding) continue
    steps += 1
  }

  const arrow = `\x1b${applicationCursorKeys ? 'O' : '['}${targetOffset < cursorOffset ? 'D' : 'C'}`
  return arrow.repeat(steps)
}
