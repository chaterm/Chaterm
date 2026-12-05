import { createHash } from 'crypto'
import * as fs from 'fs/promises'
import path from 'path'
import { structuredPatch } from 'diff'
import type { FileChangeBackup, FileChangeInfo } from '@shared/ExtensionMessage'

// Files larger than this are recorded without a diff to keep chat messages small.
export const MAX_FILE_CHANGE_DIFF_BYTES = 200_000

/**
 * Describe one write_to_file edit for the Changes view.
 * @param before - previous content, null when the file did not exist, undefined when it could not be read
 * @param backup - set when the previous version was saved, which makes the write undoable
 */
export function buildFileChange(
  path: string,
  host: string | undefined,
  before: string | null | undefined,
  after: string,
  backup?: FileChangeBackup
): FileChangeInfo {
  const change: FileChangeInfo = { path, host, isNew: before === null }
  if (backup) change.backup = backup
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

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

const FILE_OK = 'CHATERM_FILE_OK'
const FILE_MISSING = 'CHATERM_FILE_MISSING'
const FILE_TOO_LARGE = 'CHATERM_FILE_TOO_LARGE'

/** Shell command that prints a status marker followed by the file content when it is small enough. */
export function buildRemoteReadCommand(filePath: string): string {
  const quoted = shellQuote(filePath)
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

export type FileRevertOutcome = 'ok' | 'conflict' | 'failed'

// Backups of remote files stay on the host that owns them, so undoing never sends file content through the terminal.
const REMOTE_BACKUP_DIR = '"$HOME/.chaterm/backups"'

function remoteBackupPath(backupId: string): string {
  return `${REMOTE_BACKUP_DIR}/${backupId}`
}

// Markers are written as `A_''B` in the commands, so a terminal that echoes the command line never matches the parsers below.

/** Shell command that copies the file aside before it is overwritten and reports whether it existed. */
export function buildRemoteBackupCommand(filePath: string, backupId: string): string {
  const quoted = shellQuote(filePath)
  return `if [ -f ${quoted} ]; then mkdir -p ${REMOTE_BACKUP_DIR} && chmod 700 "$HOME/.chaterm" ${REMOTE_BACKUP_DIR} && cp -p ${quoted} ${remoteBackupPath(backupId)} && echo CHATERM_BACKUP_''SAVED; else echo CHATERM_BACKUP_''NEW; fi`
}

/** Whether the file existed before the write. Undefined when no backup was made. */
export function parseRemoteBackupOutput(output: string): boolean | undefined {
  if (output.includes('CHATERM_BACKUP_SAVED')) return true
  if (output.includes('CHATERM_BACKUP_NEW')) return false
  return undefined
}

/** Shell command that prints the POSIX checksum and size of a file. */
export function buildRemoteChecksumCommand(filePath: string): string {
  return `echo CHATERM_''SUM $(cksum < ${shellQuote(filePath)})`
}

export function parseRemoteChecksumOutput(output: string): string | undefined {
  const match = output.match(/CHATERM_SUM (\d+) (\d+)/)
  return match ? `${match[1]} ${match[2]}` : undefined
}

/** Shell command that restores the saved version, but only while the file is still exactly what the agent wrote. */
export function buildRemoteRevertCommand(filePath: string, backup: FileChangeBackup): string {
  const quoted = shellQuote(filePath)
  const saved = remoteBackupPath(backup.id)
  const restore = backup.existed ? `cp -p ${saved} ${quoted} && rm -f ${saved}` : `rm -f ${quoted}`
  return `if [ "$(echo $({ cksum < ${quoted}; } 2>/dev/null))" = ${shellQuote(backup.checksum)} ]; then if ${restore}; then echo CHATERM_REVERT_''OK; else echo CHATERM_REVERT_''FAILED; fi; else echo CHATERM_REVERT_''CONFLICT; fi`
}

/** A backup description is interpolated into shell commands, so only the exact shapes produced above are accepted. */
export function isRemoteBackup(backup: FileChangeBackup): boolean {
  return /^[0-9a-f-]{36}$/.test(backup.id) && /^\d+ \d+$/.test(backup.checksum)
}

export function parseRemoteRevertOutput(output: string): FileRevertOutcome {
  if (output.includes('CHATERM_REVERT_OK')) return 'ok'
  if (output.includes('CHATERM_REVERT_CONFLICT')) return 'conflict'
  return 'failed'
}

function checksumOf(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

/** Save the current version of a local file, then describe how to undo a write of `content` to it. */
export async function backupLocalFile(fullPath: string, content: string, backupDir: string, backupId: string): Promise<FileChangeBackup> {
  await fs.mkdir(backupDir, { recursive: true })
  let existed = true
  try {
    await fs.copyFile(fullPath, path.join(backupDir, backupId))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    existed = false
  }
  return { id: backupId, existed, checksum: checksumOf(content) }
}

/** Restore the saved version of a local file, but only while the file is still exactly what the agent wrote. */
export async function revertLocalFile(fullPath: string, backup: FileChangeBackup, backupDir: string): Promise<FileRevertOutcome> {
  const current = await fs.readFile(fullPath).catch(() => undefined)
  if (!current || checksumOf(current) !== backup.checksum) return 'conflict'
  try {
    if (backup.existed) {
      const saved = path.join(backupDir, backup.id)
      await fs.copyFile(saved, fullPath)
      await fs.rm(saved, { force: true })
    } else {
      await fs.rm(fullPath)
    }
    return 'ok'
  } catch {
    return 'failed'
  }
}
