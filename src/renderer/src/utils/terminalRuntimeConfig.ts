import type { UserConfig } from '@/services/userConfigStoreService'
import { resolveTerminalFontFamily } from '@/utils/terminalFontFamily'
import { resolveTerminalScheme } from '@/themes/terminalSchemes'
import type { TerminalThemeColors } from '../../../shared/themes/types'

export const TERMINAL_RUNTIME_CONFIG_CHANGED_EVENT = 'terminalRuntimeConfigChanged'

export type TerminalRuntimeConfig = Pick<
  UserConfig,
  | 'fontSize'
  | 'fontFamily'
  | 'scrollBack'
  | 'cursorStyle'
  | 'cursorBlink'
  | 'lineHeight'
  | 'middleMouseEvent'
  | 'rightMouseEvent'
  | 'terminalType'
  | 'terminalPadding'
  | 'contrastProtection'
  | 'terminalColorScheme'
  | 'customTerminalSchemes'
  | 'terminalStatusBar'
  | 'sessionLogAuto'
  | 'terminalNotification'
  | 'copyOnSelect'
  | 'multilinePasteConfirm'
>

const TERMINAL_RUNTIME_CONFIG_KEYS: Array<keyof TerminalRuntimeConfig> = [
  'fontSize',
  'fontFamily',
  'scrollBack',
  'cursorStyle',
  'cursorBlink',
  'lineHeight',
  'middleMouseEvent',
  'rightMouseEvent',
  'terminalType',
  'terminalPadding',
  'contrastProtection',
  'terminalColorScheme',
  'customTerminalSchemes',
  'terminalStatusBar',
  'sessionLogAuto',
  'terminalNotification',
  'copyOnSelect',
  'multilinePasteConfirm'
]

export const DEFAULT_TERMINAL_PADDING = 8
export const MAX_TERMINAL_PADDING = 24

// Padding in px between the terminal pane edge and the text.
export const resolveTerminalPadding = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_TERMINAL_PADDING
  return Math.min(MAX_TERMINAL_PADDING, Math.max(0, Math.round(value)))
}

// WCAG AA contrast for body text. xterm adjusts a cell's foreground until it
// reaches this ratio against the cell's background; 1 leaves colors untouched.
export const CONTRAST_PROTECTION_RATIO = 4.5

export const resolveMinimumContrastRatio = (contrastProtection: unknown): number => (contrastProtection === false ? 1 : CONTRAST_PROTECTION_RATIO)

type PartialTerminalRuntimeConfig = Partial<TerminalRuntimeConfig>

type TerminalOptionTarget = {
  options: {
    scrollback?: number
    fontSize?: number
    fontFamily?: string
    cursorStyle?: 'bar' | 'block' | 'underline'
    cursorBlink?: boolean
    lineHeight?: number
    minimumContrastRatio?: number
  }
}

export const pickTerminalRuntimeConfig = (
  config: Partial<UserConfig> | PartialTerminalRuntimeConfig | null | undefined
): PartialTerminalRuntimeConfig => {
  if (!config) return {}

  const picked: PartialTerminalRuntimeConfig = {}
  for (const key of TERMINAL_RUNTIME_CONFIG_KEYS) {
    const value = config[key]
    if (value !== undefined) {
      picked[key] = value as never
    }
  }
  return picked
}

export const diffTerminalRuntimeConfig = (
  previous: Partial<UserConfig> | null | undefined,
  next: Partial<UserConfig> | null | undefined
): PartialTerminalRuntimeConfig => {
  const changed: PartialTerminalRuntimeConfig = {}
  if (!next) return changed

  for (const key of TERMINAL_RUNTIME_CONFIG_KEYS) {
    const nextValue = next[key]
    if (nextValue !== undefined && previous?.[key] !== nextValue) {
      changed[key] = nextValue as never
    }
  }

  return changed
}

type TerminalAppearanceConfig = Pick<PartialTerminalRuntimeConfig, 'terminalPadding' | 'terminalColorScheme' | 'customTerminalSchemes'>

// Colors of the terminal color scheme the config selects, or null when it follows the app theme.
export const getTerminalSchemeColors = (config: TerminalAppearanceConfig | null | undefined): TerminalThemeColors | null =>
  resolveTerminalScheme(config?.terminalColorScheme, config?.customTerminalSchemes)?.colors ?? null

/**
 * Inline style for the element wrapping an xterm instance.
 * `background` is the background of the terminal's current theme. The wrapper
 * takes the same color so the padding around the text matches the terminal:
 * the WebGL renderer paints the theme background only inside the cell grid,
 * and it can differ from the app background (white against light grey in the
 * light theme, or any color with a terminal color scheme).
 * With a background image (`overImage`) the color is marked important, because
 * the stylesheets force terminal wrappers transparent in that mode and the
 * translucent theme background has to win over them.
 */
export const buildTerminalContainerStyle = (
  config: TerminalAppearanceConfig | null | undefined,
  background?: string,
  overImage = false
): Record<string, string> => {
  const style: Record<string, string> = { padding: `${resolveTerminalPadding(config?.terminalPadding)}px` }
  if (background) {
    style.backgroundColor = overImage ? `${background} !important` : background
  }
  return style
}

export const hasTerminalRuntimeConfig = (config: PartialTerminalRuntimeConfig): boolean => Object.keys(config).length > 0

export const applyTerminalRuntimeConfig = (
  terminal: TerminalOptionTarget | null | undefined,
  config: PartialTerminalRuntimeConfig
): { requiresResize: boolean } => {
  if (!terminal) {
    return { requiresResize: false }
  }

  let requiresResize = false

  if (typeof config.scrollBack === 'number') {
    terminal.options.scrollback = config.scrollBack
  }
  if (typeof config.fontSize === 'number') {
    terminal.options.fontSize = config.fontSize
    requiresResize = true
  }
  if (typeof config.fontFamily === 'string' && config.fontFamily.length > 0) {
    terminal.options.fontFamily = resolveTerminalFontFamily(config.fontFamily)
    requiresResize = true
  }
  if (config.cursorStyle) {
    terminal.options.cursorStyle = config.cursorStyle
  }
  if (typeof config.cursorBlink === 'boolean') {
    terminal.options.cursorBlink = config.cursorBlink
  }
  if (typeof config.lineHeight === 'number' && Number.isFinite(config.lineHeight)) {
    terminal.options.lineHeight = config.lineHeight
    requiresResize = true
  }
  if (typeof config.contrastProtection === 'boolean') {
    terminal.options.minimumContrastRatio = resolveMinimumContrastRatio(config.contrastProtection)
  }
  // The padding itself is applied by the component's container style; the
  // terminal only needs to be refitted to the new inner size.
  if (typeof config.terminalPadding === 'number') {
    requiresResize = true
  }

  return { requiresResize }
}
