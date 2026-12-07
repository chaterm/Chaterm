import { describe, expect, it } from 'vitest'
import { buildPastePreview, PASTE_PREVIEW_MAX_LINES, shouldConfirmPaste } from '../terminalPaste'

describe('shouldConfirmPaste', () => {
  const shell = { enabled: true, isAlternateScreen: false }

  it('asks for any text carrying a line break', () => {
    expect(shouldConfirmPaste('ls\nrm -rf tmp', shell)).toBe(true)
    expect(shouldConfirmPaste('ls\r\npwd', shell)).toBe(true)
    expect(shouldConfirmPaste('ls\rpwd', shell)).toBe(true)
    // A single command with a trailing break still runs on arrival.
    expect(shouldConfirmPaste('reboot\n', shell)).toBe(true)
  })

  it('lets single-line text through', () => {
    expect(shouldConfirmPaste('ls -la', shell)).toBe(false)
    expect(shouldConfirmPaste('', shell)).toBe(false)
  })

  it('stays out of the way when the setting is off', () => {
    expect(shouldConfirmPaste('a\nb', { enabled: false, isAlternateScreen: false })).toBe(false)
  })

  it('stays out of the way in full-screen programs', () => {
    expect(shouldConfirmPaste('a\nb', { enabled: true, isAlternateScreen: true })).toBe(false)
  })
})

describe('buildPastePreview', () => {
  it('counts lines across every line-ending style', () => {
    expect(buildPastePreview('a\nb\r\nc\rd')).toEqual({ preview: 'a\nb\nc\nd', lineCount: 4, truncated: false })
  })

  it('does not count a trailing line break as another line', () => {
    expect(buildPastePreview('reboot\n')).toEqual({ preview: 'reboot', lineCount: 1, truncated: false })
  })

  it('keeps single-line text as is', () => {
    expect(buildPastePreview('ls')).toEqual({ preview: 'ls', lineCount: 1, truncated: false })
  })

  it('truncates the preview but reports the full line count', () => {
    const text = Array.from({ length: PASTE_PREVIEW_MAX_LINES + 5 }, (_, i) => `line${i}`).join('\n')
    const result = buildPastePreview(text)

    expect(result.lineCount).toBe(PASTE_PREVIEW_MAX_LINES + 5)
    expect(result.truncated).toBe(true)
    expect(result.preview.split('\n')).toHaveLength(PASTE_PREVIEW_MAX_LINES)
    expect(result.preview.endsWith(`line${PASTE_PREVIEW_MAX_LINES - 1}`)).toBe(true)
  })
})
