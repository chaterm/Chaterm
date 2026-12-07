import { BrowserWindow, nativeTheme } from 'electron'
import type { ChatermDatabaseService } from './storage/database'
import { resolveThemePreset } from '../shared/themes/resolve'
import { BOOT_THEME_STORAGE_KEY, type ThemeId, type Appearance } from '../shared/themes/types'
const logger = createLogger('theme')

function getSystemAppearance(): Appearance {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
}

/** Report the system appearance whenever the OS switches between light and dark. */
export function onSystemAppearanceChanged(callback: (appearance: Appearance) => void): void {
  nativeTheme.on('updated', () => callback(getSystemAppearance()))
}

export function getActualTheme(theme: string): Appearance {
  const preset = resolveThemePreset(theme as ThemeId, getSystemAppearance())
  return preset.appearance
}

export function applyThemeToTitleBar(window: BrowserWindow, theme: string): void {
  if (!window || window.isDestroyed() || process.platform === 'darwin') {
    return
  }
  const preset = resolveThemePreset(theme as ThemeId, getSystemAppearance())
  window.setTitleBarOverlay(preset.titleBarOverlay)
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/**
 * Background for a window whose saved theme is not known yet. Matches the
 * system-theme fallback of the boot script in index.html.
 */
export function getDefaultWindowBackground(): string {
  return resolveThemePreset('auto', getSystemAppearance()).uiTokens['--bg-color']
}

/**
 * Color the window with the theme the renderer applied on its last run. The
 * saved theme lives in a per-user database that is not open at startup, so the
 * renderer caches the color in localStorage.
 */
export async function applyStoredWindowBackground(window: BrowserWindow): Promise<void> {
  try {
    const raw = await window.webContents.executeJavaScript(`localStorage.getItem(${JSON.stringify(BOOT_THEME_STORAGE_KEY)})`)
    const background = typeof raw === 'string' ? JSON.parse(raw)?.background : null
    if (typeof background === 'string' && HEX_COLOR.test(background) && !window.isDestroyed()) {
      window.setBackgroundColor(background)
    }
  } catch (error) {
    logger.warn('Failed to read stored window background', { error })
  }
}

export function applyThemeToWindowBackgrounds(theme: string): void {
  const background = resolveThemePreset(theme as ThemeId, getSystemAppearance()).uiTokens['--bg-color']
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.setBackgroundColor(background)
  }
}

export async function loadUserTheme(dbService: ChatermDatabaseService): Promise<string | null> {
  try {
    const { safeParse } = await import('./storage/db/json-serializer')
    const configRow = dbService.getKeyValue('userConfig')
    if (!configRow?.value) return null
    const userConfig = await safeParse(configRow.value)
    return userConfig?.theme ?? null
  } catch (error) {
    logger.error('Failed to read user theme', { error })
    return null
  }
}
