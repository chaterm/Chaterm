import { EventEmitter } from 'events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ instances: [] as any[], shell: undefined as any }))

vi.mock('ssh2', async () => {
  const { EventEmitter } = await import('events')
  class Client extends EventEmitter {
    connect = vi.fn(() => queueMicrotask(() => this.emit('ready')))
    shell = (...args: unknown[]) => mocks.shell(...args)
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
vi.mock('../../jumpHost', () => ({ createJumpHostTunnel: vi.fn() }))

import JumpServerClient from '../asset'
import { jumpserverConnections } from '../state'

const header = ['  序号 | 名称    | 地址       | 平台  | 组织    | 备注', '-------+---------+------------+-------+---------+------']
const footer = (range: string) => [`搜索指南：/ + IP，主机名，备注            ${range}`, '[n] 下一页 · [序号] 选择资产 · [exit] 结束会话', 'Asset> ']

// Answers of the JumpServer v5 text menu, keyed by the command they follow.
const pages: Record<string, string[]> = {
  'p\r': [...header, '  1    | mysql-5 | 172.16.0.5 | MySQL | Default |', ...footer('1-1 / 可连接 2 / 总数 3')],
  'n\r': [...header, '  2    | host-6  | 172.16.0.6 | Linux | Default |', ...footer('2-2 / 可连接 2 / 总数 3')]
}

// A shell that prints the main menu once opened and answers each command with its page.
const createMenuShell = () => {
  const stream: any = new EventEmitter()
  stream.end = vi.fn()
  stream.write = vi.fn((command: string) => queueMicrotask(() => stream.emit('data', Buffer.from(pages[command].join('\r\n')))))

  const shell = vi.fn((_pty: unknown, cb: (err: Error | undefined, stream: any) => void) => {
    cb(undefined, stream)
    stream.emit('data', Buffer.from('Opt> '))
  })
  return { stream, shell }
}

const expectTextModePty = (shell: ReturnType<typeof vi.fn>) => {
  const [pty] = shell.mock.calls[0]
  // JumpServer v5 starts its TUI instead of the text menu on a pty of at least 80x24.
  expect(pty.cols < 80 || pty.rows < 24).toBe(true)
}

describe('JumpServer v5 asset refresh', () => {
  beforeEach(() => {
    mocks.instances.length = 0
    jumpserverConnections.clear()
  })

  it('pages through the text mode asset list on a new connection', async () => {
    const { stream, shell } = createMenuShell()
    mocks.shell = shell
    const client = new JumpServerClient({ host: '10.1.1.1', username: 'ops', password: 'secret' })

    const assets = await client.getAllAssets()

    expect(mocks.instances).toHaveLength(1)
    expectTextModePty(shell)
    expect(stream.write.mock.calls.map(([command]: [string]) => command)).toEqual(['p\r', 'n\r'])
    expect(assets.map((asset) => asset.name)).toEqual(['mysql-5', 'host-6'])
  })

  it('pages through the text mode asset list on a reused connection', async () => {
    const { shell } = createMenuShell()
    jumpserverConnections.set('terminal-session', { conn: { shell }, jumpserverUuid: 'bastion-uuid' } as any)
    const client = new JumpServerClient({ host: '10.1.1.1', username: 'ops', password: 'secret', jumpserverUuid: 'bastion-uuid' })

    const assets = await client.getAllAssets()

    expectTextModePty(shell)
    expect(assets.map((asset) => asset.name)).toEqual(['mysql-5', 'host-6'])
    expect(mocks.instances).toHaveLength(0)
  })
})
