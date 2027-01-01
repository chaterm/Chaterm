import { describe, expect, it } from 'vitest'
import {
  clampMenuTop,
  clampedMenuShowPosition,
  createContextMenuClampHandler,
  type ContextMenuRect,
  type ContextMenuShowPosition,
  type ContextMenuViewport
} from '../contextMenuPosition'

describe('clampMenuTop', () => {
  it('keeps the top when the menu already fits', () => {
    expect(clampMenuTop(100, 200, 756)).toBe(100)
  })

  it('moves the menu up when it would run past the bottom edge', () => {
    expect(clampMenuTop(300, 496, 756)).toBe(252)
  })

  it('never places the menu above the top margin', () => {
    expect(clampMenuTop(300, 800, 756)).toBe(8)
    expect(clampMenuTop(2, 100, 756)).toBe(8)
  })

  it('honours a custom margin', () => {
    expect(clampMenuTop(300, 496, 756, 0)).toBe(260)
  })
})

const viewport = (scrollY = 0, scrollX = 0, height = 756): ContextMenuViewport => ({ height, scrollX, scrollY })

describe('clampedMenuShowPosition', () => {
  it('returns null when the menu already fits', () => {
    const rect: ContextMenuRect = { top: 100, left: 40, height: 200 }
    expect(clampedMenuShowPosition(rect, viewport())).toBeNull()
  })

  it('moves the menu up when it would run past the bottom edge', () => {
    const rect: ContextMenuRect = { top: 300, left: 40, height: 496 }
    expect(clampedMenuShowPosition(rect, viewport())).toEqual({ top: 252, left: 40 })
  })

  it('saturates at the top margin for a menu taller than the viewport', () => {
    const rect: ContextMenuRect = { top: 300, left: 40, height: 800 }
    expect(clampedMenuShowPosition(rect, viewport())).toEqual({ top: 8, left: 40 })
  })

  it('returns document coordinates when the page is scrolled', () => {
    // v-contextmenu positions the menu absolutely in document coordinates, so the
    // clamped viewport top has to be shifted by the scroll offsets.
    const rect: ContextMenuRect = { top: 300, left: 40, height: 496 }
    expect(clampedMenuShowPosition(rect, viewport(120, 10))).toEqual({ top: 372, left: 50 })
  })

  it('is idempotent after a scrolled re-show, so the @show echo cannot loop', () => {
    const scroll = viewport(120, 10)
    const rect: ContextMenuRect = { top: 300, left: 40, height: 496 }
    const shown = clampedMenuShowPosition(rect, scroll)
    expect(shown).not.toBeNull()
    // The re-show places the menu at `shown.top` in document coordinates; the
    // resulting viewport top is shown.top - scrollY. Re-measuring that rect must
    // not request another re-show.
    const afterReshow: ContextMenuRect = {
      top: (shown as ContextMenuShowPosition).top - scroll.scrollY,
      left: shown!.left - scroll.scrollX,
      height: 496
    }
    expect(clampedMenuShowPosition(afterReshow, scroll)).toBeNull()
  })
})

describe('createContextMenuClampHandler', () => {
  const runQueue = (queue: Array<() => void>) => {
    while (queue.length > 0) queue.shift()!()
  }

  it('re-shows the menu once at the clamped position and skips the @show echo', () => {
    const queue: Array<() => void> = []
    const shows: ContextMenuShowPosition[] = []
    let rect: ContextMenuRect = { top: 300, left: 40, height: 496 }
    const handler = createContextMenuClampHandler(
      () => rect,
      () => viewport(),
      (pos) => {
        shows.push(pos)
        // The re-show moves the menu and makes v-contextmenu emit @show again.
        rect = { top: 252, left: 40, height: 496 }
        queue.push(handler)
      },
      (fn) => queue.push(fn)
    )

    handler() // user right-click emits @show
    handler() // v-contextmenu emits @show synchronously from show()
    runQueue(queue)

    expect(shows).toEqual([{ top: 252, left: 40 }])
    expect(queue).toHaveLength(0)

    // The guard is cleared by the echo: a later genuine open is handled again.
    rect = { top: 300, left: 40, height: 496 }
    handler()
    runQueue(queue)
    expect(shows).toHaveLength(2)

    // A menu that fits does not re-show.
    shows.length = 0
    rect = { top: 100, left: 40, height: 200 }
    handler()
    runQueue(queue)
    expect(shows).toEqual([])
  })

  it('releases the re-entry guard when the re-show emits no echo', async () => {
    const queue: Array<() => void> = []
    const shows: ContextMenuShowPosition[] = []
    let rect: ContextMenuRect = { top: 300, left: 40, height: 496 }
    const handler = createContextMenuClampHandler(
      () => rect,
      () => viewport(),
      (pos) => {
        shows.push(pos)
        rect = { top: 252, left: 40, height: 496 }
      },
      (fn) => queue.push(fn)
    )

    handler()
    runQueue(queue)
    expect(shows).toHaveLength(1)

    // No @show echo arrives (e.g. the menu was hidden meanwhile); the guard is
    // released on the next macrotask so a later open is still clamped.
    await new Promise((resolve) => setTimeout(resolve, 0))
    rect = { top: 300, left: 40, height: 496 }
    handler()
    runQueue(queue)
    expect(shows).toEqual([
      { top: 252, left: 40 },
      { top: 252, left: 40 }
    ])
  })

  it('ignores a missing menu element', () => {
    const queue: Array<() => void> = []
    const shows: ContextMenuShowPosition[] = []
    const handler = createContextMenuClampHandler(
      () => null,
      () => viewport(),
      (pos) => shows.push(pos),
      (fn) => queue.push(fn)
    )

    handler()
    runQueue(queue)
    expect(shows).toEqual([])
  })
})
