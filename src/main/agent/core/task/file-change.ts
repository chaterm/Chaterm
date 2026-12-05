import { structuredPatch } from 'diff'
import type { FileChangeInfo } from '@shared/ExtensionMessage'

// Files larger than this are recorded without a diff to keep chat messages small.
export const MAX_FILE_CHANGE_DIFF_BYTES = 200_000

/**
 * Describe one write_to_file edit for the Changes view.
 * @param before - previous content, null when the file did not exist, undefined when it could not be read
 */
export function buildFileChange(path: string, host: string | undefined, before: string | null | undefined, after: string): FileChangeInfo {
  const change: FileChangeInfo = { path, host, isNew: before === null }
  if (before === undefined) {
    return change
  }
  const previous = before ?? ''
  if (previous.length > MAX_FILE_CHANGE_DIFF_BYTES || after.length > MAX_FILE_CHANGE_DIFF_BYTES) {
    return change
  }

  const patch = structuredPatch(path, path, previous, after, '', '', { context: 3 })
  let added = 0
  let removed = 0
  const lines: string[] = []
  for (const hunk of patch.hunks) {
    lines.push(`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`)
    for (const line of hunk.lines) {
      if (line.startsWith('+')) added++
      else if (line.startsWith('-')) removed++
      lines.push(line)
    }
  }
  return { ...change, added, removed, diff: lines.join('\n') }
}

const FILE_OK = 'CHATERM_FILE_OK'
const FILE_MISSING = 'CHATERM_FILE_MISSING'
const FILE_TOO_LARGE = 'CHATERM_FILE_TOO_LARGE'

/** Shell command that prints a status marker followed by the file content when it is small enough. */
export function buildRemoteReadCommand(filePath: string): string {
  const quoted = `'${filePath.replace(/'/g, `'\\''`)}'`
  return `if [ -f ${quoted} ]; then if [ "$(wc -c < ${quoted})" -le ${MAX_FILE_CHANGE_DIFF_BYTES} ]; then echo ${FILE_OK}; cat ${quoted}; else echo ${FILE_TOO_LARGE}; fi; else echo ${FILE_MISSING}; fi`
}

/** Parse the output of buildRemoteReadCommand. Anything unexpected means the content is unknown. */
export function parseRemoteReadOutput(output: string): string | null | undefined {
  const normalized = output.replace(/\r\n/g, '\n')
  const newlineIndex = normalized.indexOf('\n')
  const marker = (newlineIndex === -1 ? normalized : normalized.slice(0, newlineIndex)).trim()
  if (marker === FILE_MISSING) return null
  if (marker === FILE_OK) return newlineIndex === -1 ? '' : normalized.slice(newlineIndex + 1)
  return undefined
}
