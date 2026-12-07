export const LONG_COMMAND_THRESHOLD_MS = 10_000
const BELL_THROTTLE_MS = 1000

export type TerminalActivity = { kind: 'bell' } | { kind: 'commandDone'; command: string; durationMs: number }

/**
 * Tracks one foreground command from the moment Enter is pressed until the
 * shell prompt comes back, and reports it when it ran long enough to be worth a
 * notification.
 */
export class CommandActivityTracker {
  private command = ''
  private startedAt: number | null = null
  private lastBellAt = Number.NEGATIVE_INFINITY

  constructor(private readonly thresholdMs = LONG_COMMAND_THRESHOLD_MS) {}

  commandStarted(command: string, now: number): void {
    const trimmed = command.trim()
    if (!trimmed) return
    this.command = trimmed
    this.startedAt = now
  }

  /** Call when output has settled and the cursor line is a shell prompt. */
  promptReturned(now: number): TerminalActivity | null {
    if (this.startedAt === null) return null
    const durationMs = now - this.startedAt
    const command = this.command
    this.reset()
    return durationMs >= this.thresholdMs ? { kind: 'commandDone', command, durationMs } : null
  }

  /** A burst of bells (for example repeated Tab) counts as a single one. */
  bell(now: number): TerminalActivity | null {
    if (now - this.lastBellAt < BELL_THROTTLE_MS) return null
    this.lastBellAt = now
    return { kind: 'bell' }
  }

  reset(): void {
    this.command = ''
    this.startedAt = null
  }
}

export const formatDuration = (durationMs: number): string => {
  const totalSeconds = Math.round(durationMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`
}

/**
 * A panel the user is looking at needs no hint. The tab gets a dot when its
 * panel is hidden behind another tab, and a system notification is added when
 * the whole window is in the background.
 */
export const resolveActivityHints = (state: { panelVisible: boolean; windowFocused: boolean }): { markTab: boolean; notify: boolean } => ({
  markTab: !state.panelVisible || !state.windowFocused,
  notify: !state.windowFocused
})

const TAB_ACTIVITY_CLASS = 'has-terminal-activity'

/**
 * Applies the hints for one tab: a dot on the tab header and, when the window
 * is in the background, a system notification. `clear` is called once the user
 * is looking at the panel again.
 */
export const createTabActivityIndicator = (deps: {
  getTabElement: () => HTMLElement | null | undefined
  isPanelVisible: () => boolean
  isWindowFocused?: () => boolean
  notify?: (title: string, body: string) => void
}) => {
  const isWindowFocused = deps.isWindowFocused ?? (() => document.hasFocus())
  const notify = deps.notify ?? ((title: string, body: string) => void new Notification(title, { body }))

  return {
    report(title: string, body: string): void {
      const hints = resolveActivityHints({ panelVisible: deps.isPanelVisible(), windowFocused: isWindowFocused() })
      if (hints.markTab) deps.getTabElement()?.classList.add(TAB_ACTIVITY_CLASS)
      if (hints.notify) notify(title, body)
    },
    clear(): void {
      if (deps.isPanelVisible() && isWindowFocused()) {
        deps.getTabElement()?.classList.remove(TAB_ACTIVITY_CLASS)
      }
    }
  }
}
