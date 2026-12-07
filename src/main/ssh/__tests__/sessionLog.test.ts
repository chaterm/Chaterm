import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

type Handler = (event: unknown, payload?: any) => any

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  listeners: new Map<string, Handler>(),
  userData: '',
  showItemInFolder: vi.fn()
}))

// Wrap createWriteStream so a test can reach the stream and raise the error a
// full disk would produce.
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>()
  return { ...actual, createWriteStream: vi.fn(actual.createWriteStream) }
})

vi.mock('electron', () => ({
  app: { getPath: () => mocks.userData },
  ipcMain: {
    handle: (channel: string, handler: Handler) => mocks.handlers.set(channel, handler),
    on: (channel: string, handler: Handler) => mocks.listeners.set(channel, handler)
  },
  shell: { showItemInFolder: mocks.showItemInFolder }
}))

import {
  SessionLogWriter,
  buildSessionLogFileName,
  formatLogTimestamp,
  getSessionLogDir,
  registerSessionLogHandlers,
  renderLogLine,
  splitLogLines,
  stopAllSessionLogs
} from '../sessionLog'

const FIXED_DATE = new Date(2026, 11, 5, 9, 8, 7, 6)

const waitForFile = async (filePath: string, expected: string) => {
  await vi.waitFor(() => expect(fs.readFileSync(filePath, 'utf8')).toContain(expected))
  return fs.readFileSync(filePath, 'utf8')
}

describe('session log formatting', () => {
  it('formats timestamps with millisecond precision in local time', () => {
    expect(formatLogTimestamp(FIXED_DATE)).toBe('2026-12-05 09:08:07.006')
  })

  it('removes colour, cursor and title sequences from a line', () => {
    expect(renderLogLine('\x1b[1;32muser@host\x1b[0m:\x1b[34m~\x1b[0m$ ls')).toBe('user@host:~$ ls')
    expect(renderLogLine('\x1b]0;window title\x07prompt$ ')).toBe('prompt$ ')
    expect(renderLogLine('\x1b]7;file://host/tmp\x1b\\done\x1b(B')).toBe('done')
  })

  it('applies backspaces and keeps only the last carriage-return redraw', () => {
    expect(renderLogLine('lss\b -la')).toBe('ls -la')
    expect(renderLogLine('10%\r50%\r100%')).toBe('100%')
    expect(renderLogLine('a\x07b\tc')).toBe('ab\tc')
  })

  it('splits finished lines and carries the unfinished tail over', () => {
    expect(splitLogLines('', 'one\r\ntwo\nthr')).toEqual({ lines: ['one', 'two'], pending: 'thr' })
    expect(splitLogLines('thr', 'ee\n')).toEqual({ lines: ['three'], pending: '' })
    expect(splitLogLines('', 'echo hi\r\r\nhi\n')).toEqual({ lines: ['echo hi', 'hi'], pending: '' })
    // "\r\n" split across two chunks is still a single line break.
    expect(splitLogLines('line\r', '\nnext')).toEqual({ lines: ['line'], pending: 'next' })
  })

  it('builds a file name that is safe on every platform', () => {
    expect(buildSessionLogFileName('root@10.0.0.1', FIXED_DATE)).toBe('root@10.0.0.1_20261205-090807.log')
    expect(buildSessionLogFileName('../../etc/passwd', FIXED_DATE)).toBe('etc_passwd_20261205-090807.log')
    expect(buildSessionLogFileName('', FIXED_DATE)).toBe('session_20261205-090807.log')
  })
})

describe('SessionLogWriter', () => {
  it('writes a header, timestamped lines and a footer with the pending tail', () => {
    const chunks: string[] = []
    const sink = { write: (text: string) => chunks.push(text), end: vi.fn() }
    const writer = new SessionLogWriter(sink, () => FIXED_DATE)

    writer.write('$ echo hi\r\nhi\r\n$ ')
    writer.write('exi')
    writer.close()

    expect(chunks.join('')).toBe(
      [
        '# Chaterm session log, started 2026-12-05 09:08:07.006',
        '[2026-12-05 09:08:07.006] $ echo hi',
        '[2026-12-05 09:08:07.006] hi',
        '[2026-12-05 09:08:07.006] $ exi',
        '# Session log ended 2026-12-05 09:08:07.006',
        ''
      ].join('\n')
    )
    expect(sink.end).toHaveBeenCalledTimes(1)
  })

  it('does not write anything for a chunk without a line break', () => {
    const sink = { write: vi.fn(), end: vi.fn() }
    const writer = new SessionLogWriter(sink, () => FIXED_DATE)
    sink.write.mockClear()

    writer.write('partial')

    expect(sink.write).not.toHaveBeenCalled()
  })

  it('omits the tail line when nothing is pending at close', () => {
    const chunks: string[] = []
    const writer = new SessionLogWriter({ write: (text: string) => chunks.push(text), end: vi.fn() }, () => FIXED_DATE)

    writer.close()

    expect(chunks[1]).toBe('# Session log ended 2026-12-05 09:08:07.006\n')
  })
})

