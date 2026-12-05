type BufferLineLike = {
  isWrapped: boolean
  translateToString: (trimRight?: boolean) => string
}

type TerminalBufferLike = {
  buffer: {
    active: {
      length: number
      getLine: (index: number) => BufferLineLike | undefined
    }
  }
}

/**
 * Read the whole scrollback plus the visible screen as plain text. A line that
 * xterm wrapped at the right edge is joined back onto the line it continues, so
 * the export does not gain line breaks that the remote host never sent.
 */
export const getTerminalBufferText = (terminal: TerminalBufferLike): string => {
  const buffer = terminal.buffer.active
  const lines: string[] = []

  for (let index = 0; index < buffer.length; index++) {
    const line = buffer.getLine(index)
    if (!line) continue
    // A wrapped continuation must keep the previous row's trailing cells,
    // otherwise spaces that fell on the wrap boundary would be lost.
    const next = buffer.getLine(index + 1)
    const text = line.translateToString(!next?.isWrapped)
    if (line.isWrapped && lines.length > 0) {
      lines[lines.length - 1] += text
    } else {
      lines.push(text)
    }
  }

  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop()
  }

  return lines.length > 0 ? lines.join('\n') + '\n' : ''
}

export const buildScrollbackFileName = (label: string, date: Date): string => {
  const pad = (value: number) => String(value).padStart(2, '0')
  const safeLabel = label.replace(/[^A-Za-z0-9._@-]+/g, '_').replace(/^[._]+/, '') || 'terminal'
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `${safeLabel}_${stamp}.txt`
}
