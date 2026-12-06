import { describe, expect, it } from 'vitest'
import { BUILTIN_TERMINAL_SCHEMES, getSchemeAppearance, parseItermColors, resolveTerminalScheme, type CustomTerminalScheme } from '../terminalSchemes'
import { THEME_PRESETS } from '../../../../shared/themes/presets'
import { getResolvedTerminalTheme } from '../terminalTheme'

const color = (r: number, g: number, b: number) =>
  `<dict><key>Alpha Component</key><real>1</real><key>Blue Component</key><real>${b}</real><key>Color Space</key><string>sRGB</string><key>Green Component</key><real>${g}</real><key>Red Component</key><real>${r}</real></dict>`

const buildPlist = (entries: Record<string, string>) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>${Object.entries(entries)
    .map(([key, value]) => `<key>${key}</key>${value}`)
    .join('')}</dict></plist>`

const requiredEntries = (): Record<string, string> => {
  const entries: Record<string, string> = {}
  for (let i = 0; i < 16; i++) {
    entries[`Ansi ${i} Color`] = color(i / 15, 0, 0)
  }
  entries['Background Color'] = color(0, 0.2, 0.4)
  entries['Foreground Color'] = color(1, 1, 1)
  return entries
}

describe('terminal schemes', () => {
  it('offers every app theme palette plus Solarized and One Dark', () => {
    const ids = BUILTIN_TERMINAL_SCHEMES.map((scheme) => scheme.id)
    expect(ids).toEqual(expect.arrayContaining([...Object.keys(THEME_PRESETS), 'solarized-dark', 'solarized-light', 'one-dark']))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('resolves built-in and imported schemes, and nothing for an empty or unknown id', () => {
    const custom: CustomTerminalScheme[] = [{ id: 'custom-1', name: 'Mine', colors: THEME_PRESETS.dark.terminalTheme }]

    expect(resolveTerminalScheme('one-dark')?.colors.background).toBe('#282c34')
    expect(resolveTerminalScheme('custom-1', custom)?.name).toBe('Mine')
    expect(resolveTerminalScheme('', custom)).toBeNull()
    expect(resolveTerminalScheme(undefined)).toBeNull()
    expect(resolveTerminalScheme('custom-1')).toBeNull()
    expect(resolveTerminalScheme('custom-2', custom)).toBeNull()
  })

  it('classifies schemes as dark or light by their background', () => {
    expect(getSchemeAppearance(resolveTerminalScheme('solarized-dark')!.colors)).toBe('dark')
    expect(getSchemeAppearance(resolveTerminalScheme('solarized-light')!.colors)).toBe('light')
  })
})

describe('parseItermColors', () => {
  it('converts the components to hex colors', () => {
    const colors = parseItermColors(
      buildPlist({
        ...requiredEntries(),
        'Cursor Color': color(0, 1, 0),
        'Cursor Text Color': color(0, 0, 1),
        'Selection Color': color(0.5, 0.5, 0.5)
      })
    )

    expect(colors.background).toBe('#003366')
    expect(colors.foreground).toBe('#ffffff')
    expect(colors.black).toBe('#000000')
    expect(colors.brightWhite).toBe('#ff0000')
    expect(colors.cursor).toBe('#00ff00')
    expect(colors.cursorAccent).toBe('#0000ff')
    expect(colors.selectionBackground).toBe('#808080')
  })

  it('derives the cursor and selection colors when the file omits them', () => {
    const colors = parseItermColors(buildPlist(requiredEntries()))

    expect(colors.cursor).toBe(colors.foreground)
    expect(colors.cursorAccent).toBe(colors.background)
    expect(colors.selectionBackground).not.toBe(colors.foreground)
    expect(colors.selectionBackground).not.toBe(colors.background)
  })

  it('rejects text that is not a property list', () => {
    expect(() => parseItermColors('just some text')).toThrow('Not an iTerm2 color scheme file')
    expect(() => parseItermColors('<html><body></body></html>')).toThrow('Not an iTerm2 color scheme file')
  })

  it('rejects a file that lacks a required color', () => {
    const entries = requiredEntries()
    delete entries['Ansi 7 Color']

    expect(() => parseItermColors(buildPlist(entries))).toThrow('Missing color: Ansi 7 Color')
  })

  it('rejects a color whose components are not numbers or that is not a dict', () => {
    expect(() => parseItermColors(buildPlist({ ...requiredEntries(), 'Background Color': color(Number.NaN, 0, 0) }))).toThrow(
      'Missing color: Background Color'
    )
    expect(() => parseItermColors(buildPlist({ ...requiredEntries(), 'Foreground Color': '<string>white</string>' }))).toThrow(
      'Missing color: Foreground Color'
    )
  })
})

describe('getResolvedTerminalTheme with a color scheme', () => {
  const oneDark = resolveTerminalScheme('one-dark')!.colors
  const solarizedLight = resolveTerminalScheme('solarized-light')!.colors

  it('uses the scheme colors instead of the app theme palette', () => {
    const theme = getResolvedTerminalTheme('light', { hasCustomBg: false, scheme: oneDark }, 'light')

    expect(theme.background).toBe('#282c34')
    expect(theme.red).toBe('#e06c75')
  })

  it('follows the app theme when the scheme is null', () => {
    const theme = getResolvedTerminalTheme('light', { hasCustomBg: false, scheme: null }, 'light')

    expect(theme.background).toBe(THEME_PRESETS.light.terminalTheme.background)
  })

  it('takes the translucent background from the scheme, not the app theme', () => {
    const darkOnLightApp = getResolvedTerminalTheme('light', { hasCustomBg: true, scheme: oneDark }, 'light')
    const lightOnDarkApp = getResolvedTerminalTheme('dark', { hasCustomBg: true, scheme: solarizedLight }, 'dark')

    expect(darkOnLightApp.background).toBe('rgba(40, 44, 52, 0.75)')
    expect(lightOnDarkApp.background).toBe('rgba(253, 246, 227, 0.75)')
  })
})
