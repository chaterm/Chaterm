import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFrameCoalescer, shouldAutoScrollAfterTerminalStateUpdate, shouldAutoScrollAfterTerminalWrite } from '../terminalScroll'

describe('terminal scroll behavior', () => {
  it('keeps following output when the viewport is already at the bottom', () => {
    const terminal = {
      buffer: {
        active: {
          baseY: 120,
          viewportY: 120
        }
      }
    }

    expect(shouldAutoScrollAfterTerminalWrite(terminal)).toBe(true)
  })

  it('does not force scroll to bottom when the user has scrolled into history', () => {
    const terminal = {
      buffer: {
        active: {
          baseY: 120,
          viewportY: 84
        }
      }
    }

    expect(shouldAutoScrollAfterTerminalWrite(terminal)).toBe(false)
  })

  it('preserves the existing auto-scroll behavior when the terminal buffer is unavailable', () => {
    expect(shouldAutoScrollAfterTerminalWrite(null)).toBe(true)
  })

  it('does not let terminal state updates override a user-scrolled viewport', () => {
    expect(
      shouldAutoScrollAfterTerminalStateUpdate({
        isUserCall: false,
        shouldAutoScrollAfterWrite: false
      })
    ).toBe(false)
  })

  it('does not auto-scroll terminal state updates caused by user calls', () => {
    expect(
      shouldAutoScrollAfterTerminalStateUpdate({
        isUserCall: true,
        shouldAutoScrollAfterWrite: true
      })
    ).toBe(false)
  })
})

describe('createFrameCoalescer', () => {
  let frames: Map<number, () => void>
  let nextHandle: number

  const runFrames = () => {
    const pending = Array.from(frames.values())
    frames.clear()
    pending.forEach((frame) => frame())
  }

  beforeEach(() => {
    frames = new Map()
    nextHandle = 1
    vi.stubGlobal('requestAnimationFrame', (frame: () => void) => {
      frames.set(nextHandle, frame)
      return nextHandle++
    })
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => {
      frames.delete(handle)
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('runs the callback once per frame for a burst of calls', () => {
    const callback = vi.fn()
    const coalescer = createFrameCoalescer(callback)

    coalescer.schedule()
    coalescer.schedule()
    coalescer.schedule()

    expect(callback).not.toHaveBeenCalled()
    runFrames()
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('runs the callback again for calls made after the frame', () => {
    const callback = vi.fn()
    const coalescer = createFrameCoalescer(callback)

    coalescer.schedule()
    runFrames()
    coalescer.schedule()
    runFrames()

    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('drops the pending frame when cancelled and can be scheduled again', () => {
    const callback = vi.fn()
    const coalescer = createFrameCoalescer(callback)

    coalescer.schedule()
    coalescer.cancel()
    runFrames()
    expect(callback).not.toHaveBeenCalled()

    coalescer.schedule()
    runFrames()
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('ignores a cancel when nothing is pending', () => {
    const coalescer = createFrameCoalescer(vi.fn())

    expect(() => coalescer.cancel()).not.toThrow()
    expect(frames.size).toBe(0)
  })
})
