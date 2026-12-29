import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { InteractionDetector } from '../index'

describe('InteractionDetector silence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('treats a separately delivered colon as part of the password prompt, including after full-screen exit', () => {
    const detector = new InteractionDetector('script', 'cmd')
    const prompt = vi.fn()
    detector.on('interaction-needed', prompt)
    detector.onOutput('\x1b[?1049h')
    detector.onOutput('\x1b[?1049l')
    detector.onOutput('Password')
    detector.onOutput(': ')
    expect(prompt).toHaveBeenCalledWith(expect.objectContaining({ interactionType: 'password' }))
    detector.dispose()
  })

  it('does not stop a background job for log entries, section titles, silence or a stale model reply', async () => {
    const detector = new InteractionDetector('tail -f deploy.log', 'cmd')
    const stop = vi.fn()
    const { promise, resolve } = Promise.withResolvers<{ needsInteraction: boolean; interactionType: 'freeform'; promptHint: string }>()
    detector.setLlmCaller(() => promise)
    detector.onOutput('processing\n')
    await vi.advanceTimersByTimeAsync(5000)
    expect(detector.watchInBackground(stop).success).toBe(true)
    resolve({ needsInteraction: true, interactionType: 'freeform', promptHint: 'stale' })
    await vi.advanceTimersByTimeAsync(100)
    detector.onOutput('NAME\n')
    detector.onOutput('Password: updated successfully\n')
    detector.onOutput('INFO: Continue? [Y/n]\n')
    await vi.advanceTimersByTimeAsync(30000)
    expect(stop).not.toHaveBeenCalled()
    detector.onOutput('Continue? [Y/n] ')
    expect(stop).toHaveBeenCalledOnce()
    detector.dispose()
  })

  it('keeps polling instead of prompting when the output stays unchanged', async () => {
    const detector = new InteractionDetector('fuser -m /mnt/data', 'cmd_silence')
    const llmCaller = vi.fn().mockResolvedValue({ needsInteraction: false, interactionType: 'freeform', promptHint: '' })
    detector.setLlmCaller(llmCaller)
    const requests: unknown[] = []
    detector.on('interaction-needed', (req) => requests.push(req))

    detector.onOutput('scanning mounts\n')
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)

    // The unchanged output is checked once; silence by itself never opens the input panel
    expect(llmCaller).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(0)

    detector.dispose()
  })

  it('retries unchanged output after a network failure until the manual-input fallback appears', async () => {
    const detector = new InteractionDetector('fuser -m /mnt/data', 'cmd_network')
    const llmCaller = vi.fn().mockRejectedValue(new Error('network unreachable'))
    detector.setLlmCaller(llmCaller)
    const requests: Array<{ interactionType: string }> = []
    detector.on('interaction-needed', (req) => requests.push(req))

    detector.onOutput('scanning mounts\n')
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)

    // Each failed check is retried on the same output until maxNetworkFails is reached
    expect(llmCaller).toHaveBeenCalledTimes(3)
    expect(requests.map((r) => r.interactionType)).toEqual(['freeform'])

    detector.dispose()
  })

  it('keeps detecting after a free-text prompt without re-checking the same output', async () => {
    const detector = new InteractionDetector('./setup.sh', 'cmd_freeform')
    const llmCaller = vi
      .fn()
      .mockResolvedValueOnce({ needsInteraction: true, interactionType: 'freeform', promptHint: 'name' })
      .mockResolvedValue({ needsInteraction: false, interactionType: 'freeform', promptHint: '' })
    detector.setLlmCaller(llmCaller)
    const requests: Array<{ interactionType: string }> = []
    detector.on('interaction-needed', (req) => requests.push(req))

    detector.onOutput('Project name\n')
    await vi.advanceTimersByTimeAsync(5000)

    expect(requests.map((r) => r.interactionType)).toEqual(['freeform'])
    expect(detector.getState().isPaused).toBe(false)

    // The reported output does not trigger another LLM call or prompt
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
    expect(llmCaller).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(1)

    // A later prompt is still detected
    detector.onOutput('[sudo] password for dsd:')
    expect(requests.map((r) => r.interactionType)).toEqual(['freeform', 'password'])
    expect(detector.getState().isPaused).toBe(true)

    detector.dispose()
  })
})
