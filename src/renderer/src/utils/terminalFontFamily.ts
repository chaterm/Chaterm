/**
 * The fallback chain behind every terminal font. Consolas comes before Courier New
 * because Windows has neither Menlo nor Monaco, so the first family present there
 * decides what a default install looks like.
 */
const FALLBACK_FAMILIES = ['Menlo', 'Monaco', 'Consolas', 'Courier New', 'Courier']

/** The default stack as it was stored before the setting held a single family name. */
const LEGACY_DEFAULT_STACK = 'Menlo, Monaco, "Courier New", Consolas, Courier, monospace'

/**
 * CJK families from the app's UI font stack (base.css). Monospace fonts carry no
 * CJK glyphs, so listing these before the generic keyword makes Chinese text in
 * the terminal use the same typeface as the rest of the UI.
 */
const CJK_FAMILIES = ['PingFang SC', 'Microsoft YaHei']

const cssQuote = (family: string): string =>
  /^[A-Za-z][A-Za-z0-9-]*$/.test(family) ? family : `"${family.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const withCjk = (families: string[]): string[] => [
  ...families,
  ...CJK_FAMILIES.filter((cjk) => !families.some((family) => family.toLowerCase() === cjk.toLowerCase()))
]

const buildStack = (families: string[], generic = 'monospace'): string => [...withCjk(families).map(cssQuote), generic].join(', ')

/** The stack to use when the user has expressed no font preference. */
export const DEFAULT_TERMINAL_FONT_STACK = buildStack(FALLBACK_FAMILIES)

/**
 * Turn a stored font setting into a CSS font-family list.
 *
 * - blank/invalid -> the default stack
 * - bare name -> that family first, then the fallback chain
 */
export const resolveTerminalFontFamily = (fontFamily: unknown): string => {
  const raw = typeof fontFamily === 'string' ? fontFamily.trim() : ''
  if (!raw || raw === LEGACY_DEFAULT_STACK) return DEFAULT_TERMINAL_FONT_STACK

  if (raw.includes(',')) {
    const families = raw
      .split(',')
      .map((part) =>
        part
          .trim()
          .replace(/^["']|["']$/g, '')
          .trim()
      )
      .filter(Boolean)
    if (!families.length) return DEFAULT_TERMINAL_FONT_STACK

    const last = families[families.length - 1]
    const generic = /^(monospace|ui-monospace)$/i.test(last) ? (families.pop() as string) : 'monospace'
    return buildStack(families, generic)
  }

  const primary = raw.replace(/^["']|["']$/g, '').trim()
  if (!primary) return DEFAULT_TERMINAL_FONT_STACK

  const rest = FALLBACK_FAMILIES.filter((family) => family.toLowerCase() !== primary.toLowerCase())
  return buildStack([primary, ...rest])
}
