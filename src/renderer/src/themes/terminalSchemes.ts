// Terminal color schemes that can be chosen independently of the app theme.
import { THEME_PRESETS } from '../../../shared/themes/presets'
import { hexToRgb, mix, rgbToHex } from '../../../shared/themes/colorUtils'
import type { Appearance, TerminalThemeColors } from '../../../shared/themes/types'

export interface TerminalScheme {
  id: string
  name: string
  colors: TerminalThemeColors
}

// A scheme imported by the user, stored in the user config.
export type CustomTerminalScheme = TerminalScheme

const SOLARIZED_ANSI = {
  black: '#073642',
  red: '#dc322f',
  green: '#859900',
  yellow: '#b58900',
  blue: '#268bd2',
  magenta: '#d33682',
  cyan: '#2aa198',
  white: '#eee8d5',
  brightBlack: '#002b36',
  brightRed: '#cb4b16',
  brightGreen: '#586e75',
  brightYellow: '#657b83',
  brightBlue: '#839496',
  brightMagenta: '#6c71c4',
  brightCyan: '#93a1a1',
  brightWhite: '#fdf6e3'
}

const EXTRA_SCHEMES: TerminalScheme[] = [
  {
    id: 'solarized-dark',
    name: 'Solarized Dark',
    colors: {
      background: '#002b36',
      foreground: '#839496',
      cursor: '#839496',
      cursorAccent: '#002b36',
      selectionBackground: '#073642',
      ...SOLARIZED_ANSI
    }
  },
  {
    id: 'solarized-light',
    name: 'Solarized Light',
    colors: {
      background: '#fdf6e3',
      foreground: '#657b83',
      cursor: '#657b83',
      cursorAccent: '#fdf6e3',
      selectionBackground: '#eee8d5',
      ...SOLARIZED_ANSI
    }
  },
  {
    id: 'one-dark',
    name: 'One Dark',
    colors: {
      background: '#282c34',
      foreground: '#abb2bf',
      cursor: '#528bff',
      cursorAccent: '#282c34',
      selectionBackground: '#3e4451',
      black: '#3f4451',
      red: '#e06c75',
      green: '#98c379',
      yellow: '#e5c07b',
      blue: '#61afef',
      magenta: '#c678dd',
      cyan: '#56b6c2',
      white: '#abb2bf',
      brightBlack: '#5c6370',
      brightRed: '#e06c75',
      brightGreen: '#98c379',
      brightYellow: '#e5c07b',
      brightBlue: '#61afef',
      brightMagenta: '#c678dd',
      brightCyan: '#56b6c2',
      brightWhite: '#ffffff'
    }
  }
]

// Every app theme's terminal palette is offered as a scheme too, so a user can
// keep, say, the light app theme with the Dracula terminal.
export const BUILTIN_TERMINAL_SCHEMES: TerminalScheme[] = [
  ...Object.values(THEME_PRESETS).map((preset) => ({ id: preset.id, name: preset.name, colors: preset.terminalTheme })),
  ...EXTRA_SCHEMES
]

/**
 * Look up a scheme by id among the built-in and imported schemes.
 * Returns null for an empty or unknown id, which means "follow the app theme".
 */
export function resolveTerminalScheme(id: string | undefined | null, custom?: CustomTerminalScheme[] | null): TerminalScheme | null {
  if (!id) return null
  return BUILTIN_TERMINAL_SCHEMES.find((scheme) => scheme.id === id) ?? custom?.find((scheme) => scheme.id === id) ?? null
}

// Whether a scheme reads as dark or light, from the relative luminance of its background.
export function getSchemeAppearance(colors: TerminalThemeColors): Appearance {
  const { r, g, b } = hexToRgb(colors.background)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128 ? 'dark' : 'light'
}

const ITERM_ANSI_KEYS: Array<keyof TerminalThemeColors> = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite'
]

/**
 * Parse an iTerm2 `.itermcolors` file (an XML property list) into terminal colors.
 * Color components are read as sRGB; the file's "Color Space" entry is ignored.
 * Throws when the file is not a property list or lacks the background, the
 * foreground or any of the 16 ANSI colors.
 */
export function parseItermColors(xml: string): TerminalThemeColors {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const root = doc.querySelector('plist > dict')
  if (!root || doc.querySelector('parsererror')) {
    throw new Error('Not an iTerm2 color scheme file')
  }

  // A plist dict is a flat run of <key> elements, each followed by its value.
  const readDict = (dict: Element): Map<string, Element> => {
    const entries = new Map<string, Element>()
    const children = Array.from(dict.children)
    for (let i = 0; i + 1 < children.length; i += 2) {
      if (children[i].tagName === 'key') {
        entries.set(children[i].textContent ?? '', children[i + 1])
      }
    }
    return entries
  }

  const entries = readDict(root)
  const readColor = (name: string): string | undefined => {
    const dict = entries.get(name)
    if (!dict || dict.tagName !== 'dict') return undefined
    const components = readDict(dict)
    const channel = (key: string) => Number(components.get(key)?.textContent) * 255
    const rgb = { r: channel('Red Component'), g: channel('Green Component'), b: channel('Blue Component') }
    if (!Number.isFinite(rgb.r) || !Number.isFinite(rgb.g) || !Number.isFinite(rgb.b)) return undefined
    return rgbToHex(rgb)
  }
  const requireColor = (name: string): string => {
    const color = readColor(name)
    if (!color) throw new Error(`Missing color: ${name}`)
    return color
  }

  const background = requireColor('Background Color')
  const foreground = requireColor('Foreground Color')
  const colors = {
    background,
    foreground,
    cursor: readColor('Cursor Color') ?? foreground,
    cursorAccent: readColor('Cursor Text Color') ?? background,
    selectionBackground: readColor('Selection Color') ?? mix(background, foreground, 0.3)
  } as TerminalThemeColors
  ITERM_ANSI_KEYS.forEach((key, index) => {
    colors[key] = requireColor(`Ansi ${index} Color`)
  })
  return colors
}
