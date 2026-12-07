import { describe, it, expect, beforeEach } from 'vitest'
import { applyThemeToDocument, activeThemePreset } from '../applyTheme'
import { THEME_PRESETS } from '../../../../shared/themes/presets'
import { BOOT_THEME_STORAGE_KEY } from '../../../../shared/themes/types'

describe('applyThemeToDocument', () => {
  beforeEach(() => {
    document.documentElement.className = ''
    document.documentElement.removeAttribute('data-theme-id')
    document.documentElement.style.cssText = ''
    document.body.className = ''
    document.body.style.cssText = ''
  })

  it('sets appearance class and data-theme-id', () => {
    applyThemeToDocument(THEME_PRESETS['kanagawa-wave'])
    expect(document.documentElement.className).toBe('theme-dark')
    expect(document.documentElement.dataset.themeId).toBe('kanagawa-wave')
  })

  it('exposes the applied preset', () => {
    applyThemeToDocument(THEME_PRESETS['hacker-green'])
    expect(activeThemePreset.value).toBe(THEME_PRESETS['hacker-green'])
  })

  it('caches the applied theme for the next startup and releases the boot background', () => {
    document.documentElement.style.backgroundColor = '#141414'
    applyThemeToDocument(THEME_PRESETS['flexoki-light'])
    expect(JSON.parse(localStorage.getItem(BOOT_THEME_STORAGE_KEY) as string)).toEqual({ appearance: 'light', background: '#f7efdf' })
    expect(document.documentElement.style.backgroundColor).toBe('')
  })

  it('writes uiTokens as CSS variables', () => {
    applyThemeToDocument(THEME_PRESETS['flexoki-light'])
    expect(document.documentElement.style.getPropertyValue('--bg-color')).toBe('#f7efdf')
    expect(document.documentElement.style.getPropertyValue('--text-color')).toBe('#372e25')
  })

  it('rewrites large-surface backgrounds as rgba when hasCustomBg is true', () => {
    applyThemeToDocument(THEME_PRESETS['flexoki-light'], true)
    const bg = document.documentElement.style.getPropertyValue('--bg-color')
    expect(bg).toMatch(/^rgba\(\d+, \d+, \d+, var\(--custom-opacity, 0\.8\)\)$/)
    // text stays opaque so content remains readable over the background image
    expect(document.documentElement.style.getPropertyValue('--text-color')).toMatch(/^#[0-9a-fA-F]{6}$/)
  })

  it('derives borders from the text color and lifts muted text when hasCustomBg is true', () => {
    applyThemeToDocument(THEME_PRESETS.dark, true)
    const style = document.documentElement.style
    expect(style.getPropertyValue('--border-color')).toBe('rgba(224, 224, 224, 0.12)')
    expect(style.getPropertyValue('--splitter-color')).toBe('rgba(224, 224, 224, 0.06)')
    expect(style.getPropertyValue('--border-color-light')).toBe('rgba(224, 224, 224, 0.2)')
    expect(style.getPropertyValue('--text-color-tertiary')).toBe('#999999')
    expect(style.getPropertyValue('--text-color-quaternary')).toBe('#848484')
  })

  it('keeps preset borders and muted text without a custom background', () => {
    applyThemeToDocument(THEME_PRESETS.light, false)
    expect(document.documentElement.style.getPropertyValue('--border-color')).toBe('#e2e8f0')
    expect(document.documentElement.style.getPropertyValue('--text-color-tertiary')).toBe('#94a3b8')
  })

  it('leaves non-hex border tokens untouched when hasCustomBg is true', () => {
    const preset = THEME_PRESETS.dark
    applyThemeToDocument({ ...preset, uiTokens: { ...preset.uiTokens, '--border-color': 'transparent' } }, true)
    expect(document.documentElement.style.getPropertyValue('--border-color')).toBe('transparent')
  })

  it('mirrors translucent bg vars onto <body> so body.has-custom-bg selectors do not win', () => {
    applyThemeToDocument(THEME_PRESETS['kanagawa-wave'], true)
    const bodyBg = document.body.style.getPropertyValue('--bg-color')
    expect(bodyBg).toMatch(/^rgba\(\d+, \d+, \d+, var\(--custom-opacity, 0\.8\)\)$/)
    // text tokens are NOT mirrored onto body
    expect(document.body.style.getPropertyValue('--text-color')).toBe('')
  })

  it('clears previous body-level translucent overrides when hasCustomBg flips back to false', () => {
    applyThemeToDocument(THEME_PRESETS['kanagawa-wave'], true)
    expect(document.body.style.getPropertyValue('--bg-color')).not.toBe('')
    applyThemeToDocument(THEME_PRESETS['kanagawa-wave'], false)
    expect(document.body.style.getPropertyValue('--bg-color')).toBe('')
    // root value returns to the plain hex
    expect(document.documentElement.style.getPropertyValue('--bg-color')).toMatch(/^#[0-9a-fA-F]{6}$/)
  })

  it('reads has-custom-bg off body when hasCustomBg arg omitted', () => {
    document.body.classList.add('has-custom-bg')
    applyThemeToDocument(THEME_PRESETS['flexoki-light'])
    expect(document.documentElement.style.getPropertyValue('--bg-color')).toMatch(/^rgba\(/)
  })
})
