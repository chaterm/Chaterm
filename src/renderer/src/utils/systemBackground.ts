export const SYSTEM_BG_KEY_PREFIX = 'system-bg:'

// Matches both the source file name (wall-3.jpg) and the hashed name the
// production build emits (wall-3-BpvJNjHE.jpg), with an optional query string.
const SYSTEM_BG_FILE_PATTERN = /(?:^|\/)wall-(\d+)(?:-[\w-]+)?\.jpg(?:\?.*)?$/i

export function getSystemBackgroundKey(index: number): string {
  return `${SYSTEM_BG_KEY_PREFIX}${index}`
}

/**
 * Return the index of a built-in background, or null when the image is not one.
 * Accepts the stable storage key (system-bg:N) and legacy stored asset URLs.
 */
export function getSystemBackgroundIndex(image: string): number | null {
  if (!image) {
    return null
  }

  const raw = image.startsWith(SYSTEM_BG_KEY_PREFIX) ? image.slice(SYSTEM_BG_KEY_PREFIX.length) : image.match(SYSTEM_BG_FILE_PATTERN)?.[1]
  if (!raw) {
    return null
  }

  const index = Number(raw)
  return Number.isNaN(index) ? null : index
}

export interface SystemBackgroundTuning {
  // Alpha of the translucent UI surfaces (written to --custom-opacity)
  opacity: number
  // CSS brightness() applied to the background image
  brightness: number
}

// Hand-tuned per built-in image and theme appearance. Bright photos are dimmed
// under dark themes so light text stays readable; light themes keep the photo
// near its natural brightness and use more opaque surfaces for dark text.
// Mean luminance of each image (0-255): 1=140, 2=158, 3=91, 4=118, 5=17.
const SYSTEM_BG_TUNING: Record<number, Record<'dark' | 'light', SystemBackgroundTuning>> = {
  1: { dark: { opacity: 0.6, brightness: 0.55 }, light: { opacity: 0.7, brightness: 0.95 } },
  2: { dark: { opacity: 0.6, brightness: 0.5 }, light: { opacity: 0.7, brightness: 0.95 } },
  3: { dark: { opacity: 0.55, brightness: 0.7 }, light: { opacity: 0.75, brightness: 1 } },
  4: { dark: { opacity: 0.55, brightness: 0.6 }, light: { opacity: 0.72, brightness: 1 } },
  5: { dark: { opacity: 0.45, brightness: 1 }, light: { opacity: 0.8, brightness: 1 } }
}

const FALLBACK_TUNING: Record<'dark' | 'light', SystemBackgroundTuning> = {
  dark: { opacity: 0.6, brightness: 0.6 },
  light: { opacity: 0.72, brightness: 1 }
}

/**
 * Return the opacity and brightness that suit a built-in background under the
 * given theme appearance. Unknown indexes get a generic per-appearance value.
 */
export function getSystemBackgroundTuning(index: number, appearance: 'dark' | 'light'): SystemBackgroundTuning {
  return { ...(SYSTEM_BG_TUNING[index]?.[appearance] ?? FALLBACK_TUNING[appearance]) }
}
