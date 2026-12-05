import { describe, expect, it, vi } from 'vitest'
import { CommandActivityTracker, createTabActivityIndicator, formatDuration, resolveActivityHints } from '../terminalActivity'

describe('CommandActivityTracker', () => {
  it('reports a command that ran at least as long as the threshold', () => {
    const tracker = new CommandActivityTracker(10_000)
    tracker.commandStarted('  make build  ', 1000)

    expect(tracker.promptReturned(11_000)).toEqual({ kind: 'commandDone', command: 'make build', durationMs: 10_000 })
  })

  it('stays quiet for a short command and forgets it afterwards', () => {
    const tracker = new CommandActivityTracker(10_000)
    tracker.commandStarted('ls', 1000)

    expect(tracker.promptReturned(1500)).toBeNull()
    // The prompt showing again later must not report the old command.
    expect(tracker.promptReturned(60_000)).toBeNull()
  })

  it('ignores an empty command line and a prompt without a command', () => {
    const tracker = new CommandActivityTracker(10_000)
    tracker.commandStarted('   ', 1000)

    expect(tracker.promptReturned(60_000)).toBeNull()
  })

  it('drops the running command on reset', () => {
    const tracker = new CommandActivityTracker(10_000)
    tracker.commandStarted('sleep 60', 0)
    tracker.reset()

    expect(tracker.promptReturned(60_000)).toBeNull()
  })

  it('collapses a burst of bells into one', () => {
    const tracker = new CommandActivityTracker()

    expect(tracker.bell(5000)).toEqual({ kind: 'bell' })
    expect(tracker.bell(5500)).toBeNull()
    expect(tracker.bell(6000)).toEqual({ kind: 'bell' })
  })
})

describe('formatDuration', () => {
  it('formats seconds and minutes', () => {
    expect(formatDuration(12_400)).toBe('12s')
    expect(formatDuration(125_000)).toBe('2m 5s')
  })
})

describe('resolveActivityHints', () => {
  it('needs no hint while the user is looking at the panel', () => {
    expect(resolveActivityHints({ panelVisible: true, windowFocused: true })).toEqual({ markTab: false, notify: false })
  })

  it('marks the tab of a hidden panel without a system notification', () => {
    expect(resolveActivityHints({ panelVisible: false, windowFocused: true })).toEqual({ markTab: true, notify: false })
  })

  it('marks the tab and notifies when the window is in the background', () => {
    expect(resolveActivityHints({ panelVisible: true, windowFocused: false })).toEqual({ markTab: true, notify: true })
  })
})

describe('createTabActivityIndicator', () => {
  const setup = (state: { visible: boolean; focused: boolean }) => {
    const tab = document.createElement('div')
    const notify = vi.fn()
    const indicator = createTabActivityIndicator({
      getTabElement: () => tab,
      isPanelVisible: () => state.visible,
      isWindowFocused: () => state.focused,
      notify
    })
    return { tab, notify, indicator }
  }

  it('adds the dot for a hidden panel and removes it once the panel is shown', () => {
    const state = { visible: false, focused: true }
    const { tab, notify, indicator } = setup(state)

    indicator.report('web-01', 'Terminal bell')
    expect(tab.classList.contains('has-terminal-activity')).toBe(true)
    expect(notify).not.toHaveBeenCalled()

    indicator.clear()
    expect(tab.classList.contains('has-terminal-activity')).toBe(true)

    state.visible = true
    indicator.clear()
    expect(tab.classList.contains('has-terminal-activity')).toBe(false)
  })

  it('sends a system notification while the window is in the background', () => {
    const state = { visible: true, focused: false }
    const { tab, notify, indicator } = setup(state)

    indicator.report('web-01', 'Command finished')

    expect(notify).toHaveBeenCalledWith('web-01', 'Command finished')
    expect(tab.classList.contains('has-terminal-activity')).toBe(true)
  })

  it('does nothing for a visible panel in a focused window', () => {
    const { tab, notify, indicator } = setup({ visible: true, focused: true })

    indicator.report('web-01', 'Terminal bell')

    expect(tab.classList.contains('has-terminal-activity')).toBe(false)
    expect(notify).not.toHaveBeenCalled()
  })

  it('tolerates a tab element that is not available yet', () => {
    const indicator = createTabActivityIndicator({ getTabElement: () => undefined, isPanelVisible: () => false, isWindowFocused: () => true })

    expect(() => indicator.report('web-01', 'Terminal bell')).not.toThrow()
    expect(() => indicator.clear()).not.toThrow()
  })

  it('falls back to the document focus state and the Notification API', () => {
    const NotificationMock = vi.fn()
    vi.stubGlobal('Notification', NotificationMock)
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    const indicator = createTabActivityIndicator({ getTabElement: () => null, isPanelVisible: () => true })

    indicator.report('web-01', 'Terminal bell')

    expect(NotificationMock).toHaveBeenCalledWith('web-01', { body: 'Terminal bell' })
    hasFocus.mockRestore()
    vi.unstubAllGlobals()
  })
})
