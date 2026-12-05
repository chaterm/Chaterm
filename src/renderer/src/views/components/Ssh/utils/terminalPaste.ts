export const PASTE_PREVIEW_MAX_LINES = 50

const splitPasteLines = (text: string): string[] => text.split(/\r\n|\r|\n/)

/**
 * A paste needs confirmation when it carries a line break, because the shell
 * runs everything up to that break as soon as it arrives. Full-screen programs
 * (vim, less) take line breaks as plain input, so they are left alone.
 */
export const shouldConfirmPaste = (text: string, options: { enabled: boolean; isAlternateScreen: boolean }): boolean => {
  if (!options.enabled || options.isAlternateScreen) return false
  return /[\r\n]/.test(text)
}

export type PastePreview = {
  preview: string
  lineCount: number
  truncated: boolean
}

export const buildPastePreview = (text: string, maxLines = PASTE_PREVIEW_MAX_LINES): PastePreview => {
  const lines = splitPasteLines(text)
  // A trailing line break ends the last line; it does not start another one.
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  const truncated = lines.length > maxLines
  return {
    preview: (truncated ? lines.slice(0, maxLines) : lines).join('\n'),
    lineCount: lines.length,
    truncated
  }
}
