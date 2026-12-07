import { describe, expect, it } from 'vitest'
import {
  applyTerminalRuntimeConfig,
  buildTerminalContainerStyle,
  CONTRAST_PROTECTION_RATIO,
  diffTerminalRuntimeConfig,
  getTerminalSchemeColors,
  resolveMinimumContrastRatio,
  resolveTerminalPadding
} from '../terminalRuntimeConfig'
import { decorateTabWithColorTag } from '../tabColorTag'
import { THEME_PRESETS } from '../../../../shared/themes/presets'

describe('terminal padding', () => {
  it('defaults to 8px when unset or not a number', () => {
    expect(resolveTerminalPadding(undefined)).toBe(8)
    expect(resolveTerminalPadding(null)).toBe(8)
    expect(resolveTerminalPadding('12')).toBe(8)
    expect(resolveTerminalPadding(Number.NaN)).toBe(8)
  })

  it('keeps values in range and clamps the rest to 0..24', () => {
    expect(resolveTerminalPadding(0)).toBe(0)
    expect(resolveTerminalPadding(12)).toBe(12)
    expect(resolveTerminalPadding(10.6)).toBe(11)
    expect(resolveTerminalPadding(-4)).toBe(0)
    expect(resolveTerminalPadding(200)).toBe(24)
  })

  it('asks for a refit when the padding changes', () => {
    const terminal = { options: {} }

    expect(applyTerminalRuntimeConfig(terminal, { terminalPadding: 12 })).toEqual({ requiresResize: true })
    expect(terminal.options).toEqual({})
  })
})

describe('contrast protection', () => {
  it('is on unless explicitly disabled', () => {
    expect(resolveMinimumContrastRatio(undefined)).toBe(CONTRAST_PROTECTION_RATIO)
    expect(resolveMinimumContrastRatio(true)).toBe(CONTRAST_PROTECTION_RATIO)
    expect(resolveMinimumContrastRatio(false)).toBe(1)
  })

  it('updates the xterm option without a refit when toggled', () => {
    const terminal = { options: {} as { minimumContrastRatio?: number } }

    expect(applyTerminalRuntimeConfig(terminal, { contrastProtection: false })).toEqual({ requiresResize: false })
    expect(terminal.options.minimumContrastRatio).toBe(1)

    applyTerminalRuntimeConfig(terminal, { contrastProtection: true })
    expect(terminal.options.minimumContrastRatio).toBe(CONTRAST_PROTECTION_RATIO)
  })
})

describe('terminal color scheme config', () => {
  const custom = [{ id: 'custom-1', name: 'Mine', colors: { ...THEME_PRESETS.dark.terminalTheme, background: '#101820' } }]

  it('reports appearance settings as runtime changes', () => {
    const changed = diffTerminalRuntimeConfig(
      { terminalPadding: 8, contrastProtection: true, terminalColorScheme: '', customTerminalSchemes: [] },
      { terminalPadding: 8, contrastProtection: false, terminalColorScheme: 'custom-1', customTerminalSchemes: custom }
    )

    expect(changed).toEqual({ contrastProtection: false, terminalColorScheme: 'custom-1', customTerminalSchemes: custom })
  })

  it('returns no scheme colors when following the app theme', () => {
    expect(getTerminalSchemeColors(null)).toBeNull()
    expect(getTerminalSchemeColors({})).toBeNull()
    expect(getTerminalSchemeColors({ terminalColorScheme: '' })).toBeNull()
    expect(getTerminalSchemeColors({ terminalColorScheme: 'removed-scheme' })).toBeNull()
  })

  it('returns the colors of a built-in or imported scheme', () => {
    expect(getTerminalSchemeColors({ terminalColorScheme: 'one-dark' })?.background).toBe('#282c34')
    expect(getTerminalSchemeColors({ terminalColorScheme: 'custom-1', customTerminalSchemes: custom })?.background).toBe('#101820')
  })

  it('builds the container style with padding only until the terminal theme is known', () => {
    expect(buildTerminalContainerStyle(undefined)).toEqual({ padding: '8px' })
    expect(buildTerminalContainerStyle({ terminalPadding: 12 }, '')).toEqual({ padding: '12px' })
  })

  it('gives the container the background of the terminal theme', () => {
    expect(buildTerminalContainerStyle({ terminalPadding: 4 }, '#282c34')).toEqual({
      padding: '4px',
      backgroundColor: '#282c34'
    })
  })

  it('marks the background important over a background image', () => {
    expect(buildTerminalContainerStyle({}, 'rgba(255, 255, 255, 0.75)', true)).toEqual({
      padding: '8px',
      backgroundColor: 'rgba(255, 255, 255, 0.75) !important'
    })
    expect(buildTerminalContainerStyle({}, '', true)).toEqual({ padding: '8px' })
  })
})

describe('decorateTabWithColorTag', () => {
  it('marks the tab with the tag color', () => {
    const tab = document.createElement('div')

    decorateTabWithColorTag(tab, 'red')

    expect(tab.classList.contains('has-color-tag')).toBe(true)
    expect(tab.style.getPropertyValue('--tab-color-tag')).toBe('#e5484d')
  })

  it('leaves the tab untouched without a known tag', () => {
    const tab = document.createElement('div')

    decorateTabWithColorTag(tab, '')
    decorateTabWithColorTag(tab, undefined)
    decorateTabWithColorTag(tab, 'url(evil)')

    expect(tab.className).toBe('')
    expect(tab.getAttribute('style')).toBeNull()
  })

  it('does nothing when there is no tab element', () => {
    expect(() => decorateTabWithColorTag(undefined, 'red')).not.toThrow()
    expect(() => decorateTabWithColorTag(null, 'red')).not.toThrow()
  })
})
