import { describe, it, expect } from 'vitest'
import { theme } from 'ant-design-vue'
import { buildAntdTheme } from '../antdTheme'
import { THEME_PRESETS } from '../../../../shared/themes/presets'

describe('buildAntdTheme', () => {
  it('uses the dark algorithm, seeds the background and keeps the accent for dark presets', () => {
    const result = buildAntdTheme(THEME_PRESETS.dark)
    expect(result.token).toEqual({
      colorPrimary: '#3b82f6',
      colorTextBase: '#e0e0e0',
      colorBgBase: '#141414',
      colorError: '#ef4444',
      colorSuccess: '#10b981',
      colorWarning: '#f59e0b'
    })

    // Dark surfaces come from Ant Design's dark algorithm...
    const seed = { ...theme.defaultSeed, ...result.token }
    const derived = result.algorithm(seed)
    const stock = theme.darkAlgorithm(seed)
    expect(derived.colorBgContainer).toBe(stock.colorBgContainer)
    expect(derived.colorPrimaryHover).toBe(stock.colorPrimaryHover)
    // ...but the primary color stays the preset accent instead of the darkened one.
    expect(stock.colorPrimary).not.toBe('#3b82f6')
    expect(derived.colorPrimary).toBe('#3b82f6')
    // The status colors stay the theme's too, so Ant Design matches --error-color and friends.
    expect(derived.colorError).toBe('#ef4444')
    expect(derived.colorSuccess).toBe('#10b981')
    expect(derived.colorWarning).toBe('#f59e0b')
  })

  it('uses the default algorithm and leaves the background unseeded for light presets', () => {
    const preset = THEME_PRESETS['flexoki-light']
    const result = buildAntdTheme(preset)
    expect(result.algorithm).toBe(theme.defaultAlgorithm)
    expect(result.token).toEqual({
      colorPrimary: preset.uiTokens['--button-bg-color'],
      colorTextBase: preset.uiTokens['--text-color'],
      colorError: preset.uiTokens['--error-color'],
      colorSuccess: preset.uiTokens['--success-color'],
      colorWarning: preset.uiTokens['--warning-color']
    })
  })

  it('points input and select tokens at the theme CSS variables', () => {
    const { components } = buildAntdTheme(THEME_PRESETS.dark)
    const fieldTokens = {
      colorText: 'var(--text-color)',
      colorTextPlaceholder: 'var(--text-color-tertiary)',
      colorBgContainer: 'var(--bg-color-secondary)',
      colorBorder: 'var(--border-color)',
      colorPrimaryHover: 'var(--primary-color)',
      controlOutline: 'color-mix(in srgb, var(--primary-color) 20%, transparent)'
    }
    expect(components.Input).toEqual(fieldTokens)
    expect(components.Select).toEqual({
      ...fieldTokens,
      colorBgElevated: 'var(--bg-color-secondary)',
      controlItemBgHover: 'var(--hover-bg-color)',
      controlItemBgActive: 'var(--active-bg-color)'
    })
  })

  it('gives dropdown menus and cascader panels the select dropdown surface and tints', () => {
    const { components } = buildAntdTheme(THEME_PRESETS.dark)
    const overlayTokens = {
      colorText: 'var(--text-color)',
      colorBgElevated: 'var(--bg-color-secondary)',
      controlItemBgHover: 'var(--hover-bg-color)',
      controlItemBgActive: 'var(--active-bg-color)',
      controlItemBgActiveHover: 'var(--active-bg-color)',
      colorSplit: 'var(--border-color-light)'
    }
    expect(components.Dropdown).toEqual(overlayTokens)
    expect(components.Cascader).toEqual(overlayTokens)
  })

  it('puts popconfirm bubbles on the overlay surface with the plain text color', () => {
    const { components } = buildAntdTheme(THEME_PRESETS.dark)
    expect(components.Popover).toEqual({
      colorBgElevated: 'var(--bg-color-secondary)',
      colorText: 'var(--text-color)',
      colorTextHeading: 'var(--text-color)'
    })
    expect(components.Popconfirm).toEqual({ colorText: 'var(--text-color)' })
  })

  it('puts tooltips on the overlay surface with the plain text color', () => {
    const { components } = buildAntdTheme(THEME_PRESETS.dark)
    expect(components.Tooltip).toEqual({ colorBgDefault: 'var(--bg-color-secondary)', colorTextLightSolid: 'var(--text-color)' })
  })

  it('gives form labels and radio labels the plain text color', () => {
    const { components } = buildAntdTheme(THEME_PRESETS.dark)
    expect(components.Form).toEqual({ colorTextHeading: 'var(--text-color)' })
    expect(components.Radio).toEqual({ colorText: 'var(--text-color)' })
  })

  it('puts the default button on the field surface with a lighter border', () => {
    const { components } = buildAntdTheme(THEME_PRESETS.dark)
    expect(components.Button).toEqual({
      colorText: 'var(--text-color)',
      colorBgContainer: 'var(--bg-color-secondary)',
      colorBorder: 'var(--border-color-light)'
    })
  })
})
