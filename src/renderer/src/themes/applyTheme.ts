// src/renderer/src/themes/applyTheme.ts
import { shallowRef } from 'vue'
import { BOOT_THEME_STORAGE_KEY, type ThemePreset, type UiTokens } from '../../../shared/themes/types'
import { THEME_PRESETS } from '../../../shared/themes/presets'
import { hexToRgb, mix, rgba } from '../../../shared/themes/colorUtils'

// Only the large-surface background tokens become semi-transparent under
// has-custom-bg. Text/border/scrollbar/modal/dropdown tokens stay fully
// opaque so content remains readable over the image.
const TRANSLUCENT_BG_KEYS = [
  '--bg-color',
  '--bg-color-secondary',
  '--bg-color-tertiary',
  '--bg-color-quaternary',
  '--bg-color-quinary',
  '--command-output-bg'
] as const

function isHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

function toTranslucent(hex: string): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, var(--custom-opacity, 0.8))`
}

// Border and muted-text tokens are tuned for solid surfaces: dark themes use
// near-black borders and light themes near-white ones, which both show up as
// wrong-colored seams over a photo, and muted text fades into the image.
// Under has-custom-bg, borders are derived from the text color with a low
// alpha so they contrast with whatever shows through, and muted text is pulled
// toward the primary text color.
const CUSTOM_BG_BORDER_ALPHA: Record<string, number> = {
  '--border-color': 0.12,
  '--splitter-color': 0.06,
  '--border-color-light': 0.2,
  '--select-border': 0.2,
  '--card-border': 0.2
}
const CUSTOM_BG_TEXT_MIX: Record<string, number> = {
  '--text-color-tertiary': 0.35,
  '--text-color-quaternary': 0.45
}

function customBgTokenValue(cssVar: string, value: string, tokens: UiTokens): string {
  const text = tokens['--text-color']
  const bg = tokens['--bg-color']
  if (!isHex(value) || !isHex(text) || !isHex(bg)) return value
  if (cssVar in CUSTOM_BG_BORDER_ALPHA) return rgba(text, CUSTOM_BG_BORDER_ALPHA[cssVar])
  if (cssVar in CUSTOM_BG_TEXT_MIX) return mix(text, bg, CUSTOM_BG_TEXT_MIX[cssVar])
  return value
}

// The applied preset. Ant Design derives its palette in JS, so it cannot read
// the CSS variables and needs the concrete colors (see App.vue).
export const activeThemePreset = shallowRef(THEME_PRESETS.dark)

export function isCustomBgActive(): boolean {
  return typeof document !== 'undefined' && document.body?.classList.contains('has-custom-bg') === true
}

/**
 * Apply a resolved theme preset to the document.
 *
 * Responsibilities:
 * - Keep the legacy `theme-dark` / `theme-light` class on <html> for existing
 *   less variable branches and transparent-background logic.
 * - Set `data-theme-id` on <html> so future CSS can opt into per-theme tweaks.
 * - Write each uiTokens entry as a CSS custom property on <html>.
 * - When `hasCustomBg` is true, rewrite large-surface backgrounds as
 *   rgba(..., var(--custom-opacity, 0.8)) so the background image shows through
 *   while the theme's identity (its color) is preserved. We also mirror the
 *   variables onto <body> so they override the `body.has-custom-bg.theme-*`
 *   selectors that previously hard-coded two fixed palettes.
 */
export function applyThemeToDocument(preset: ThemePreset, hasCustomBg: boolean = isCustomBgActive()): void {
  const root = document.documentElement
  root.className = `theme-${preset.appearance}`
  root.dataset.themeId = preset.id
  activeThemePreset.value = preset
  // The boot script in index.html paints <html> with the cached color until
  // the theme is applied; from here on body's var(--bg-color) owns it.
  root.style.removeProperty('background-color')
  localStorage.setItem(BOOT_THEME_STORAGE_KEY, JSON.stringify({ appearance: preset.appearance, background: preset.uiTokens['--bg-color'] }))

  const translucentSet = new Set<string>(TRANSLUCENT_BG_KEYS)

  // Clear any previous body-level overrides so switching away from custom-bg
  // does not leave stale translucent values behind.
  const body = document.body
  if (body) {
    for (const key of TRANSLUCENT_BG_KEYS) {
      body.style.removeProperty(key)
    }
  }

  for (const [cssVar, value] of Object.entries(preset.uiTokens)) {
    const shouldTranslucent = hasCustomBg && translucentSet.has(cssVar) && isHex(value)
    const finalValue = shouldTranslucent ? toTranslucent(value) : hasCustomBg ? customBgTokenValue(cssVar, value, preset.uiTokens) : value
    root.style.setProperty(cssVar, finalValue)
    // Mirror the translucent ones onto <body> too — the body.has-custom-bg
    // selector in theme.less lives on <body>, so body-level inline styles are
    // required to win when that branch is active.
    if (shouldTranslucent && body) {
      body.style.setProperty(cssVar, finalValue)
    }
  }
}
