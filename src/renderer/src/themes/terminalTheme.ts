// src/renderer/src/themes/terminalTheme.ts
import { resolveThemePreset } from '../../../shared/themes/resolve'
import type { Appearance, TerminalThemeColors, ThemeId } from '../../../shared/themes/types'
import { getSystemTheme } from '@/utils/themeUtils'

export interface BackgroundConfig {
  hasCustomBg: boolean
  // Colors of the user's terminal color scheme; when set they replace the app theme's terminal palette.
  scheme?: TerminalThemeColors | null
  // Alpha of the terminal surface over the image; the user's background opacity.
  opacity?: number
}

/**
 * Resolve the xterm.js theme object for the current user theme.
 *
 * Background handling:
 * - When a custom background image is active, return the theme background
 *   at the given opacity (0.75 by default), so the terminal gets the same
 *   translucent surface as the other panels. It is written as rgba() because
 *   xterm only parses alpha from rgba() and #rrggbbaa.
 * - Otherwise use the preset background as-is.
 */
export function getResolvedTerminalTheme(userTheme: ThemeId, background?: BackgroundConfig, system?: Appearance) {
  const sys: Appearance = system ?? (getSystemTheme() as Appearance)
  const preset = resolveThemePreset(userTheme, sys)
  const colors = background?.scheme ?? preset.terminalTheme
  const theme = { ...colors }

  if (background?.hasCustomBg) {
    theme.background = hexToRgba(colors.background, background.opacity ?? 0.75)
  }

  return theme
}

/**
 * The same rgba() color with its alpha set to 0; other color formats are returned unchanged.
 * Used for the xterm background over a background image: the canvas stays clear
 * while xterm still knows the background's hue for contrast calculations, and
 * the element around the terminal paints the translucent color instead, so it
 * also covers the padding.
 */
export function withZeroAlpha(color: string): string {
  return color.replace(/^rgba\(([^)]*),[^,)]*\)$/, 'rgba($1, 0)')
}

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const r = parseInt(m[1].slice(0, 2), 16)
  const g = parseInt(m[1].slice(2, 4), 16)
  const b = parseInt(m[1].slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
