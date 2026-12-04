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
