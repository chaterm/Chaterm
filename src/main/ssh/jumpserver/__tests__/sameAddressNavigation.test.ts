import { EventEmitter } from 'events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ createJumpServerExecStream: vi.fn() }))

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('../userSelection', () => ({ handleJumpServerUserSelectionWithEvent: vi.fn() }))
vi.mock('../streamManager', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../streamManager')>()),
  createJumpServerExecStream: mocks.createJumpServerExecStream
}))

import { setupJumpServerInteraction } from '../interaction'
import { navigateToJumpServerAsset } from '../streamManager'
import { jumpserverConnections } from '../state'

const createStream = () => {
  const stream: any = new EventEmitter()
  stream.stderr = new EventEmitter()
  stream.write = vi.fn()
  stream.end = vi.fn()
  return stream
}

// JumpServer lists the matches instead of connecting when several assets share the searched IP.
const sameAddressList = [
  '  ID | NAME    | ADDRESS    | PLATFORM | ORGANIZATION | COMMENT',
  '-----+---------+------------+----------+--------------+--------',
  '  1  | mysql-5 | 172.16.0.5 | MySQL    | Default      |',
  '  2  | host-5  | 172.16.0.5 | Linux    | Default      |',
  '[Host]> '
].join('\r\n')

describe('JumpServer navigation to an asset sharing its IP with another asset', () => {
  beforeEach(() => {
    jumpserverConnections.clear()
    mocks.createJumpServerExecStream.mockReset()
    mocks.createJumpServerExecStream.mockRejectedValue(new Error('exec unavailable'))
  })

  it('selects the asset by name on the terminal shell and remembers the name for the exec stream', async () => {
    const stream = createStream()
    const connectionInfo: any = { id: 'session-1', host: '10.1.1.1', username: 'ops', targetIp: '172.16.0.5', targetHostname: 'host-5' }

    const pending = new Promise((resolve, reject) => {
      setupJumpServerInteraction(stream, connectionInfo, 'session-1', 'bastion-uuid', { end: vi.fn() } as any, undefined, vi.fn(), resolve, reject)
    })

    stream.emit('data', Buffer.from('Opt> '))
    expect(stream.write).toHaveBeenLastCalledWith('172.16.0.5\r')

    stream.emit('data', Buffer.from(sameAddressList))
    expect(stream.write).toHaveBeenLastCalledWith('2\r')

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toMatchObject({ status: 'connected' })
    expect(jumpserverConnections.get('session-1')).toMatchObject({ targetIp: '172.16.0.5', targetHostname: 'host-5' })
  })

  it('selects the asset by name on the exec stream', async () => {
    const stream = createStream()

    const pending = navigateToJumpServerAsset(stream, '172.16.0.5', { needsPassword: false }, 'bastion-uuid', 'host-5')

    stream.emit('data', Buffer.from('Opt> '))
    expect(stream.write).toHaveBeenLastCalledWith('172.16.0.5\r')

    stream.emit('data', Buffer.from(sameAddressList))
    expect(stream.write).toHaveBeenLastCalledWith('2\r')

    stream.emit('data', Buffer.from('Last login: today\r\n'))
    await expect(pending).resolves.toBeUndefined()
  })
})
