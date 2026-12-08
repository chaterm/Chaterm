import { describe, expect, it } from 'vitest'
import { DEFAULT_TERMINAL_FONT_STACK, resolveTerminalFontFamily } from '../terminalFontFamily'

const LEGACY_DEFAULT = 'Menlo, Monaco, "Courier New", Consolas, Courier, monospace'
const CJK = '"PingFang SC", "Microsoft YaHei"'
const DEFAULT_STACK = `Menlo, Monaco, Consolas, "Courier New", Courier, ${CJK}, monospace`

describe('resolveTerminalFontFamily', () => {
  it('uses the legacy chain plus the UI CJK fonts as the no-preference default', () => {
    expect(DEFAULT_TERMINAL_FONT_STACK).toBe(DEFAULT_STACK)
  })

  it('always ends in the generic monospace keyword', () => {
    const cases = ['Monaco', 'Menlo', 'My Local Mono', '', '   ', undefined, null, 42]
    for (const value of cases) {
      expect(resolveTerminalFontFamily(value).endsWith('monospace')).toBe(true)
    }
  })

  it('resolves the stored Menlo default to the default stack', () => {
    expect(resolveTerminalFontFamily('Menlo')).toBe(DEFAULT_STACK)
  })

  it('prefers Consolas over Courier New where Menlo and Monaco are missing (Windows)', () => {
    const families = DEFAULT_TERMINAL_FONT_STACK.split(', ')
    expect(families.indexOf('Consolas')).toBeLessThan(families.indexOf('"Courier New"'))
  })

  it('resolves the legacy stored default stack to the current default stack', () => {
    expect(resolveTerminalFontFamily(LEGACY_DEFAULT)).toBe(DEFAULT_STACK)
  })

  it('keeps a bare family first, then appends the fallback chain', () => {
    expect(resolveTerminalFontFamily('Monaco')).toBe(`Monaco, Menlo, Consolas, "Courier New", Courier, ${CJK}, monospace`)
  })

  it('falls back to the default stack when the value is blank or not a string', () => {
    expect(resolveTerminalFontFamily('')).toBe(DEFAULT_TERMINAL_FONT_STACK)
    expect(resolveTerminalFontFamily('   ')).toBe(DEFAULT_TERMINAL_FONT_STACK)
    expect(resolveTerminalFontFamily(undefined)).toBe(DEFAULT_TERMINAL_FONT_STACK)
    expect(resolveTerminalFontFamily(null)).toBe(DEFAULT_TERMINAL_FONT_STACK)
  })

  it('quotes families that need it and leaves simple names bare', () => {
    expect(resolveTerminalFontFamily('Intel One Mono')).toBe(`"Intel One Mono", Menlo, Monaco, Consolas, "Courier New", Courier, ${CJK}, monospace`)
    expect(resolveTerminalFontFamily('Monaco').startsWith('Monaco,')).toBe(true)
  })

  it('keeps a custom installed font first so the user choice wins', () => {
    expect(resolveTerminalFontFamily('My Local Mono').startsWith('"My Local Mono",')).toBe(true)
  })

  it('does not repeat the chosen family inside the fallback chain', () => {
    expect(resolveTerminalFontFamily('Consolas').match(/Consolas/g)).toHaveLength(1)
  })

  it('inserts the CJK fonts before the generic family of a comma-separated stack', () => {
    const legacy = 'Monaco, "Courier New", Consolas, Courier, monospace'
    expect(resolveTerminalFontFamily(legacy)).toBe(`Monaco, "Courier New", Consolas, Courier, ${CJK}, monospace`)
  })

  it('appends the CJK fonts and monospace to a stack that lacks a generic family', () => {
    expect(resolveTerminalFontFamily('Monaco, Consolas')).toBe(`Monaco, Consolas, ${CJK}, monospace`)
  })

  it('keeps ui-monospace as the trailing generic family', () => {
    expect(resolveTerminalFontFamily('Monaco, ui-monospace')).toBe(`Monaco, ${CJK}, ui-monospace`)
  })

  it('does not repeat a CJK font the user already listed', () => {
    const css = resolveTerminalFontFamily('Monaco, PingFang SC, monospace')
    expect(css).toBe(`Monaco, ${CJK}, monospace`)
    expect(css.match(/PingFang SC/g)).toHaveLength(1)
  })

  it('round-trips the legacy stored stacks without losing their families', () => {
    const stacks = [
      'Monaco, "Courier New", Consolas, Courier, monospace',
      '"MesloLGS NF", "MesloLGS NF", "Courier New", Courier, monospace',
      '"DejaVu Sans Mono", "Bitstream Vera Sans Mono", Monaco, "Courier New", Courier, monospace'
    ]
    for (const stack of stacks) {
      expect(resolveTerminalFontFamily(stack)).toBe(stack.replace(/, monospace$/, `, ${CJK}, monospace`))
    }
  })

  it('falls back when a stack has no usable families', () => {
    expect(resolveTerminalFontFamily(',,,')).toBe(DEFAULT_TERMINAL_FONT_STACK)
  })

  describe('escaping', () => {
    // Every opening quote must reach a real closing quote, otherwise the rest
    // of the stack is swallowed into an unterminated string.
    const quotesBalanced = (css: string): boolean => {
      let i = 0
      while (i < css.length) {
        if (css[i] !== '"') {
          i++
          continue
        }
        i++
        let closed = false
        while (i < css.length) {
          if (css[i] === '\\') {
            i += 2
            continue
          }
          if (css[i] === '"') {
            i++
            closed = true
            break
          }
          i++
        }
        if (!closed) return false
      }
      return true
    }

    const hostile = [
      'My\\',
      'a\\"',
      'x\\\\',
      'Font", monospace; color: red; x: "y',
      'a", b',
      'evil", monospace} body{display:none',
      'a"b',
      'C:\\Windows\\Fonts\\my',
      '\\',
      'Fira\\Code'
    ]

    it('escapes backslashes so a trailing one cannot escape the closing quote', () => {
      expect(resolveTerminalFontFamily('My\\')).toBe(`"My\\\\", Menlo, Monaco, Consolas, "Courier New", Courier, ${CJK}, monospace`)
    })

    it('keeps quotes balanced and the fallback chain intact for hostile names', () => {
      for (const name of hostile) {
        const css = resolveTerminalFontFamily(name)
        expect(quotesBalanced(css)).toBe(true)
        expect(css.endsWith('monospace')).toBe(true)
      }
    })

    it('never leaves CSS syntax characters outside a quoted family', () => {
      for (const name of hostile) {
        const outsideQuotes = resolveTerminalFontFamily(name).replace(/"(?:[^"\\]|\\.)*"/g, '')
        expect(outsideQuotes).not.toMatch(/[;{}]/)
      }
    })
  })
})
