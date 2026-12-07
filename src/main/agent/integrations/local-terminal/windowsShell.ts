import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'

// Windows resolves a bare program name against the working directory before PATH, so a
// file named like the shell in a project folder would run instead of the real shell.
// Everything here therefore deals in absolute paths only.

const system32 = (): string => path.win32.join(process.env.SYSTEMROOT || 'C:\\Windows', 'System32')

/** Absolute path of the system cmd.exe, the shell of last resort. */
export const windowsSystemCmd = (): string => path.win32.join(system32(), 'cmd.exe')

/**
 * Look a program up on PATH with where.exe. where.exe also lists matches in its current
 * directory, so it runs from System32 and is itself started by absolute path.
 */
export function findOnWindowsPath(command: string): string | null {
  try {
    const output = execFileSync(path.win32.join(system32(), 'where.exe'), [command], { cwd: system32(), encoding: 'utf8', stdio: 'pipe' })
    const firstPath = output.split(/\r?\n/)[0].trim()
    return firstPath && path.win32.isAbsolute(firstPath) && fs.existsSync(firstPath) ? firstPath : null
  } catch {
    return null
  }
}

/**
 * Turn a shell given by bare name into an absolute path. Falls back to the system
 * cmd.exe when the shell cannot be located, never to the bare name.
 */
export function toAbsoluteWindowsShell(shell: string, findExecutable: (commands: string[]) => string | null): string {
  if (path.win32.isAbsolute(shell)) return shell
  return findExecutable([path.win32.basename(shell)]) ?? windowsSystemCmd()
}
