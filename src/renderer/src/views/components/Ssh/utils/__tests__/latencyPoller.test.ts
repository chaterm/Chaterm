import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLatencyPoller } from '../latencyPoller'

describe('createLatencyPoller', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('samples immediately and then on every interval', async () => {
    const api = { getSshLatency: vi.fn().mockResolvedValueOnce({ success: true, latencyMs: 12 }).mockResolvedValue({ success: true, latencyMs: 30 }) }
    const poller = createLatencyPoller(api, () => 'conn-1', 1000)

    poller.start()
    poller.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(poller.latencyMs.value).toBe(12)

    await vi.advanceTimersByTimeAsync(1000)
    expect(poller.latencyMs.value).toBe(30)
    expect(api.getSshLatency).toHaveBeenCalledTimes(2)
    expect(api.getSshLatency).toHaveBeenLastCalledWith({ id: 'conn-1' })

    poller.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.getSshLatency).toHaveBeenCalledTimes(2)
    expect(poller.latencyMs.value).toBeNull()
  })

  it('clears the value while there is nothing to measure', async () => {
    let id: string | null = 'conn-1'
    const api = { getSshLatency: vi.fn().mockResolvedValue({ success: true, latencyMs: 12 }) }
    const poller = createLatencyPoller(api, () => id, 1000)

    await poller.sample()
    expect(poller.latencyMs.value).toBe(12)

    id = null
    await poller.sample()
    expect(poller.latencyMs.value).toBeNull()
    expect(api.getSshLatency).toHaveBeenCalledTimes(1)
  })

  it('clears the value when the probe fails or throws', async () => {
    const api = {
      getSshLatency: vi
        .fn()
        .mockResolvedValueOnce({ success: true, latencyMs: 12 })
        .mockResolvedValueOnce({ success: false, latencyMs: null })
        .mockResolvedValueOnce({ success: true, latencyMs: 15 })
        .mockRejectedValueOnce(new Error('ipc closed'))
    }
    const poller = createLatencyPoller(api, () => 'conn-1')

    await poller.sample()
    await poller.sample()
    expect(poller.latencyMs.value).toBeNull()

    await poller.sample()
    expect(poller.latencyMs.value).toBe(15)
    await poller.sample()
    expect(poller.latencyMs.value).toBeNull()
  })

  it('can be stopped before it was started', () => {
    const poller = createLatencyPoller({ getSshLatency: vi.fn() }, () => null)

    expect(() => poller.stop()).not.toThrow()
  })
})
