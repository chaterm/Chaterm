import { EventEmitter } from 'events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ createJumpServerExecStream: vi.fn(), selectUser: vi.fn() }))

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('../userSelection', () => ({ handleJumpServerUserSelectionWithEvent: mocks.selectUser }))
vi.mock('../streamManager', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../streamManager')>()),
  createJumpServerExecStream: mocks.createJumpServerExecStream
}))

import { setupJumpServerInteraction } from '../interaction'
import { navigateToJumpServerAsset } from '../streamManager'
import { jumpserverConnections, jumpserverExecStreams } from '../state'

const createStream = () => {
  const stream: any = new EventEmitter()
  stream.stderr = new EventEmitter()
  stream.write = vi.fn()
  stream.end = vi.fn()
  return stream
}

const emit = (stream: any, lines: string[]) => stream.emit('data', Buffer.from(lines.join('\r\n')))

// Text mode output of JumpServer v5: localized headers, "Asset>" and "Account>" prompts.
const sameAddressList = [
  '  序号 | 名称    | 地址       | 平台  | 组织    | 备注',
  '-------+---------+------------+-------+---------+------',
  '  1    | mysql-5 | 172.16.0.5 | MySQL | Default |',
  '  2    | host-5  | 172.16.0.5 | Linux | Default |',
  '搜索：172.16.0.5                          1-2 / 可连接 2 / 总数 2',
  'Asset> '
]

const accountList = (rows: string[]) => [
  '  序号 | 名称      | 用户名',
  '-------+-----------+----------',
  ...rows,
  '当前资产：host-5(172.16.0.5) · 协议: ssh',
  '[序号] 选择账号 · [b] 返回资产列表 · [?] 查看帮助 · [exit] 结束会话',
  'Account> '
]

const connectionInfo: any = {
  id: 'session-1',
  host: '10.1.1.1',
  username: 'ops',
  password: 'secret',
  targetIp: '172.16.0.5',
  targetHostname: 'host-5'
}

const startInteraction = (stream: any) =>
  new Promise((resolve, reject) => {
    const event: any = { sender: { send: vi.fn() } }
    setupJumpServerInteraction(stream, connectionInfo, 'session-1', 'bastion-uuid', { end: vi.fn() } as any, event, vi.fn(), resolve, reject)
  })

