import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRequire, Module } from 'module'

const require = createRequire(import.meta.url)
const electronPath = require.resolve('electron')
const mockElectronModule = new Module(electronPath)
mockElectronModule.filename = electronPath
mockElectronModule.loaded = true
mockElectronModule.exports = {
  ipcMain: { once: vi.fn(), removeAllListeners: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] }
}
require.cache[electronPath] = mockElectronModule

const mocks = vi.hoisted(() => ({
  instances: [] as any[],
  connectError: undefined as Error | undefined,
  createJumpHostTunnelByUuid: vi.fn(),
  createProxySocket: vi.fn(),
  globalJumpserverConnections: new Map<string, any>()
}))

vi.mock('electron', () => ({
  ipcMain: { once: vi.fn(), removeAllListeners: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] }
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

vi.mock('../../../../index', () => ({ getUserConfigFromRenderer: vi.fn() }))
vi.mock('../../../../ssh/proxy', () => ({ createProxySocket: mocks.createProxySocket }))
vi.mock('../../../../ssh/jumpHostResolver', () => ({ createJumpHostTunnelByUuid: mocks.createJumpHostTunnelByUuid }))
vi.mock('../../../../ssh/jumpserver/userSelection', () => ({ handleJumpServerUserSelectionWithWindow: vi.fn() }))
vi.mock('../../../../ssh/jumpserverHandle', () => ({ jumpserverConnections: mocks.globalJumpserverConnections }))

import { handleJumpServerConnection, jumpserverConnections } from '../jumpserverHandle'

const baseInfo = {
  id: 'agent-session-1',
  host: '10.1.1.1',
  port: 2222,
  username: 'ops',
  password: 'secret',
  targetIp: '172.16.0.5',
  needProxy: false,
  proxyName: '',
  assetUuid: 'bastion-uuid'
}

const createTunnel = () => ({ sock: { tunnel: true }, jumpClient: { end: vi.fn() } })

describe('agent JumpServer connection through a jump host', () => {
  beforeEach(() => {
    mocks.instances.length = 0
    mocks.connectError = undefined
    mocks.createJumpHostTunnelByUuid.mockReset()
    mocks.createProxySocket.mockReset()
    mocks.globalJumpserverConnections.clear()
    jumpserverConnections.clear()
  })

  it('dials the bastion over the jump host tunnel and tears the tunnel down on error', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)

    const pending = handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid', needProxy: true, proxyName: 'corp' })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]

    expect(mocks.createJumpHostTunnelByUuid).toHaveBeenCalledWith('jump-uuid', '10.1.1.1', 2222)
    expect(mocks.createProxySocket).not.toHaveBeenCalled()
    expect(conn.connectConfig.sock).toBe(tunnel.sock)

    conn.emit('error', new Error('handshake failed'))
    await expect(pending).rejects.toThrow('JumpServer connection failed: handshake failed')
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('uses the default SSH port for the tunnel target when none is configured', async () => {
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(createTunnel())

    const pending = handleJumpServerConnection({ ...baseInfo, port: undefined, assetUuid: undefined, jumpHostUuid: 'jump-uuid' })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    mocks.instances[0].emit('error', new Error('handshake failed'))
    await expect(pending).rejects.toThrow('handshake failed')

    expect(mocks.createJumpHostTunnelByUuid).toHaveBeenCalledWith('jump-uuid', '10.1.1.1', 22)
  })

  it('closes the tunnel when bastion credentials are missing', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)

    await expect(handleJumpServerConnection({ ...baseInfo, password: undefined, jumpHostUuid: 'jump-uuid' })).rejects.toThrow(
      'Missing authentication information'
    )
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('closes the tunnel when the bastion private key is malformed', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)

    await expect(handleJumpServerConnection({ ...baseInfo, privateKey: {} as unknown as string, jumpHostUuid: 'jump-uuid' })).rejects.toThrow(
      'Private key format error'
    )
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('does not dial the jump host when the session already has a connection', async () => {
    jumpserverConnections.set(baseInfo.id, {})

    await expect(handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })).resolves.toMatchObject({ status: 'connected' })
    expect(mocks.createJumpHostTunnelByUuid).not.toHaveBeenCalled()
  })

  it('does not dial the jump host when an authenticated bastion connection can be shared', async () => {
    const sharedConn = { shell: vi.fn((_opts: unknown, cb: (err: Error) => void) => cb(new Error('shell refused'))) }
    mocks.globalJumpserverConnections.set('terminal-session', { conn: sharedConn, jumpserverUuid: 'bastion-uuid' })

    await expect(handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })).rejects.toThrow('shell refused')
    expect(mocks.createJumpHostTunnelByUuid).not.toHaveBeenCalled()
    expect(mocks.instances).toHaveLength(0)
  })

  it('closes the tunnel when the session connection appears while the tunnel is being created', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockImplementation(async () => {
      jumpserverConnections.set(baseInfo.id, {})
      return tunnel
    })

    await expect(handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })).resolves.toMatchObject({ status: 'connected' })
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
    expect(mocks.instances).toHaveLength(0)
  })

  it('closes the tunnel when a shareable bastion connection appears while the tunnel is being created', async () => {
    const tunnel = createTunnel()
    const sharedConn = { shell: vi.fn((_opts: unknown, cb: (err: Error) => void) => cb(new Error('shell refused'))) }
    mocks.createJumpHostTunnelByUuid.mockImplementation(async () => {
      mocks.globalJumpserverConnections.set('terminal-session', { conn: sharedConn, jumpserverUuid: 'bastion-uuid' })
      return tunnel
    })

    await expect(handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })).rejects.toThrow('shell refused')
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
    expect(mocks.instances).toHaveLength(0)
  })

  it('ends the new bastion connection when the shell channel is refused', async () => {
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(createTunnel())

    const pending = handleJumpServerConnection({ ...baseInfo, jumpHostUuid: 'jump-uuid' })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]
    conn.shell = vi.fn((_opts: unknown, cb: (err: Error) => void) => cb(new Error('channel refused')))
    conn.emit('ready')

    await expect(pending).rejects.toThrow('Shell creation failed: channel refused')
    expect(conn.end).toHaveBeenCalledTimes(1)
  })

  it('closes the tunnel when the bastion connect throws synchronously', async () => {
    const tunnel = createTunnel()
    mocks.createJumpHostTunnelByUuid.mockResolvedValue(tunnel)
    mocks.connectError = new Error('Cannot parse privateKey')

    await expect(handleJumpServerConnection({ ...baseInfo, privateKey: 'not-a-key', jumpHostUuid: 'jump-uuid' })).rejects.toThrow(
      'Cannot parse privateKey'
    )
    expect(tunnel.jumpClient.end).toHaveBeenCalledTimes(1)
  })

  it('still connects through the proxy when no jump host is configured', async () => {
    const proxySock = { proxy: true }
    mocks.createProxySocket.mockResolvedValue(proxySock)

    const pending = handleJumpServerConnection({ ...baseInfo, needProxy: true, proxyName: 'corp', proxyConfig: { host: 'proxy' } as any })
    await vi.waitFor(() => expect(mocks.instances).toHaveLength(1))
    const conn = mocks.instances[0]

    expect(mocks.createJumpHostTunnelByUuid).not.toHaveBeenCalled()
    expect(conn.connectConfig.sock).toBe(proxySock)

    conn.emit('error', new Error('handshake failed'))
    await expect(pending).rejects.toThrow('handshake failed')
  })
})

