import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'events'

const { getReusableSshConnectionMock } = vi.hoisted(() => ({ getReusableSshConnectionMock: vi.fn() }))

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }))
vi.mock('../../index', () => ({ getUserConfigFromRenderer: vi.fn() }))
vi.mock('../../storage/database', () => ({ connectAssetInfo: vi.fn() }))
vi.mock('../sshHandle', () => ({
  createProxyCommandSocket: vi.fn(),
  enrichConnectionCredentials: vi.fn(async (info: unknown) => info),
  getReusableSshConnection: getReusableSshConnectionMock,
  registerReusableSshSession: vi.fn(),
  releaseReusableSshSession: vi.fn(),
  findWakeupConnectionInfoByHost: vi.fn()
}))

import { handleRemoteExecInput, remoteSshConnect, remoteSshExecStream } from '../agentHandle'

type FakeStream = EventEmitter & { stderr: EventEmitter; write: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }

const createStream = (): FakeStream => Object.assign(new EventEmitter(), { stderr: new EventEmitter(), write: vi.fn(), close: vi.fn() })

describe('remoteSshExecStream with commands sharing one session', () => {
  let streams: FakeStream[]
  let sessionId: string

  beforeEach(async () => {
    streams = []
    const conn = {
      exec: vi.fn((_command: string, _options: unknown, callback: (err: Error | undefined, stream: FakeStream) => void) => {
        const stream = createStream()
        streams.push(stream)
        callback(undefined, stream)
      })
    }
    getReusableSshConnectionMock.mockReturnValue({ conn, poolKey: 'pool-1' })
    const result = await remoteSshConnect({ host: '10.0.0.1', port: 22, username: 'root' } as never)
    sessionId = result.id!
  })

  it('hands the channel of the command to the caller', async () => {
    const onStream = vi.fn()

    const done = remoteSshExecStream(sessionId, 'uptime', vi.fn(), undefined, onStream)
    expect(onStream).toHaveBeenCalledWith(streams[0])

    streams[0].emit('close', 0)
    await expect(done).resolves.toEqual({ success: true, error: undefined })
  })

  it('keeps input going to the newer command when an older background command ends', async () => {
    const background = remoteSshExecStream(sessionId, 'tail -f app.log', vi.fn())
    const foreground = remoteSshExecStream(sessionId, 'read answer', vi.fn())

    streams[0].emit('close', 0)
    await background

    expect(handleRemoteExecInput(sessionId, 'yes\n')).toEqual({ success: true })
    expect(streams[1].write).toHaveBeenCalledWith('yes\n')

    streams[1].emit('close', 0)
    await foreground
    expect(handleRemoteExecInput(sessionId, 'yes\n').success).toBe(false)
  })

  it('keeps input going to the newer command when an older command times out', async () => {
    vi.useFakeTimers()
    try {
      const background = remoteSshExecStream(sessionId, 'tail -f app.log', vi.fn(), 1000)
      await vi.advanceTimersByTimeAsync(500)
      void remoteSshExecStream(sessionId, 'read answer', vi.fn(), 60_000)

      await vi.advanceTimersByTimeAsync(500)
      await expect(background).resolves.toEqual({ success: false, error: 'Command execution timed out (1000ms)' })
      expect(streams[0].close).toHaveBeenCalledTimes(1)

      expect(handleRemoteExecInput(sessionId, 'yes\n')).toEqual({ success: true })
      expect(streams[1].write).toHaveBeenCalledWith('yes\n')
    } finally {
      vi.useRealTimers()
    }
  })
})
