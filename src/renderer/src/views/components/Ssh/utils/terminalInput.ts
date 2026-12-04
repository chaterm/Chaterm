export const NATIVE_PASTE_SUPPRESS_MS = 150

export const shouldSuppressCtrlVAfterNativePaste = (lastNativePasteAt: number, now = Date.now()): boolean => {
  return lastNativePasteAt > 0 && now - lastNativePasteAt < NATIVE_PASTE_SUPPRESS_MS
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