describe('session log IPC', () => {
  const invoke = (channel: string, payload?: unknown) => mocks.handlers.get(channel)!({}, payload)
  const send = (channel: string, payload?: unknown) => mocks.listeners.get(channel)!({}, payload)

  beforeEach(() => {
    mocks.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'chaterm-session-log-'))
    mocks.showItemInFolder.mockClear()
    registerSessionLogHandlers()
  })

  afterEach(() => {
    stopAllSessionLogs()
    fs.rmSync(mocks.userData, { recursive: true, force: true })
  })

  it('records output between start and stop into the session log directory', async () => {
    const started = await invoke('terminal:session-log:start', { id: 'tab-1', label: 'root@host' })
    expect(started.success).toBe(true)
    expect(path.dirname(started.filePath)).toBe(getSessionLogDir())

    send('terminal:session-log:write', { id: 'tab-1', data: 'uptime\r\n 10:00 up 3 days\r\n' })
    const stopped = await invoke('terminal:session-log:stop', { id: 'tab-1' })
    expect(stopped).toEqual({ success: true, filePath: started.filePath })

    const content = await waitForFile(started.filePath, '# Session log ended')
    expect(content).toMatch(/\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\] uptime\n/)
    expect(content).toContain(']  10:00 up 3 days\n')
  })

  it('ignores writes that are malformed, oversized or for an unknown session', async () => {
    const started = await invoke('terminal:session-log:start', { id: 'tab-1', label: 'host' })

    send('terminal:session-log:write', { id: 'other', data: 'not mine\n' })
    send('terminal:session-log:write', { id: 'tab-1', data: 42 })
    send('terminal:session-log:write', { id: 'tab-1', data: 'x'.repeat(4 * 1024 * 1024 + 1) + '\n' })
    send('terminal:session-log:write', undefined)
    await invoke('terminal:session-log:stop', { id: 'tab-1' })

    const content = await waitForFile(started.filePath, '# Session log ended')
    expect(content.split('\n').filter(Boolean)).toHaveLength(2)
  })

  it('closes the previous log when the same session starts again', async () => {
    const first = await invoke('terminal:session-log:start', { id: 'tab-1', label: 'first' })
    const second = await invoke('terminal:session-log:start', { id: 'tab-1', label: 'second' })

    expect(second.filePath).not.toBe(first.filePath)
    await waitForFile(first.filePath, '# Session log ended')
  })

  it('rejects invalid ids and reports a stop without an active log', async () => {
    await expect(invoke('terminal:session-log:start', { id: '' })).resolves.toEqual({ success: false, error: 'invalid_id' })
    await expect(invoke('terminal:session-log:start', undefined)).resolves.toEqual({ success: false, error: 'invalid_id' })
    await expect(invoke('terminal:session-log:stop', { id: 7 })).resolves.toEqual({ success: false, filePath: null })
    await expect(invoke('terminal:session-log:stop', { id: 'never-started' })).resolves.toEqual({ success: false, filePath: null })
  })

  it('reports a failure when the log directory cannot be created', async () => {
    // A file where the directory should be makes mkdir fail.
    fs.writeFileSync(path.join(mocks.userData, 'session-logs'), 'not a directory')

    const result = await invoke('terminal:session-log:start', { id: 'tab-1', label: 'host' })

    expect(result.success).toBe(false)
    expect(result.error).toBeTruthy()
  })

  it('stops recording after the log file can no longer be written', async () => {
    const started = await invoke('terminal:session-log:start', { id: 'tab-1', label: 'host' })
    expect(started.success).toBe(true)

    const stream = vi.mocked(fs.createWriteStream).mock.results.at(-1)!.value as fs.WriteStream
    stream.emit('error', new Error('disk full'))

    await expect(invoke('terminal:session-log:stop', { id: 'tab-1' })).resolves.toEqual({ success: false, filePath: null })
  })

  it('only reveals files that live in the session log directory', async () => {
    const inside = path.join(getSessionLogDir(), 'host_20261205-090807.log')

    await expect(invoke('terminal:session-log:reveal', { filePath: inside })).resolves.toEqual({ success: true })
    expect(mocks.showItemInFolder).toHaveBeenCalledWith(inside)

    mocks.showItemInFolder.mockClear()
    await expect(invoke('terminal:session-log:reveal', { filePath: '/etc/passwd' })).resolves.toEqual({ success: false })
    await expect(invoke('terminal:session-log:reveal', { filePath: path.join(getSessionLogDir(), '..', 'secret') })).resolves.toEqual({
      success: false
    })
    await expect(invoke('terminal:session-log:reveal', {})).resolves.toEqual({ success: false })
    expect(mocks.showItemInFolder).not.toHaveBeenCalled()
  })
})
