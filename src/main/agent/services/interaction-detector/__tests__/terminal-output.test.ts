import { describe, it, expect, vi, afterEach } from 'vitest'
import { InteractionDetector } from '../index'
import { TerminalOutputRedactor } from '../terminal-output'

const { log } = vi.hoisted(() => ({ log: vi.fn() }))
vi.mock('@logging/index', () => ({ createLogger: () => ({ info: log, error: log, debug: log, warn: log }) }))

describe('streaming command output protection', () => {
  afterEach(() => {
    vi.useRealTimers()
    log.mockClear()
  })

  it('handles every split of a literal echo, including retries and an interrupted echo', () => {
    const secret = 'a+b$[7]密码'
    for (let split = 0; split <= secret.length; split++) {
      const filter = new TerminalOutputRedactor()
      filter.protect(secret + '\r\n')
      filter.protect(secret + '2\n')
      const first = filter.filter('ok ' + secret.slice(0, split))
      expect(first).toBe('ok ')
      const second = filter.filter(secret.slice(split) + '2\n' + secret + '\nnext a+')
      expect(first + second + filter.finish()).toBe('ok ***\n***\nnext ***')
    }
  })

  it('releases mismatched prefixes, normal URLs and output from the next command unchanged', () => {
    const filter = new TerminalOutputRedactor()
    filter.protect('password')
    expect(filter.filter('pass') + filter.filter('ed https://example.test') + filter.finish()).toBe('passed https://example.test')
    expect(filter.filter('password\n')).toBe('password\n')
  })

  it('removes a URL credential before the split scheme, line, pause and LLM context limits can expose it', async () => {
    vi.useFakeTimers()
    const detector = new InteractionDetector('git fetch https://alice:commandSecret@example.test', 'cmd', {
      initialTimeout: 10,
      lineBufferMaxLength: 80,
      maxLlmContextLength: 40
    })
    const caller = vi.fn().mockResolvedValue({ needsInteraction: false, interactionType: 'freeform', promptHint: '' })
    detector.setLlmCaller(caller)
    detector.onOutput('origin https:/')
    detector.onOutput('/alice:partialSecret')
    await vi.advanceTimersByTimeAsync(10)
    detector.pause()
    detector.onOutput('x'.repeat(12000))
    detector.onOutput('finalSecret@example.test/repo.git\n')
    detector.resume()
    await vi.advanceTimersByTimeAsync(20)
    expect(caller).toHaveBeenCalledTimes(2)
    expect(caller.mock.calls[1][1]).toContain('***@example.test/repo.git')
    expect(JSON.stringify([caller.mock.calls, log.mock.calls])).not.toMatch(/commandSecret|partialSecret|finalSecret/)
    detector.dispose()
  })

  it('masks the user info before taking the 500-character tail, including a token-only URL', async () => {
    vi.useFakeTimers()
    const detector = new InteractionDetector('test', 'cmd', { initialTimeout: 10 })
    const caller = vi.fn().mockResolvedValue({ needsInteraction: false, interactionType: 'freeform', promptHint: '' })
    detector.setLlmCaller(caller)
    detector.onOutput('https://alice:' + 'X'.repeat(650) + 'test-secret@host/ https://' + 'T'.repeat(650) + '@host/repo')
    await vi.advanceTimersByTimeAsync(10)
    expect(caller.mock.calls[0][1]).toContain('https://alice:***@host/ https://***@host/repo')
    expect(JSON.stringify([caller.mock.calls, log.mock.calls])).not.toMatch(/test-secret|TTTTT/)
    detector.dispose()
  })

  it('keeps a partial password out of logs and model calls even during a pause between reads', async () => {
    vi.useFakeTimers()
    const filter = new TerminalOutputRedactor()
    const detector = new InteractionDetector('test', 'cmd', { initialTimeout: 10 })
    const caller = vi.fn().mockResolvedValue({ needsInteraction: false, interactionType: 'freeform', promptHint: '' })
    detector.setLlmCaller(caller)
    filter.protect('fictionalSecret\n')
    detector.onOutput(filter.filter('reply: fictional'))
    await vi.advanceTimersByTimeAsync(10)
    detector.onOutput(filter.filter('Secret\nok\n'))
    await vi.advanceTimersByTimeAsync(10)
    expect(caller.mock.calls.at(-1)?.[1]).toContain('***')
    expect(JSON.stringify([caller.mock.calls, log.mock.calls])).not.toContain('fictional')
    detector.dispose()
  })
})
