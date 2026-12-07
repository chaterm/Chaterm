import { ipcMain } from 'electron'

// ssh2 exposes no public round-trip probe. Its keepalive sends a
// keepalive@openssh.com global request through `_protocol.ping()` and resolves
// the reply through the FIFO `_callbacks` queue, so pairing a queued callback
// with a ping measures exactly one round trip without opening a channel.
interface PingableConnection {
  _protocol?: { ping?: () => void }
  _callbacks?: Array<(...args: unknown[]) => void>
}

export const measureSshLatency = (conn: unknown, timeoutMs = 5000, now: () => number = Date.now): Promise<number | null> => {
  const target = conn as PingableConnection | null | undefined
  const protocol = target?._protocol
  const callbacks = target?._callbacks
  if (!protocol || typeof protocol.ping !== 'function' || !Array.isArray(callbacks)) {
    return Promise.resolve(null)
  }

  return new Promise((resolve) => {
    const startedAt = now()
    const timer = setTimeout(() => resolve(null), timeoutMs)
    callbacks.push(() => {
      clearTimeout(timer)
      resolve(Math.max(0, Math.round(now() - startedAt)))
    })
    try {
      protocol.ping!()
    } catch {
      // The socket is already gone. Drop our callback so the queue stays
      // aligned with the requests that were really sent.
      callbacks.pop()
      clearTimeout(timer)
      resolve(null)
    }
  })
}

export const registerLatencyHandler = (getConnection: (id: string) => unknown): void => {
  ipcMain.handle('ssh:latency:get', async (_event, payload: { id?: unknown }) => {
    const id = payload?.id
    if (typeof id !== 'string') return { success: false, latencyMs: null }
    const latencyMs = await measureSshLatency(getConnection(id))
    return { success: latencyMs !== null, latencyMs }
  })
}
