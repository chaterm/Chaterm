import { describe, expect, it } from 'vitest'
import { canReconnectManually } from '../reconnectBanner'

describe('canReconnectManually', () => {
  it('offers a manual reconnect when nothing is connecting', () => {
    expect(canReconnectManually({ status: 'disconnected' })).toBe(true)
    expect(canReconnectManually({ status: 'waitingRetry', seconds: 4 })).toBe(true)
    expect(canReconnectManually({ status: 'failed', max: 3 })).toBe(true)
  })

  it('hides it while a connect is running or the network is down', () => {
    expect(canReconnectManually({ status: 'connecting' })).toBe(false)
    expect(canReconnectManually({ status: 'attempting', current: 1, max: 3 })).toBe(false)
    expect(canReconnectManually({ status: 'offline' })).toBe(false)
  })
})
