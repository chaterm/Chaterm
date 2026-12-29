import { once } from 'node:events'
import { accessSync, constants, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { LocalTerminalManager } from '../index'
import { InteractionDetector } from '../../../services/interaction-detector'

// npm can unpack the macOS prebuild without the executable bit on spawn-helper.
function hasUnixPty(): boolean {
  if (process.platform === 'win32') return false
  if (process.platform !== 'darwin') return true
  const root = dirname(createRequire(import.meta.url).resolve('node-pty/package.json'))
  const helper = ['build/Release', 'build/Debug', 'prebuilds/darwin-' + process.arch]
    .map((dir) => join(root, dir, 'spawn-helper'))
    .find((file) => existsSync(file))
  if (!helper) return false
  try {
    accessSync(helper, constants.X_OK)
    return true
  } catch {
    return false
  }
}

describe.runIf(hasUnixPty())('local command with a real Unix PTY', () => {
  it.each(['echo', '-echo'])('reads a password from /dev/tty under stty %s', async (mode) => {
    const manager = LocalTerminalManager.getInstance()
    const terminal = await manager.createTerminal('/bin/sh')
    // Require a real controlling terminal. No sudo or system credentials involved.
    const command =
      'test -t 0 || exit 42; stty ' +
      mode +
      '; printf "[sudo] password for fixture: "; IFS= read -r value </dev/tty; test -n "$value" && printf "\\ndone\\n"'
    const proc = manager.runCommand(terminal, command, undefined, { mode: 'auto' })
    const detector = new InteractionDetector(command, 'pty-test')
    const chunks: string[] = []
    const secret = 'fictitious.Value-935'
    const timeout = setTimeout(() => proc.kill('SIGKILL'), 4000)
    detector.once('interaction-needed', (request) => {
      void proc.sendInput(secret + '\n', request.interactionType)
    })
    proc.on('line', (chunk) => {
      chunks.push(chunk)
      detector.onOutput(chunk)
    })
    try {
      const [result] = await once(proc, 'completed')
      expect(result.code).toBe(0)
      expect(result.output).toBe(chunks.join(''))
      expect(result.output).toContain('done')
      expect(result.output).not.toContain(secret)
      expect(result.output.includes('***')).toBe(mode === 'echo')
    } finally {
      clearTimeout(timeout)
      detector.dispose()
      manager.closeTerminal(terminal.id)
    }
  })
})
