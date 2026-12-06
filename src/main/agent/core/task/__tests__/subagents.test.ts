import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Host } from '@shared/WebviewMessage'
import {
  MAX_CONCURRENT_SUBAGENTS,
  MAX_SUBAGENTS,
  buildSubagentPrompt,
  formatSubagentResults,
  parseSubagentSpecs,
  runSubagents,
  type SubagentLauncher,
  type SubagentRunHandler
} from '../subagents'

const host = (address: string): Host => ({ host: address, uuid: `uuid-${address}`, connection: 'ssh' })
const agent = (address: string, task = 'check disk') => ({ spec: { host: address, task }, host: host(address) })

/** A launcher that records every started subagent and lets the test finish it. */
const createLauncher = () => {
  const started: Array<{ taskId: string; prompt: string; hosts: Host[]; modelName: string; handler: SubagentRunHandler }> = []
  const launcher: SubagentLauncher = {
    start: vi.fn(async (input) => {
      started.push(input)
    }),
    stop: vi.fn(async () => undefined)
  }
  return { launcher, started }
}

describe('parseSubagentSpecs', () => {
  it('reads and trims the host and task of every agent', () => {
    expect(parseSubagentSpecs('[{"host":" 10.0.0.1 ","task":" check disk "},{"host":"10.0.0.2","task":"check memory"}]')).toEqual([
      { host: '10.0.0.1', task: 'check disk' },
      { host: '10.0.0.2', task: 'check memory' }
    ])
  })

  it.each([
    [undefined, 'JSON array'],
    ['not json', 'JSON array'],
    ['{"host":"a","task":"b"}', 'non-empty JSON array'],
    ['[]', 'non-empty JSON array'],
    [JSON.stringify(Array.from({ length: MAX_SUBAGENTS + 1 }, (_, i) => ({ host: `h${i}`, task: 't' }))), `at most ${MAX_SUBAGENTS}`],
    ['[{"host":"a"}]', 'agents[0]'],
    ['[{"host":"a","task":"b"},{"host":"","task":"b"}]', 'agents[1]'],
    ['[null]', 'agents[0]'],
    ['[{"host":"a","task":"b"},{"host":"a","task":"c"}]', 'only once']
  ])('rejects %j', (raw, reason) => {
    expect(() => parseSubagentSpecs(raw)).toThrow(reason)
  })
})

describe('buildSubagentPrompt', () => {
  it('states the task, the host and the read-only rule', () => {
    const prompt = buildSubagentPrompt({ host: '10.0.0.1', task: 'check disk' })

    expect(prompt.startsWith('check disk\n\n')).toBe(true)
    expect(prompt).toContain('only on host 10.0.0.1')
    expect(prompt).toContain('Only read-only commands are allowed')
  })
})

