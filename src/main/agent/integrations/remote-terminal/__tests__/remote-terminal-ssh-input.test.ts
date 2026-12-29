import { createRequire, Module } from 'node:module'
import type { Socket } from 'node:net'
import { Duplex } from 'node:stream'
import { Server, utils } from 'ssh2'
import { expect, it, vi } from 'vitest'
import type { CommandContext } from '../../../core/task'

// The remote terminal also imports Electron via CommonJS.
const require = createRequire(import.meta.url)
const electronPath = require.resolve('electron')
const electron = new Module(electronPath)
electron.loaded = true
electron.exports = { app: { getAppPath: () => process.cwd() } }
require.cache[electronPath] = electron
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() }, webContents: {} }))
vi.mock('../../../../index', () => ({ getUserConfigFromRenderer: vi.fn() }))
vi.mock('../../../../storage/database', () => ({ connectAssetInfo: vi.fn() }))
vi.mock('../../../../ssh/capabilityRegistry', () => ({ capabilityRegistry: {}, BastionErrorCode: {} }))
vi.mock('../jumpserverHandle', () => ({ handleJumpServerConnection: vi.fn(), jumpserverShellStreams: new Map() }))

const { socket, register } = vi.hoisted(() => ({ socket: vi.fn(), register: vi.fn<(context: CommandContext) => void>() }))
vi.mock('../../../../ssh/sshHandle', () => ({
  createProxyCommandSocket: socket,
  enrichConnectionCredentials: async (info: unknown) => info,
  getReusableSshConnection: vi.fn(),
  findWakeupConnectionInfoByHost: vi.fn()
}))
vi.mock('../../../services/interaction-detector/ipc-handlers', () => ({
  generateCommandId: () => 'cmd-ssh',
  registerCommandContext: register,
  unregisterCommandContext: vi.fn(),
  broadcastInteractionNeeded: vi.fn(),
  broadcastInteractionClosed: vi.fn(),
  broadcastCommandActivity: vi.fn()
}))

it('requests an SSH PTY, answers a fragmented sudo prompt and masks the echoed password', async () => {
  const { remoteSshConnect, remoteSshDisconnect } = await import('../../../../ssh/agentHandle')
  const { RemoteTerminalProcess } = await import('../index')
  // Real SSH handshake and channels over paired streams. No listening port or OS account.
  // Deliver each packet asynchronously, as a socket would.
  const transport = (other: () => Duplex) =>
    new Duplex({
      read() {
        // The peer pushes data from write().
      },
      write(data, _encoding, done) {
        const packet = Buffer.from(data)
        setImmediate(() => {
          other().push(packet)
          done()
        })
      },
      final(done) {
        other().push(null)
        done()
      }
    })
  const client: Duplex = transport(() => peer)
  const peer = transport(() => client)
  socket.mockResolvedValue(client)
  const secret = 'test-only-试-42'
  let requestedPty = false
  let received = ''
  const server = new Server({ hostKeys: [utils.generateKeyPairSync('ed25519').private] }, (connection) => {
    connection.on('authentication', (ctx) => ctx.accept())
    connection.on('session', (accept) => {
      const session = accept()
      session.on('pty', (accept) => {
        requestedPty = true
        accept()
      })
      session.on('exec', (accept) => {
        const channel = accept()
        channel.once('data', (data: Buffer) => {
          received = data.toString()
          // Split in the middle of a UTF-8 code point.
          channel.write(data.subarray(0, 11))
          channel.write(data.subarray(11))
          channel.write('uid=0\n')
          channel.exit(0)
          channel.end()
        })
        channel.write('[sudo] pass')
        channel.write('word for fixture: ')
      })
    })
  })
  server.injectSocket(peer as Socket)
  let sessionId: string | undefined
  try {
    const connection = await remoteSshConnect({
      host: 'fixture',
      username: 'fixture',
      password: 'fixture',
      proxyCommand: 'in-memory',
      needProxy: false
    })
    sessionId = connection.id
    expect(sessionId, connection.error).toBeTruthy()
    const proc = new RemoteTerminalProcess()
    const prompts: string[] = []
    const lines: string[] = []
    proc.enableInteractionDetection('task', 'sudo id')
    proc.on('line', (line) => lines.push(line))
    proc.on('interaction-needed', ({ interactionType }) => {
      prompts.push(interactionType)
      void register.mock.calls[0][0].sendInput(secret + '\n', interactionType)
    })
    await proc.run(sessionId!, 'sudo id')
    expect(requestedPty).toBe(true)
    expect(prompts).toEqual(['password'])
    expect(received).toBe(secret + '\n')
    expect(lines.join('\n')).toContain('***\nuid=0')
    expect(lines.join('\n')).not.toContain('test-only')
  } finally {
    if (sessionId) await remoteSshDisconnect(sessionId)
    client.end()
    peer.end()
  }
})
