import type { FileChangeInfo } from '@shared/ExtensionMessage'
import type { ChatMessage } from './types'

/** Parse the JSON payload of a `file_changed` message. Returns null for anything malformed. */
export function parseFileChange(content: unknown): FileChangeInfo | null {
  if (typeof content !== 'string') return null
  try {
    const parsed = JSON.parse(content) as Partial<FileChangeInfo> | null
    if (!parsed || typeof parsed.path !== 'string') return null
    return {
      path: parsed.path,
      host: typeof parsed.host === 'string' ? parsed.host : undefined,
      isNew: parsed.isNew === true,
      added: typeof parsed.added === 'number' ? parsed.added : undefined,
      removed: typeof parsed.removed === 'number' ? parsed.removed : undefined,
      diff: typeof parsed.diff === 'string' ? parsed.diff : undefined,
      backup: parsed.backup && typeof parsed.backup === 'object' ? parsed.backup : undefined,
      reverted: parsed.reverted === true
    }
  } catch {
    return null
  }
}

/** All file changes of a chat that are still in effect, oldest first. Undone writes are left out. */
export function collectFileChanges(chatHistory: ChatMessage[]): FileChangeInfo[] {
  const changes: FileChangeInfo[] = []
  for (const message of chatHistory) {
    if (message.say !== 'file_changed') continue
    const change = parseFileChange(message.content)
    if (change && !change.reverted) changes.push(change)
  }
  return changes
}

export function sumFileChangeLines(changes: FileChangeInfo[]): { added: number; removed: number } {
  return changes.reduce((total, change) => ({ added: total.added + (change.added ?? 0), removed: total.removed + (change.removed ?? 0) }), {
    added: 0,
    removed: 0
  })
}
