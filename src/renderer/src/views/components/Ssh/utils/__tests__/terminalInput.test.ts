import { describe, expect, it } from 'vitest'
import {
  buildLineReplacement,
  preparePasteData,
  recheckSftpAvailable,
  resolveAliasExpansion,
  shouldSuppressCtrlVAfterNativePaste
} from '../terminalInput'

describe('terminalInput helpers', () => {
  describe('shouldSuppressCtrlVAfterNativePaste', () => {
    it('suppresses Ctrl+V immediately after a native paste event', () => {
      expect(shouldSuppressCtrlVAfterNativePaste(1000, 1100)).toBe(true)
    })

    it('does not suppress Ctrl+V after the debounce window', () => {
      expect(shouldSuppressCtrlVAfterNativePaste(1000, 1300)).toBe(false)
    })

    it('does not suppress Ctrl+V when no native paste has happened', () => {
      expect(shouldSuppressCtrlVAfterNativePaste(0, 100)).toBe(false)
    })
  })

  describe('preparePasteData', () => {
    it('turns every line break into a carriage return', () => {
      expect(preparePasteData('a\r\nb\nc', false)).toBe('a\rb\rc')
    })

    it('wraps the text in bracketed-paste markers when the program asked for them', () => {
      expect(preparePasteData('  if x:\n    y()', true)).toBe('\x1b[200~  if x:\r    y()\x1b[201~')
    })

    it('leaves single-line text untouched outside bracketed-paste mode', () => {
      expect(preparePasteData('ls -la', false)).toBe('ls -la')
    })
  })

  describe('buildLineReplacement', () => {
    it('erases the typed line and types the replacement when the cursor is at the end', () => {
      expect(buildLineReplacement('ll', 'll', 'ls -la')).toBe('\x7f\x7fls -la')
    })

    it('moves the cursor to the end first so the text after it is erased too', () => {
      expect(buildLineReplacement('gst', 'g', 'git status')).toBe('\x1b[C\x1b[C\x7f\x7f\x7fgit status')
    })

    it('sends no cursor movement when the recorded cursor text is longer than the line', () => {
      expect(buildLineReplacement('ll', 'll -a', 'ls -la')).toBe('\x7f\x7fls -la')
    })
  })

  describe('resolveAliasExpansion', () => {
    it('returns the aliased command when global alias is enabled', () => {
      const result = resolveAliasExpansion('srdproxy', 1, (name) => (name === 'srdproxy' ? 'export http_proxy=1' : null))
      expect(result).toBe('export http_proxy=1')
    })

    it('returns null when alias is disabled', () => {
      const result = resolveAliasExpansion('srdproxy', 2, () => 'export http_proxy=1')
      expect(result).toBeNull()
    })

    it('returns null when the command is not an alias', () => {
      const result = resolveAliasExpansion('ls', 1, () => null)
      expect(result).toBeNull()
    })

    it('returns null when the alias resolves to the same command', () => {
      const result = resolveAliasExpansion('ls', 1, () => 'ls')
      expect(result).toBeNull()
    })
  })

  describe('recheckSftpAvailable', () => {
    it('returns true once SFTP has become available', async () => {
      await expect(recheckSftpAvailable(async () => true)).resolves.toBe(true)
    })

    it('returns false while SFTP is still unavailable', async () => {
      await expect(recheckSftpAvailable(async () => false)).resolves.toBe(false)
    })

    it('returns false when the check fails', async () => {
      await expect(recheckSftpAvailable(async () => Promise.reject(new Error('ipc failed')))).resolves.toBe(false)
    })
  })
})
