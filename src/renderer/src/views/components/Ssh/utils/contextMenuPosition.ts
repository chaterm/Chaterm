/**
 * Top offset that keeps a context menu inside the viewport.
 * v-contextmenu only flips a menu above the pointer when it fits there, so a tall
 * menu opened mid-window would otherwise run past the bottom edge.
 */
export function clampMenuTop(top: number, menuHeight: number, viewportHeight: number, margin = 8): number {
  return Math.max(margin, Math.min(top, viewportHeight - menuHeight - margin))
}
