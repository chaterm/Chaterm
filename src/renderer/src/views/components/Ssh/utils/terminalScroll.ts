type TerminalScrollBuffer = {
  buffer?: {
    active?: {
      baseY?: number
      viewportY?: number
    }
  }
}

export const shouldAutoScrollAfterTerminalWrite = (terminal: TerminalScrollBuffer | null | undefined): boolean => {
  const buffer = terminal?.buffer?.active
  if (!buffer) return true

  const { baseY, viewportY } = buffer
  if (typeof baseY !== 'number' || typeof viewportY !== 'number') return true

  return viewportY >= baseY
}

export const shouldAutoScrollAfterTerminalStateUpdate = ({
  isUserCall,
  shouldAutoScrollAfterWrite
}: {
  isUserCall: boolean
  shouldAutoScrollAfterWrite: boolean
}): boolean => !isUserCall && shouldAutoScrollAfterWrite

/**
 * Run `callback` at most once per animation frame, however often `schedule` is
 * called in between. xterm reports a scroll for every line of output, so a
 * handler attached to it directly would run thousands of times per frame.
 */
export const createFrameCoalescer = (callback: () => void): { schedule: () => void; cancel: () => void } => {
  let frame: number | null = null

  return {
    schedule: () => {
      if (frame !== null) return
      frame = requestAnimationFrame(() => {
        frame = null
        callback()
      })
    },
    cancel: () => {
      if (frame === null) return
      cancelAnimationFrame(frame)
      frame = null
    }
  }
}
