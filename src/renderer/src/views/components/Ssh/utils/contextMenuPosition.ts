/**
 * Top offset that keeps a context menu inside the viewport.
 * v-contextmenu only flips a menu above the pointer when it fits there, so a tall
 * menu opened mid-window would otherwise run past the bottom edge.
 */
export function clampMenuTop(top: number, menuHeight: number, viewportHeight: number, margin = 8): number {
  return Math.max(margin, Math.min(top, viewportHeight - menuHeight - margin))
}

export type ContextMenuRect = {
  /** Viewport-relative top, as reported by getBoundingClientRect(). */
  top: number
  /** Viewport-relative left, as reported by getBoundingClientRect(). */
  left: number
  height: number
}

export type ContextMenuViewport = {
  height: number
  scrollX: number
  scrollY: number
}

export type ContextMenuShowPosition = {
  top: number
  left: number
}

/**
 * Position to pass to v-contextmenu's show() when the menu has to be pulled back
 * inside the viewport, or null when it already fits.
 *
 * v-contextmenu places the menu with `position: absolute` in document coordinates
 * (it seeds top/left from the original event's pageX/pageY), while
 * getBoundingClientRect() reports viewport coordinates. Adding the scroll offset
 * keeps a re-shown menu at the clamped viewport top, so a re-check of the
 * resulting rect returns null instead of shifting the menu by the scroll offset
 * on every round.
 */
export function clampedMenuShowPosition(rect: ContextMenuRect, viewport: ContextMenuViewport, margin = 8): ContextMenuShowPosition | null {
  const top = clampMenuTop(rect.top, rect.height, viewport.height, margin)
  if (Math.abs(top - rect.top) < 1) return null
  return { top: top + viewport.scrollY, left: rect.left + viewport.scrollX }
}

/**
 * Build the v-contextmenu @show handler that pulls the menu back inside the
 * viewport once its height is known.
 *
 * show() emits @show again, so without a guard the handler feeds its own result
 * back in: when the clamped top keeps differing from the measured top (for
 * example after a scroll-offset mismatch) the @show -> show() -> @show cycle
 * repeats forever in nextTick microtasks and pins a renderer thread at 100% CPU
 * while the menu never settles. The first @show after a re-show is that echo and
 * is skipped; `show` itself runs through `schedule` (Vue's nextTick) so the menu
 * is laid out before it is measured.
 */
export function createContextMenuClampHandler(
  getRect: () => ContextMenuRect | null | undefined,
  getViewport: () => ContextMenuViewport,
  show: (position: ContextMenuShowPosition) => void,
  schedule: (fn: () => void) => void = (fn) => Promise.resolve().then(fn)
): () => void {
  let repositioning = false
  return () => {
    if (repositioning) {
      repositioning = false
      return
    }
    schedule(() => {
      const rect = getRect()
      if (!rect) return
      const position = clampedMenuShowPosition(rect, getViewport())
      if (!position) return
      repositioning = true
      show(position)
      // show() emits @show in its own nextTick (a microtask). If the menu was
      // hidden or unmounted meanwhile no echo arrives, so release the guard on
      // the next macrotask: it can never outlive its own show.
      setTimeout(() => {
        repositioning = false
      }, 0)
    })
  }
}
