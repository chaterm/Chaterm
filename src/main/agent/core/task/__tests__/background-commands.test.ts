import { describe, it, expect, vi } from 'vitest'
import { BackgroundCommandRegistry } from '../background-commands'

const labels = {
  running: 'still running',
  finished: 'finished',
  stopped: 'stopped by the user',
  omitted: '[... {{count}} earlier characters omitted ...]',
  noNewOutput: '(no new output)'
}

describe('BackgroundCommandRegistry', () => {
  it('reports nothing when no command is in the background', () => {
    expect(new BackgroundCommandRegistry().report(labels)).toBeUndefined()
  })

  it('reports only the output received since the previous report', () => {
    const registry = new BackgroundCommandRegistry()
    const entry = registry.add('tail -f app.log', '10.0.0.1', vi.fn())

    registry.append(entry, 'line 1\n')
    expect(registry.report(labels)).toBe('- `tail -f app.log` (10.0.0.1): still running\nline 1')

    expect(registry.report(labels)).toBe('- `tail -f app.log` (10.0.0.1): still running\n(no new output)')

    registry.append(entry, 'line 2\n')
    expect(registry.report(labels)).toBe('- `tail -f app.log` (10.0.0.1): still running\nline 2')
  })

  it('reports a finished command once and then forgets it', () => {
    const registry = new BackgroundCommandRegistry()
    const build = registry.add('make', '10.0.0.1', vi.fn())
    registry.add('tail -f app.log', '10.0.0.2', vi.fn())

    registry.append(build, 'done\n')
    registry.finish(build)

    expect(registry.report(labels)).toBe('- `make` (10.0.0.1): finished\ndone\n\n- `tail -f app.log` (10.0.0.2): still running\n(no new output)')
    expect(registry.size).toBe(1)
    expect(registry.report(labels)).toBe('- `tail -f app.log` (10.0.0.2): still running\n(no new output)')
  })

  it('keeps only the latest output of a noisy command and says how much was dropped', () => {
    const registry = new BackgroundCommandRegistry()
    const entry = registry.add('yes', '10.0.0.1', vi.fn())

    registry.append(entry, 'a'.repeat(3000))
    registry.append(entry, 'b'.repeat(3000))

    const report = registry.report(labels)!
    expect(report).toContain('[... 2000 earlier characters omitted ...]')
    expect(report.endsWith('a'.repeat(1000) + 'b'.repeat(3000))).toBe(true)

    // The dropped count starts over after each report
    registry.append(entry, 'c')
    expect(registry.report(labels)).toBe('- `yes` (10.0.0.1): still running\nc')
  })

  it('stops the commands that are still running and forgets all of them', () => {
    const registry = new BackgroundCommandRegistry()
    const stopRunning = vi.fn()
    const stopFinished = vi.fn()
    registry.add('tail -f app.log', '10.0.0.1', stopRunning)
    registry.finish(registry.add('make', '10.0.0.1', stopFinished))

    registry.stopAll()

    expect(stopRunning).toHaveBeenCalledTimes(1)
    expect(stopFinished).not.toHaveBeenCalled()
    expect(registry.size).toBe(0)
  })

  it('lists the running commands and announces every change of that list', () => {
    const onChange = vi.fn()
    const registry = new BackgroundCommandRegistry(onChange)

    registry.stopAll()
    expect(onChange).not.toHaveBeenCalled()

    const tail = registry.add('tail -f app.log', '10.0.0.1', vi.fn())
    const build = registry.add('make', '10.0.0.2', vi.fn())
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(registry.list()).toEqual([
      { id: tail.id, command: 'tail -f app.log', host: '10.0.0.1', startedAt: expect.any(Number) },
      { id: build.id, command: 'make', host: '10.0.0.2', startedAt: expect.any(Number) }
    ])
    expect(tail.id).not.toBe(build.id)

    registry.finish(build)
    registry.finish(build)
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(registry.list().map((entry) => entry.id)).toEqual([tail.id])

    registry.stopAll()
    expect(onChange).toHaveBeenCalledTimes(4)
    expect(registry.list()).toEqual([])
  })

  it('stops one command by id and tells the model the user stopped it', () => {
    const onChange = vi.fn()
    const registry = new BackgroundCommandRegistry(onChange)
    const stopTail = vi.fn()
    const stopBuild = vi.fn()
    const tail = registry.add('tail -f app.log', '10.0.0.1', stopTail)
    registry.add('make', '10.0.0.2', stopBuild)
    onChange.mockClear()

    expect(registry.stop(tail.id)).toBe(true)

    expect(stopTail).toHaveBeenCalledTimes(1)
    expect(stopBuild).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(registry.list().map((entry) => entry.command)).toEqual(['make'])

    // Stopping it again or an unknown id does nothing
    expect(registry.stop(tail.id)).toBe(false)
    expect(registry.stop('missing')).toBe(false)
    expect(stopTail).toHaveBeenCalledTimes(1)

    // The process ending afterwards does not turn the status back into "finished"
    registry.finish(tail)
    expect(registry.report(labels)).toBe(
      '- `tail -f app.log` (10.0.0.1): stopped by the user\n(no new output)\n\n- `make` (10.0.0.2): still running\n(no new output)'
    )
  })
})