describe('agent JumpServer connection to an asset sharing its IP with another asset', () => {
  beforeEach(() => {
    mocks.globalJumpserverConnections.clear()
    jumpserverConnections.clear()
  })

  it('selects the asset by name when JumpServer lists several assets for the IP', async () => {
    const { EventEmitter } = await import('events')
    const stream: any = new EventEmitter()
    stream.stderr = new EventEmitter()
    stream.write = vi.fn()
    stream.end = vi.fn()
    const sharedConn = { shell: vi.fn((_opts: unknown, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, stream)) }
    mocks.globalJumpserverConnections.set('terminal-session', { conn: sharedConn, jumpserverUuid: 'bastion-uuid' })

    const pending = handleJumpServerConnection({ ...baseInfo, targetHostname: 'host-5' })
    await vi.waitFor(() => expect(sharedConn.shell).toHaveBeenCalled())

    stream.emit('data', Buffer.from('Opt> '))
    expect(stream.write).toHaveBeenLastCalledWith('172.16.0.5\r')

    stream.emit(
      'data',
      Buffer.from(
        [
          '  ID | NAME    | ADDRESS    | PLATFORM | ORGANIZATION | COMMENT',
          '-----+---------+------------+----------+--------------+--------',
          '  1  | mysql-5 | 172.16.0.5 | MySQL    | Default      |',
          '  2  | host-5  | 172.16.0.5 | Linux    | Default      |',
          '[Host]> '
        ].join('\r\n')
      )
    )
    expect(stream.write).toHaveBeenLastCalledWith('2\r')

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toMatchObject({ status: 'connected' })
  })
})