describe('runSubagents', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts every subagent at once, read-only, each on its own host and task id', async () => {
    const { launcher, started } = createLauncher()

    runSubagents([agent('10.0.0.1'), agent('10.0.0.2')], launcher, 'model-x')

    expect(started).toHaveLength(2)
    expect(started.map((s) => s.hosts)).toEqual([[host('10.0.0.1')], [host('10.0.0.2')]])
    expect(started.every((s) => s.modelName === 'model-x' && s.handler.allowWrites === false)).toBe(true)
    expect(started[0].prompt).toContain('only on host 10.0.0.1')
    expect(started[0].taskId).not.toBe(started[1].taskId)
  })

  it('collects reports, failures and refused commands in the order of the specs', async () => {
    const { launcher, started } = createLauncher()
    const run = runSubagents([agent('10.0.0.1'), agent('10.0.0.2'), agent('10.0.0.3'), agent('10.0.0.4')], launcher, 'model-x')

    started[1].handler.onBlockedCommand('rm -rf /tmp/x')
    started[1].handler.onFinished({ status: 'failed', error: 'ssh_con_failed: unreachable' })
    started[2].handler.onFinished({ status: 'success' })
    started[3].handler.onFinished({ status: 'failed' })
    started[0].handler.onFinished({ status: 'success', result: ' disk is 91% full ' })

    const results = await run.results
    expect(results.map(({ host: h, status, text, blockedCommands }) => ({ h, status, text, blockedCommands }))).toEqual([
      { h: '10.0.0.1', status: 'success', text: 'disk is 91% full', blockedCommands: [] },
      { h: '10.0.0.2', status: 'failed', text: 'ssh_con_failed: unreachable', blockedCommands: ['rm -rf /tmp/x'] },
      { h: '10.0.0.3', status: 'success', text: 'Finished without a report', blockedCommands: [] },
      { h: '10.0.0.4', status: 'failed', text: 'Failed without a reason', blockedCommands: [] }
    ])
    // Every finished subagent has its task stopped so its connections are released.
    expect(
      vi
        .mocked(launcher.stop)
        .mock.calls.map(([id]) => id)
        .sort()
    ).toEqual(started.map((s) => s.taskId).sort())
  })

  it('reports a subagent that could not be started', async () => {
    const launcher: SubagentLauncher = {
      start: vi.fn().mockRejectedValueOnce(new Error('Agent controller is not ready')).mockRejectedValueOnce('boom'),
      stop: vi.fn().mockRejectedValue(new Error('nothing to stop'))
    }

    const results = await runSubagents([agent('10.0.0.1'), agent('10.0.0.2')], launcher, 'model-x').results

    expect(results.map((r) => [r.status, r.text])).toEqual([
      ['failed', 'Agent controller is not ready'],
      ['failed', 'boom']
    ])
  })

  it('stops a subagent that runs past the time limit', async () => {
    vi.useFakeTimers()
    const { launcher, started } = createLauncher()
    const run = runSubagents([agent('10.0.0.1'), agent('10.0.0.2')], launcher, 'model-x', 120_000)

    started[0].handler.onFinished({ status: 'success', result: 'ok' })
    await vi.advanceTimersByTimeAsync(120_000)
    // A report that arrives after the limit no longer counts.
    started[1].handler.onFinished({ status: 'success', result: 'late' })

    const results = await run.results
    expect(results.map((r) => [r.status, r.text])).toEqual([
      ['success', 'ok'],
      ['timeout', 'Stopped after 2 minutes']
    ])
    expect(launcher.stop).toHaveBeenCalledWith(started[1].taskId)
  })

  it('lists every subagent as running at the start and reports each one that finishes', async () => {
    const { launcher, started } = createLauncher()
    const onProgress = vi.fn()
    const run = runSubagents([agent('10.0.0.1', 'check disk'), agent('10.0.0.2', 'check memory')], launcher, 'model-x', undefined, onProgress)

    expect(run.agents).toEqual([
      { taskId: started[0].taskId, host: '10.0.0.1', task: 'check disk', status: 'running' },
      { taskId: started[1].taskId, host: '10.0.0.2', task: 'check memory', status: 'running' }
    ])

    started[1].handler.onFinished({ status: 'failed', error: 'unreachable' })
    expect(onProgress).toHaveBeenLastCalledWith([
      expect.objectContaining({ host: '10.0.0.1', status: 'running' }),
      expect.objectContaining({ host: '10.0.0.2', status: 'failed', durationMs: expect.any(Number) })
    ])

    started[0].handler.onFinished({ status: 'success', result: 'ok' })
    await run.results
    expect(onProgress).toHaveBeenCalledTimes(2)
    expect(onProgress.mock.calls[1][0].map((info: { status: string }) => info.status)).toEqual(['success', 'failed'])
    // The list handed out at the start is a snapshot and is not changed afterwards.
    expect(run.agents.map((info) => info.status)).toEqual(['running', 'running'])
  })

  it('runs a limited number at once and starts the next one in order as a slot frees up', async () => {
    vi.useFakeTimers()
    const { launcher, started } = createLauncher()
    const onProgress = vi.fn()
    const run = runSubagents(
      [agent('10.0.0.1'), agent('10.0.0.2'), agent('10.0.0.3'), agent('10.0.0.4')],
      launcher,
      'model-x',
      120_000,
      onProgress,
      2
    )

    expect(started.map((s) => s.hosts[0].host)).toEqual(['10.0.0.1', '10.0.0.2'])
    expect(run.agents.map((info) => info.status)).toEqual(['running', 'running', 'queued', 'queued'])

    // Time spent waiting does not count towards the limit of a subagent.
    await vi.advanceTimersByTimeAsync(100_000)
    started[1].handler.onFinished({ status: 'success', result: 'ok' })
    expect(started.map((s) => s.hosts[0].host)).toEqual(['10.0.0.1', '10.0.0.2', '10.0.0.3'])
    // One update shows the finished subagent and the one that took its slot.
    expect(onProgress).toHaveBeenCalledTimes(1)
    expect(onProgress.mock.calls[0][0].map((info: { status: string }) => info.status)).toEqual(['running', 'success', 'running', 'queued'])

    await vi.advanceTimersByTimeAsync(20_000)
    expect(onProgress.mock.calls[1][0].map((info: { status: string }) => info.status)).toEqual(['timeout', 'success', 'running', 'running'])
    expect(started).toHaveLength(4)

    started[2].handler.onFinished({ status: 'success', result: 'ok' })
    started[3].handler.onFinished({ status: 'failed', error: 'unreachable' })
    expect((await run.results).map((r) => r.status)).toEqual(['timeout', 'success', 'success', 'failed'])
  })

  it('runs at most MAX_CONCURRENT_SUBAGENTS at once by default', () => {
    const { launcher, started } = createLauncher()

    const run = runSubagents(
      Array.from({ length: MAX_SUBAGENTS }, (_, i) => agent(`10.0.0.${i + 1}`)),
      launcher,
      'model-x'
    )

    expect(MAX_CONCURRENT_SUBAGENTS).toBe(8)
    expect(started).toHaveLength(MAX_CONCURRENT_SUBAGENTS)
    expect(run.agents.filter((info) => info.status === 'queued')).toHaveLength(MAX_SUBAGENTS - MAX_CONCURRENT_SUBAGENTS)
    run.cancel()
  })

  it('cancels waiting subagents without ever starting them', async () => {
    const { launcher, started } = createLauncher()
    const onProgress = vi.fn()
    const run = runSubagents([agent('10.0.0.1'), agent('10.0.0.2'), agent('10.0.0.3')], launcher, 'model-x', undefined, onProgress, 1)

    run.cancel()

    const results = await run.results
    expect(results.map((r) => r.status)).toEqual(['cancelled', 'cancelled', 'cancelled'])
    expect(results.slice(1).map((r) => r.durationMs)).toEqual([0, 0])
    expect(started).toHaveLength(1)
    expect(launcher.stop).toHaveBeenCalledTimes(1)
    expect(launcher.stop).toHaveBeenCalledWith(started[0].taskId)
    // A subagent that never ran has no run time.
    expect(onProgress.mock.lastCall?.[0].map((info: { durationMs?: number }) => info.durationMs === undefined)).toEqual([false, true, true])
  })

  it('cancels only the subagents that are still running', async () => {
    const { launcher, started } = createLauncher()
    const run = runSubagents([agent('10.0.0.1'), agent('10.0.0.2')], launcher, 'model-x')

    started[0].handler.onFinished({ status: 'success', result: 'ok' })
    run.cancel()

    expect((await run.results).map((r) => r.status)).toEqual(['success', 'cancelled'])
    expect(launcher.stop).toHaveBeenCalledTimes(2)
  })
})

describe('formatting', () => {
  const results = [
    { host: '10.0.0.1', status: 'success' as const, text: 'disk is 91% full', blockedCommands: [], durationMs: 12_400 },
    { host: '10.0.0.2', status: 'failed' as const, text: 'unreachable', blockedCommands: ['rm -rf /tmp/x'], durationMs: 600 }
  ]

  it('gives the spawning agent one section per host, with refused commands', () => {
    expect(formatSubagentResults(results)).toBe(
      [
        '## 10.0.0.1 (success, 12s)',
        'disk is 91% full',
        '',
        '## 10.0.0.2 (failed, 1s)',
        'unreachable',
        'Commands refused because subagents are read-only:',
        '- rm -rf /tmp/x'
      ].join('\n')
    )
  })
})