describe('JumpServer v5 text mode navigation', () => {
  beforeEach(() => {
    jumpserverConnections.clear()
    jumpserverExecStreams.clear()
    mocks.selectUser.mockReset()
    mocks.createJumpServerExecStream.mockReset()
    mocks.createJumpServerExecStream.mockRejectedValue(new Error('exec unavailable'))
  })

  it('picks the asset and the account on the terminal shell and remembers the account itself', async () => {
    const stream = createStream()
    mocks.selectUser.mockResolvedValue(2)
    const pending = startInteraction(stream)

    stream.emit('data', Buffer.from('Opt> '))
    expect(stream.write).toHaveBeenLastCalledWith('172.16.0.5\r')

    emit(stream, sameAddressList)
    expect(stream.write).toHaveBeenLastCalledWith('2\r')

    emit(stream, accountList(['  1    | developer | dev_user', '  2    | admin     | root']))
    expect(mocks.selectUser).toHaveBeenCalledWith(expect.anything(), 'session-1', [
      { id: 1, name: 'developer', username: 'dev_user' },
      { id: 2, name: 'admin', username: 'root' }
    ])
    await vi.waitFor(() => expect(stream.write).toHaveBeenCalledTimes(3))
    expect(stream.write).toHaveBeenLastCalledWith('2\r')

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toMatchObject({ status: 'connected' })
    expect(jumpserverConnections.get('session-1')?.navigationPath).toMatchObject({
      selectedUserId: 2,
      selectedUser: { name: 'admin', username: 'root' }
    })
  })

  it('selects the asset only once when a failed connection attempt lists the assets again', async () => {
    const stream = createStream()
    startInteraction(stream).catch(() => {})

    stream.emit('data', Buffer.from('Opt> '))
    emit(stream, sameAddressList)
    emit(stream, sameAddressList)

    expect(stream.write.mock.calls).toEqual([['172.16.0.5\r'], ['2\r']])
  })

  it('selects the asset only once on the exec stream', async () => {
    const stream = createStream()
    navigateToJumpServerAsset(stream, '172.16.0.5', { needsPassword: false }, 'bastion-uuid', 'host-5').catch(() => {})

    stream.emit('data', Buffer.from('Opt> '))
    emit(stream, sameAddressList)
    emit(stream, sameAddressList)

    expect(stream.write.mock.calls).toEqual([['172.16.0.5\r'], ['2\r']])
    // Stop the navigation timeout.
    stream.emit('close')
  })

  it('reports a missing asset when the search result is empty', async () => {
    const stream = createStream()
    const pending = startInteraction(stream)

    stream.emit('data', Buffer.from('Opt> '))
    emit(stream, ['172.16.0.5', '未找到符合当前条件的资产', '[b] 返回帮助页 · [?] 查看帮助 · [exit] 结束会话', 'Asset> '])

    await expect(pending).rejects.toMatchObject({ messageKey: 'ssh.jumpserver.assetNotFound' })
  })

  it('fails when a rejected password returns to the account choice', async () => {
    const stream = createStream()
    const pending = startInteraction(stream)

    stream.emit('data', Buffer.from('Opt> '))
    stream.emit('data', Buffer.from("root's password: "))
    emit(stream, ['Connection failed', '[序号] 选择账号 · [b] 返回资产列表', 'Account> '])

    await expect(pending).rejects.toThrow('password authentication failed')
  })

  it('selects the remembered account on the exec stream under the number it is listed with now', async () => {
    const stream = createStream()
    const navigationPath = { needsPassword: false, selectedUserId: 2, selectedUser: { name: 'admin', username: 'root' } }
    const pending = navigateToJumpServerAsset(stream, '172.16.0.5', navigationPath, 'bastion-uuid', 'host-5')

    stream.emit('data', Buffer.from('Opt> '))
    // The account used last is listed first.
    emit(stream, accountList(['  1    | admin     | root', '  2    | developer | dev_user']))
    expect(stream.write).toHaveBeenLastCalledWith('1\r')

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toBeUndefined()
  })

  it('falls back to the remembered number on the exec stream when the account is not listed', async () => {
    const stream = createStream()
    const navigationPath = { needsPassword: false, selectedUserId: 2, selectedUser: { name: 'removed', username: 'removed' } }
    const pending = navigateToJumpServerAsset(stream, '172.16.0.5', navigationPath, 'bastion-uuid', 'host-5')

    stream.emit('data', Buffer.from('Opt> '))
    emit(stream, accountList(['  1    | admin     | root', '  2    | developer | dev_user']))
    expect(stream.write).toHaveBeenLastCalledWith('2\r')

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toBeUndefined()
  })

  it('opens the exec shell below the size at which JumpServer v5 starts its TUI', async () => {
    const { createJumpServerExecStream } = await vi.importActual<typeof import('../streamManager')>('../streamManager')
    const stream = createStream()
    const shell = vi.fn((_pty: { cols: number; rows: number }, cb: (err: Error | undefined, stream: any) => void) => cb(undefined, stream))
    jumpserverConnections.set('session-1', {
      conn: { shell },
      jumpserverUuid: 'bastion-uuid',
      targetIp: '172.16.0.5',
      navigationPath: { needsPassword: false }
    } as any)

    const pending = createJumpServerExecStream('session-1')
    await vi.waitFor(() => expect(shell).toHaveBeenCalled())
    const [pty] = shell.mock.calls[0]
    expect(pty.cols < 80 || pty.rows < 24).toBe(true)

    stream.emit('data', Buffer.from('Opt> '))
    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toBe(stream)
  })
})
