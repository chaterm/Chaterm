import { describe, it, expect } from 'vitest'
import { getResolvedTerminalTheme, withZeroAlpha } from '../terminalTheme'

describe('getResolvedTerminalTheme', () => {
  it('returns preset background when no custom bg', () => {
    const theme = getResolvedTerminalTheme('kanagawa-wave', { hasCustomBg: false }, 'dark')
    expect(theme.background).toBe('#1F1F28')
  })
  it('returns a translucent preset background for dark preset with custom bg', () => {
    const theme = getResolvedTerminalTheme('kanagawa-wave', { hasCustomBg: true }, 'dark')
    expect(theme.background).toBe('rgba(31, 31, 40, 0.75)')
  })
  it('uses the given opacity for the background over an image', () => {
    const theme = getResolvedTerminalTheme('kanagawa-wave', { hasCustomBg: true, opacity: 0.4 }, 'dark')
    expect(theme.background).toBe('rgba(31, 31, 40, 0.4)')
  })
  it('returns rgba half-transparent for light preset with custom bg', () => {
    const theme = getResolvedTerminalTheme('flexoki-light', { hasCustomBg: true }, 'light')
    expect(theme.background).toMatch(/^rgba\(/)
  })
  it('auto resolves by provided system theme', () => {
    const dark = getResolvedTerminalTheme('auto', { hasCustomBg: false }, 'dark')
    const light = getResolvedTerminalTheme('auto', { hasCustomBg: false }, 'light')
    expect(dark.background).not.toBe(light.background)
  })
})

describe('withZeroAlpha', () => {
  it('clears the alpha of an rgba color and keeps its channels', () => {
    expect(withZeroAlpha('rgba(255, 255, 255, 0.75)')).toBe('rgba(255, 255, 255, 0)')
    expect(withZeroAlpha('rgba(0, 0, 0, 0)')).toBe('rgba(0, 0, 0, 0)')
  })
  it('leaves other color formats unchanged', () => {
    expect(withZeroAlpha('#141414')).toBe('#141414')
  })
})
