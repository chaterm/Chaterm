import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const handlers = vi.hoisted(() => new Map<string, (event: unknown, payload?: any) => any>())

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn((channel: string, handler: (event: unknown, payload?: any) => any) => handlers.set(channel, handler)) }
}))

import { measureSshLatency, registerLatencyHandler } from '../latency'

// Mirrors the two ssh2 internals the probe relies on: ping() sends the global
// request and the reply pops the oldest queued callback.
const createFakeConnection = () => {
  const conn = {
    _callbacks: [] as Array<() => void>,
    _protocol: { ping: vi.fn() },
    reply() {
      conn._callbacks.shift()?.()
    }
  }
  return conn
}

describe('measureSshLatency', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('measures the time between the ping and its reply', async () => {
    const conn = createFakeConnection()
    let clock = 1000
    const result = measureSshLatency(conn, 5000, () => clock)

    expect(conn._protocol.ping).toHaveBeenCalledTimes(1)
    clock = 1042
    conn.reply()

    await expect(result).resolves.toBe(42)
  })

  it('returns null for a connection without the ssh2 ping internals', async () => {
    await expect(measureSshLatency(undefined)).resolves.toBeNull()
    await expect(measureSshLatency({ _protocol: {}, _callbacks: [] })).resolves.toBeNull()
    await expect(measureSshLatency({ _protocol: { ping: () => {} } })).resolves.toBeNull()
  })

  it('returns null when no reply arrives before the timeout', async () => {
    const conn = createFakeConnection()
    const result = measureSshLatency(conn, 5000)

    vi.advanceTimersByTime(5000)

    await expect(result).resolves.toBeNull()
    // A late reply must not throw or change the settled result.
    expect(() => conn.reply()).not.toThrow()
  })

  it('removes its callback when the ping cannot be sent', async () => {
    const conn = createFakeConnection()
    conn._protocol.ping.mockImplementation(() => {
      throw new Error('socket closed')
    })

    await expect(measureSshLatency(conn)).resolves.toBeNull()
    expect(conn._callbacks).toHaveLength(0)
  })
})

describe('ssh:latency:get', () => {
  it('reports the latency of the connection that owns the id', async () => {
    const conn = createFakeConnection()
    conn._protocol.ping.mockImplementation(() => conn.reply())
    const getConnection = vi.fn((id: string) => (id === 'conn-1' ? conn : undefined))
    registerLatencyHandler(getConnection)
    const handler = handlers.get('ssh:latency:get')!

    // The reply is immediate, but the wall clock may tick between the two reads.
    const result = await handler({}, { id: 'conn-1' })
    expect(result.success).toBe(true)
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
    expect(result.latencyMs).toBeLessThan(1000)
    await expect(handler({}, { id: 'unknown' })).resolves.toEqual({ success: false, latencyMs: null })
  })

  it('rejects a payload without a string id', async () => {
    const getConnection = vi.fn()
    registerLatencyHandler(getConnection)

    await expect(handlers.get('ssh:latency:get')!({}, { id: 42 })).resolves.toEqual({ success: false, latencyMs: null })
    await expect(handlers.get('ssh:latency:get')!({}, undefined)).resolves.toEqual({ success: false, latencyMs: null })
    expect(getConnection).not.toHaveBeenCalled()
  })
})
