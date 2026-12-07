import { hexToRgb } from '../../../../../../shared/themes/colorUtils'

// Brand blue, readable on dark terminal backgrounds.
const WELCOME_RGB_DARK = '22;119;255'
// Darker blue (#003eb3) so the text keeps enough contrast on light backgrounds.
const WELCOME_RGB_LIGHT = '0;62;179'

/**
 * Wrap the welcome text in a bold truecolor ANSI sequence picked for the terminal theme.
 * A light foreground means a dark background; a dark foreground means a light one.
 * Non-hex foregrounds fall back to the dark-theme color.
 * Every locale writes the greeting as "{username}, ...", so a signed-out user with no
 * name would leave the line starting with the separator; it is dropped here.
 */
export function formatWelcomeLine(text: string, foreground?: string): string {
  let rgb = WELCOME_RGB_DARK
  if (foreground && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(foreground)) {
    const { r, g, b } = hexToRgb(foreground)
    if (0.2126 * r + 0.7152 * g + 0.0722 * b < 128) rgb = WELCOME_RGB_LIGHT
  }
  return `\x1b[1;38;2;${rgb}m${text.replace(/^[\s,]+/, '')} \x1b[m\r\n`
}
