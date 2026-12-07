export const NATIVE_PASTE_SUPPRESS_MS = 150

export const shouldSuppressCtrlVAfterNativePaste = (lastNativePasteAt: number, now = Date.now()): boolean => {
  return lastNativePasteAt > 0 && now - lastNativePasteAt < NATIVE_PASTE_SUPPRESS_MS
}

/**
 * Prepare clipboard text the app read itself for sending to the shell.
 *
 * xterm only does this for a native paste event. Text read through the clipboard
 * API has to get the same treatment: line breaks become carriage returns, and the
 * text is wrapped in bracketed-paste markers when the running program asked for
 * them. Without the markers vim treats the paste as typed input and auto-indents
 * every line on top of the indentation the text already has.
 */
export const preparePasteData = (text: string, bracketedPasteMode: boolean): string => {
  const normalized = text.replace(/\r?\n/g, '\r')
  return bracketedPasteMode ? `\x1b[200~${normalized}\x1b[201~` : normalized
}

/**
 * Keystrokes that replace the line being edited with `replacement`.
 *
 * Backspace only removes what is left of the cursor, so the cursor is first
 * moved to the end of the line. Arrow keys and backspace are used rather than a
 * line-kill shortcut because they also work on hosts without readline, such as
 * network devices and Windows shells.
 */
export const buildLineReplacement = (content: string, beforeCursor: string, replacement: string): string => {
  const charsAfterCursor = Math.max(0, content.length - beforeCursor.length)
  return '\x1b[C'.repeat(charsAfterCursor) + '\x7f'.repeat(content.length) + replacement
}

export const resolveAliasExpansion = (
  command: string,
  aliasStatus: number | undefined,
  getAliasCommand: (name: string) => string | null
): string | null => {
  if (aliasStatus !== 1 || !command) {
    return null
  }

  const replacement = getAliasCommand(command)
  if (!replacement || replacement === command) {
    return null
  }

  return replacement
}

// SFTP init can finish after the one-off post-connect check, so the cached flag may be stale.
// A failed check counts as unavailable so the caller falls back to sending the raw input.
export const recheckSftpAvailable = async (checkSftpAvailable: () => Promise<boolean>): Promise<boolean> => {
  try {
    return (await checkSftpAvailable()) === true
  } catch {
    return false
  }
}
