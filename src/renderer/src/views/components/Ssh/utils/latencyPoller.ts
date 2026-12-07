import { ref } from 'vue'

export const LATENCY_POLL_INTERVAL_MS = 10_000

interface LatencyApi {
  getSshLatency: (payload: { id: string }) => Promise<{ success: boolean; latencyMs: number | null }>
}

/**
 * Samples the SSH round-trip time on an interval. `getId` returns null while
 * there is nothing to measure (disconnected, local shell, hidden tab), which
 * clears the value instead of leaving a stale number on screen.
 */
export const createLatencyPoller = (api: LatencyApi, getId: () => string | null, intervalMs = LATENCY_POLL_INTERVAL_MS) => {
  const latencyMs = ref<number | null>(null)
  let timer: ReturnType<typeof setInterval> | null = null

  const sample = async (): Promise<void> => {
    const id = getId()
    if (!id) {
      latencyMs.value = null
      return
    }
    try {
      const result = await api.getSshLatency({ id })
      latencyMs.value = result.success ? result.latencyMs : null
    } catch {
      latencyMs.value = null
    }
  }

  const start = (): void => {
    if (timer) return
    void sample()
    timer = setInterval(() => void sample(), intervalMs)
  }

  const stop = (): void => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    latencyMs.value = null
  }

  return { latencyMs, sample, start, stop }
}
