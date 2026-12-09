import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  instances: [] as any[],
  connectError: undefined as Error | undefined,
  createJumpHostTunnelByUuid: vi.fn(),
  createProxySocket: vi.fn(),
  setupJumpServerInteraction: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), on: vi.fn() }
}))

vi.mock('ssh2', async () => {
  const { EventEmitter } = await import('events')
  class Client extends EventEmitter {
    connectConfig: any
    connect = vi.fn((config: any) => {
      this.connectConfig = config
      if (mocks.connectError) throw mocks.connectError
    })
    shell = vi.fn((_opts: any, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, {}))
    end = vi.fn()
    constructor() {
      super()
      mocks.instances.push(this)
    }
  }
  return { Client }
})

vi.mock('../../proxy', () => ({ createProxySocket: mocks.createProxySocket }))
vi.mock('../../jumpHostResolver', () => ({ createJumpHostTunnelByUuid: mocks.createJumpHostTunnelByUuid }))
vi.mock('../../sshHandle', () => ({
  attemptSecondaryConnection: vi.fn(),
  keyboardInteractiveOpts: new Map(),
  sftpConnections: new Map(),
  connectionStatus: new Map()
}))
vi.mock('../interaction', () => ({ setupJumpServerInteraction: mocks.setupJumpServerInteraction }))
vi.mock('../mfa', () => ({ handleJumpServerKeyboardInteractive: vi.fn() }))

import { handleJumpServerConnection } from '../connectionManager'
import { jumpserverConnections } from '../state'

const baseInfo = {
  id: 'session-1',
  assetUuid: 'bastion-uuid',
  host: '10.1.1.1',
  port: 2222,
  username: 'ops',
  password: 'secret',
  targetIp: '172.16.0.5',
  needProxy: false,
  connIdentToken: ''
}

const createTunnel = () => ({ sock: { tunnel: true }, jumpClient: { end: vi.fn() } })

describe('JumpServer connection through a jump host', () => {
  beforeEach(() => {
    mocks.instances.length = 0
    mocks.connectError = undefined
    mocks.createJumpHostTunnelByUuid.mockReset()
    mocks.createProxySocket.mockReset()
    mocks.setupJumpServerInteraction.mockReset()
    jumpserverConnections.clear()
    // Resolve the connection promise as soon as the bastion shell is handed to the interaction layer.
    mocks.setupJumpServerInteraction.mockImplementation((...args: any[]) => args[7]({ status: 'connected', message: 'ok' }))
  })

  it('dials the bastion over the jump host tunnel and tears the tunnel down on close', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)

    const pending = handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid', needProxy: true, proxyConfig: { host: 'proxy' } })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]
    conn.emit('ready')

    await expect(pending).resolves.toEqual({ status: 'connected', message: 'ok' })
    expect(mocks.createJumpHostTunnelByUuid).toHaveBeenCalledWith('jump-uuid', '10.1.1.1', 2222)
    // The jump host takes precedence over the proxy, matching direct SSH assets.
    expect(mocks.createProxySocket).not.toHaveBeenCalled()
    expect(conn.connectConfig.sock).toBe(tunnel.sock)

    expect(tunnel.jumpClient.end).not.toHaveBeenCalled()
    conn.emit('close')
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('uses the default SSH port for the tunnel target when none is configured', async () => {
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(createTunnel())

    const pending = handleJumpServerConnection({ ...baseInfo, port: undefined, jumpHostUuid: 'jump-uuid' })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    mocks.instances[0].emit('ready')
    await pending

    expect(mocks.createJumpHostTunnelByUuid).toHaveBeenCalledWith('jump-uuid', '10.1.1.1', 22)
  })

  it('closes the tunnel when bastion credentials are missing', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)

    await expect(handleJumpServerConnection({ ...baseInfo, password: undefined, jumpHostUuid: 'jump-uuid' })).rejects.toThrow(
      'Missing authentication info'
    )
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
    expect(mocks.instances[0].connect).not.toHaveBeenCalled()
  })

  it('closes the tunnel when the bastion private key is malformed', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)

    await expect(handleJumpServerConnection({ ...baseInfo, privateKey: {} as unknown as string, jumpHostUuid: 'jump-uuid' })).rejects.toThrow(
      'Private key format error'
    )
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('opens the menu shell below the size at which JumpServer v5 starts its TUI', async () => {
    const existingConn = { shell: vi.fn((_opts: any, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, {})), sftp: vi.fn() }
    const supportsTui = (conn: { shell: ReturnType<typeof vi.fn> }) => {
      const [pty] = conn.shell.mock.calls[0]
      return pty.cols >= 80 && pty.rows >= 24
    }

    const pending = handleJumpServerConnection(baseInfo)
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    mocks.instances[0].emit('ready')
    await pending
    expect(supportsTui(mocks.instances[0])).toBe(false)

    jumpserverConnections.set('other-session', { conn: existingConn, jumpserverUuid: 'bastion-uuid' } as any)
    await handleJumpServerConnection(baseInfo)
    expect(supportsTui(existingConn)).toBe(false)
  })

  it('does not dial the jump host when an authenticated bastion connection is reused', async () => {
    const existingConn = { shell: vi.fn((_opts: any, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, {})), sftp: vi.fn() }
    jumpserverConnections.set('other-session', { conn: existingConn, jumpserverUuid: 'bastion-uuid' } as any)

    await expect(handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })).resolves.toEqual({ status: 'connected', message: 'ok' })

    expect(mocks.createJumpHostTunnelByUuid).not.toHaveBeenCalled()
    expect(existingConn.shell).toHaveBeenCalledTimes(1)
    expect(mocks.instances).toHaveLength(0)
  })

  it('closes the tunnel when a reusable bastion connection appears while the tunnel is being created', async () => {
    const tunnel = createTunnel()
    const existingConn = { shell: vi.fn((_opts: any, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, {})), sftp: vi.fn() }
    mocks.createJumpHostTunnelByUuid.mockImplementation(async () => {
      jumpserverConnections.set('other-session', { conn: existingConn, jumpserverUuid: 'bastion-uuid' } as any)
      return tunnel
    })

    await expect(handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })).resolves.toEqual({ status: 'connected', message: 'ok' })

    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
    expect(existingConn.shell).toHaveBeenCalledTimes(1)
    expect(mocks.instances).toHaveLength(0)
  })

  it('closes the tunnel when the bastion connect throws synchronously', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)
    mocks.connectError = new Error('Cannot parse privateKey')

    await expect(handleJumpServerConnection({ ...baseInfo, privateKey: 'not-a-key', jumpHostUuid: 'jump-uuid' })).rejects.toThrow(
      'Cannot parse privateKey'
    )
    expect(tunnel.jumpClient.end).toHaveBeenCalled()
  })

  it('still connects through the proxy when no jump host is configured', async () => {
    const proxySock = { proxy: true }
    mocks.createProxySocket.mockResolvedValue(proxySock)

    const pending = handleJumpServerConnection({ ...baseInfo, assetUuid: undefined, needProxy: true, proxyConfig: { host: 'proxy' } })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]
    conn.emit('ready')
    await pending

    expect(mocks.createJumpHostTunnelByUuid).not.toHaveBeenCalled()
    expect(conn.connectConfig.sock).toBe(proxySock)
    // No jump tunnel to close; the close handler must be a no-op.
    expect(() => conn.emit('close')).not.toThrow()
  })
})
