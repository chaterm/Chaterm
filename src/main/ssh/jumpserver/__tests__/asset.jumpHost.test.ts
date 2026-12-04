import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  instances: [] as any[],
  connectError: undefined as Error | undefined,
  createJumpHostTunnel: vi.fn()
}))

vi.mock('ssh2', async () => {
  const { EventEmitter } = await import('events')
  class Client extends EventEmitter {
    connectConfig: any
    connect = vi.fn((config: any) => {
      this.connectConfig = config
      if (mocks.connectError) throw mocks.connectError
    })
    end = vi.fn()
    constructor() {
      super()
      mocks.instances.push(this)
    }
  }
  return { Client }
})

vi.mock('../connectionManager', () => ({
  getPackageInfo: () => ({ name: 'chaterm', version: 'test' })
}))
vi.mock('../../jumpHost', () => ({ createJumpHostTunnel: mocks.createJumpHostTunnel }))

import JumpServerClient from '../asset'

const jumpHostAuth = { host: '10.0.0.2', port: 22, username: 'jump', password: 'jump-secret' }

describe('JumpServer asset refresh through a jump host', () => {
  beforeEach(() => {
    mocks.instances.length = 0
    mocks.connectError = undefined
    mocks.createJumpHostTunnel.mockReset()
  })

  it('dials the bastion over the jump host tunnel and tears it down with the connection', async () => {
    const tunnel = { sock: { tunnel: true }, jumpClient: { end: vi.fn() } }
    mocks.createJumpHostTunnel.mockResolvedValue(tunnel)
    const client = new JumpServerClient({ host: '10.1.1.1', username: 'ops', password: 'secret', jumpHostAuth })

    const pending = client.connect()
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]

    expect(mocks.createJumpHostTunnel).toHaveBeenCalledWith(jumpHostAuth, '10.1.1.1', 22)
    expect(conn.connectConfig.sock).toBe(tunnel.sock)

    conn.emit('error', new Error('handshake failed'))
    await expect(pending).rejects.toThrow('handshake failed')
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('closes the tunnel when bastion credentials are missing', async () => {
    const tunnel = { sock: {}, jumpClient: { end: vi.fn() } }
    mocks.createJumpHostTunnel.mockResolvedValue(tunnel)
    const client = new JumpServerClient({ host: '10.1.1.1', port: 2222, username: 'ops', jumpHostAuth })

    await expect(client.connect()).rejects.toThrow('Missing authentication info')
    expect(mocks.createJumpHostTunnel).toHaveBeenCalledWith(jumpHostAuth, '10.1.1.1', 2222)
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
    expect(mocks.instances).toHaveLength(0)
  })

  it('closes the tunnel when the bastion connect throws synchronously', async () => {
    const tunnel = { sock: {}, jumpClient: { end: vi.fn() } }
    mocks.createJumpHostTunnel.mockResolvedValue(tunnel)
    mocks.connectError = new Error('Cannot parse privateKey')
    const client = new JumpServerClient({ host: '10.1.1.1', username: 'ops', privateKey: 'not-a-key', jumpHostAuth })

    await expect(client.connect()).rejects.toThrow('Cannot parse privateKey')
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('connects directly when no jump host is configured', async () => {
    const client = new JumpServerClient({ host: '10.1.1.1', username: 'ops', password: 'secret' })

    const pending = client.connect()
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]

    expect(mocks.createJumpHostTunnel).not.toHaveBeenCalled()
    expect(conn.connectConfig.sock).toBeUndefined()

    conn.emit('error', new Error('handshake failed'))
    await expect(pending).rejects.toThrow('handshake failed')
  })
})
