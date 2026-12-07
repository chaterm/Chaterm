import { app, ipcMain, shell } from 'electron'
import * as fs from 'fs'
import * as path from 'path'

const logger = createLogger('terminal')

// Upper bound for a single IPC chunk. Terminal output is flushed in much smaller
// pieces, so anything larger is not a legitimate terminal write.
const MAX_CHUNK_LENGTH = 4 * 1024 * 1024

// CSI, OSC (terminated by BEL or ST), and two-character escape sequences.
const ANSI_PATTERN = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[PX^_][^\x1b]*\x1b\\|\x1b[ -/]*[0-~]/g
// Remaining control characters except tab; newline never reaches this point.
const CONTROL_PATTERN = /[\x00-\x07\x0b-\x1f\x7f]/g

const pad = (value: number, length = 2): string => String(value).padStart(length, '0')

export const formatLogTimestamp = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
  `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`

/**
 * Turn one raw terminal line into the text a user would have seen: escape
 * sequences removed, backspaces applied, and a carriage return restarting the
 * line the way a progress bar redraws itself.
 */
export const renderLogLine = (raw: string): string => {
  const withoutAnsi = raw.replace(ANSI_PATTERN, '')
  const lastSegment = withoutAnsi.slice(withoutAnsi.lastIndexOf('\r') + 1)
  let rendered = ''
  for (const char of lastSegment) {
    if (char === '\b') {
      rendered = rendered.slice(0, -1)
    } else {
      rendered += char
    }
  }
  return rendered.replace(CONTROL_PATTERN, '')
}

/**
 * Split a chunk into finished lines, carrying the unfinished tail over to the
 * next chunk. A trailing "\r" stays in the tail so a "\r\n" split across two
 * chunks is still one line break. Every "\r" before the line feed belongs to
 * the line break: zsh ends a command line with "\r\r\n", and treating the
 * first one as a redraw would blank the line.
 */
export const splitLogLines = (pending: string, chunk: string): { lines: string[]; pending: string } => {
  const parts = (pending + chunk).split('\n')
  const rest = parts.pop() ?? ''
  return { lines: parts.map((line) => line.replace(/\r+$/, '')), pending: rest }
}

export const buildSessionLogFileName = (label: string, date: Date): string => {
  const safeLabel =
    label
      .replace(/[^A-Za-z0-9._@-]+/g, '_')
      .replace(/^[._]+/, '')
      .slice(0, 80) || 'session'
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `${safeLabel}_${stamp}.log`
}

interface LogSink {
  write(text: string): unknown
  end(): unknown
}

export class SessionLogWriter {
  private pending = ''

  constructor(
    private readonly sink: LogSink,
    private readonly now: () => Date = () => new Date()
  ) {
    this.sink.write(`# Chaterm session log, started ${formatLogTimestamp(this.now())}\n`)
  }

  write(chunk: string): void {
    const { lines, pending } = splitLogLines(this.pending, chunk)
    this.pending = pending
    if (lines.length === 0) return
    const stamp = formatLogTimestamp(this.now())
    this.sink.write(lines.map((line) => `[${stamp}] ${renderLogLine(line)}\n`).join(''))
  }

  close(): void {
    const tail = renderLogLine(this.pending)
    this.pending = ''
    const stamp = formatLogTimestamp(this.now())
    this.sink.write(`${tail ? `[${stamp}] ${tail}\n` : ''}# Session log ended ${stamp}\n`)
    this.sink.end()
  }
}

interface ActiveSessionLog {
  writer: SessionLogWriter
  filePath: string
}

const activeLogs = new Map<string, ActiveSessionLog>()

export const getSessionLogDir = (): string => path.join(app.getPath('userData'), 'session-logs')

const stopSessionLog = (id: string): string | null => {
  const active = activeLogs.get(id)
  if (!active) return null
  activeLogs.delete(id)
  active.writer.close()
  return active.filePath
}

export const stopAllSessionLogs = (): void => {
  for (const id of [...activeLogs.keys()]) stopSessionLog(id)
}

export const registerSessionLogHandlers = (): void => {
  ipcMain.handle('terminal:session-log:start', async (_event, payload: { id?: unknown; label?: unknown }) => {
    const id = payload?.id
    if (typeof id !== 'string' || !id) return { success: false, error: 'invalid_id' }
    const label = typeof payload.label === 'string' ? payload.label : ''

    stopSessionLog(id)
    try {
      const dir = getSessionLogDir()
      await fs.promises.mkdir(dir, { recursive: true })
      const filePath = path.join(dir, buildSessionLogFileName(label, new Date()))
      const stream = fs.createWriteStream(filePath, { flags: 'a', encoding: 'utf8' })
      stream.on('error', (error) => {
        logger.error('Session log write failed', { event: 'terminal.sessionLog.writeError', error: error.message })
        activeLogs.delete(id)
      })
      activeLogs.set(id, { writer: new SessionLogWriter(stream), filePath })
      logger.info('Session log started', { event: 'terminal.sessionLog.start' })
      return { success: true, filePath }
    } catch (error) {
      logger.error('Session log start failed', { event: 'terminal.sessionLog.startError', error: (error as Error).message })
      return { success: false, error: (error as Error).message }
    }
  })

  ipcMain.on('terminal:session-log:write', (_event, payload: { id?: unknown; data?: unknown }) => {
    const id = payload?.id
    const data = payload?.data
    if (typeof id !== 'string' || typeof data !== 'string' || data.length > MAX_CHUNK_LENGTH) return
    activeLogs.get(id)?.writer.write(data)
  })

  ipcMain.handle('terminal:session-log:stop', async (_event, payload: { id?: unknown }) => {
    const id = payload?.id
    if (typeof id !== 'string') return { success: false, filePath: null }
    const filePath = stopSessionLog(id)
    if (filePath) logger.info('Session log stopped', { event: 'terminal.sessionLog.stop' })
    return { success: !!filePath, filePath }
  })

  // Only files inside the session log directory can be revealed, so the
  // renderer cannot use this channel to open arbitrary paths.
  ipcMain.handle('terminal:session-log:reveal', async (_event, payload: { filePath?: unknown }) => {
    const filePath = payload?.filePath
    if (typeof filePath !== 'string') return { success: false }
    const dir = getSessionLogDir()
    const resolved = path.resolve(filePath)
    if (path.dirname(resolved) !== dir) return { success: false }
    shell.showItemInFolder(resolved)
    return { success: true }
  })
}