describe('agent JumpServer v5 text mode', () => {
  beforeEach(() => {
    mocks.globalJumpserverConnections.clear()
    jumpserverConnections.clear()
  })

  const openSharedShell = async () => {
    const { EventEmitter } = await import('events')
    const stream: any = new EventEmitter()
    stream.stderr = new EventEmitter()
    stream.write = vi.fn()
    stream.end = vi.fn()
    const sharedConn = { shell: vi.fn((_opts: unknown, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, stream)) }
    mocks.globalJumpserverConnections.set('terminal-session', { conn: sharedConn, jumpserverUuid: 'bastion-uuid' })

    const pending = handleJumpServerConnection({ ...baseInfo, targetHostname: 'host-5' })
    await vi.waitFor(() => expect(sharedConn.shell).toHaveBeenCalled())
    return { stream, sharedConn, pending }
  }

  it('opens the menu shell below the size at which JumpServer v5 starts its TUI', async () => {
    const { stream, sharedConn, pending } = await openSharedShell()

    const [pty] = sharedConn.shell.mock.calls[0] as unknown as [{ cols: number; rows: number }]
    expect(pty.cols < 80 || pty.rows < 24).toBe(true)

    stream.emit('data', Buffer.from('Opt> '))
    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toMatchObject({ status: 'connected' })
  })

  it('selects the asset only once when a failed connection attempt lists the assets again', async () => {
    const { stream, pending } = await openSharedShell()
    const list = [
      '  Number | Name    | Address    | Platform | Organization | Comment',
      '---------+---------+------------+----------+--------------+--------',
      '  1      | mysql-5 | 172.16.0.5 | MySQL    | Default      |',
      '  2      | host-5  | 172.16.0.5 | Linux    | Default      |',
      'Asset> '
    ].join('\r\n')

    stream.emit('data', Buffer.from('Opt> '))
    stream.emit('data', Buffer.from(list))
    stream.emit('data', Buffer.from(list))
    expect(stream.write.mock.calls).toEqual([['172.16.0.5\r'], ['2\r']])

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toMatchObject({ status: 'connected' })
  })

  it('fails when a rejected password returns to the account choice', async () => {
    const { stream, pending } = await openSharedShell()

    stream.emit('data', Buffer.from('Opt> '))
    stream.emit('data', Buffer.from("root's password: "))
    stream.emit('data', Buffer.from('Connection failed\r\nAccount> '))

    await expect(pending).rejects.toThrow('password authentication failed')
  })
})
