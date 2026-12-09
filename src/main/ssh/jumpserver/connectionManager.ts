import { ipcMain } from 'electron'
import { Client } from 'ssh2'
import type { Readable } from 'stream'
import { createProxySocket } from '../proxy'
import { createJumpHostTunnelByUuid } from '../jumpHostResolver'
import { attemptSecondaryConnection, keyboardInteractiveOpts, sftpConnections, connectionStatus } from '../sshHandle'
import { LEGACY_ALGORITHMS } from '../algorithms'
import { jumpserverConnections, jumpserverShellStreams, jumpserverMarkedCommands, jumpserverInputBuffer } from './state'
import type { JumpServerConnectionInfo } from './constants'
import { MAX_JUMPSERVER_MFA_ATTEMPTS, JUMPSERVER_MENU_PTY } from './constants'
import { setupJumpServerInteraction } from './interaction'
import { handleJumpServerKeyboardInteractive } from './mfa'
import { buildErrorResponse } from './errorUtils'
import path from 'path'
import fs from 'fs'
const logger = createLogger('jumpserver')

export type PackageInfo = { name: string; version: string } & Record<string, unknown>

function safeAppPath(): string {
  try {
    const { app } = require('electron') as { app?: { getAppPath?: () => string } }
    if (app?.getAppPath) return app.getAppPath()
  } catch {}
  return process.cwd()
}

export function getPackageInfo(
  fallbackRelative: string = '../../package.json',
  defaultInfo: PackageInfo = { name: 'xxx', version: 'unknown' }
): PackageInfo {
  try {
    const appPath = safeAppPath()
    const packagePath = path.join(appPath, 'package.json')
    const sourcePath = fs.existsSync(packagePath) ? packagePath : path.join(__dirname, fallbackRelative)

    return JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as PackageInfo
  } catch (e) {
    logger.warn('Failed to read package.json', { event: 'jumpserver.config', error: e })
    return { ...defaultInfo }
  }
}

// Establish SFTP
const sftpAsync = (conn, connectionId) => {
  return new Promise<void>((resolve) => {
    conn.sftp((err, sftp) => {
      if (err || !sftp) {
        logger.debug('SFTP check error', { event: 'jumpserver.sftp.error', connectionId, error: err?.message || 'SFTP object is empty' })
        connectionStatus.set(connectionId, {
          sftpAvailable: false,
          sftpError: err?.message || 'SFTP object is empty'
        })
        sftpConnections.set(connectionId, { isSuccess: false, error: `sftp init error: "${err?.message || 'SFTP object is empty'}"` })
        resolve()
      } else {
        logger.debug('Starting SFTP check', { event: 'jumpserver.sftp.start', connectionId })
        const resolveSftpRootPath = async (): Promise<string> => {
          if (typeof sftp?.realpath !== 'function') return ''

          return await new Promise<string>((resolveRoot) => {
            sftp.realpath('.', (realpathErr: any, resolvedPath: string) => {
              resolveRoot(realpathErr ? '' : String(resolvedPath || ''))
            })
          })
        }

        sftp.readdir('.', (readDirErr) => {
          if (readDirErr) {
            logger.debug('SFTP check failed', { event: 'jumpserver.sftp.failed', connectionId, error: readDirErr.message })
            connectionStatus.set(connectionId, {
              sftpAvailable: false,
              sftpError: readDirErr.message
            })
            sftp.end()
          } else {
            void (async () => {
              const rootPath = await resolveSftpRootPath()
              logger.debug('SFTP check success', { event: 'jumpserver.sftp.success', connectionId })
              sftpConnections.set(connectionId, { isSuccess: true, sftp: sftp, rootPath })
              connectionStatus.set(connectionId, { sftpAvailable: true, sftpRootPath: rootPath })
              resolve()
            })()
            return
          }
          resolve()
        })
      }
    })
  })
}
const attemptJumpServerConnection = async (
  connectionInfo: JumpServerConnectionInfo,
  event?: Electron.IpcMainInvokeEvent,
  attemptCount: number = 0
): Promise<{ status: string; message: string }> => {
  const connectionId = connectionInfo.id

  const sendStatusUpdate = (
    message: string,
    type: 'info' | 'success' | 'warning' | 'error' = 'info',
    messageKey?: string,
    messageParams?: Record<string, string | number>
  ) => {
    if (event) {
      event.sender.send('jumpserver:status-update', {
        id: connectionId,
        message,
        messageKey,
        messageParams,
        type,
        timestamp: new Date().toLocaleTimeString()
      })
    }
  }

  let sock: Readable | undefined
  let jumpClient: Client | undefined
  // A reused bastion connection already has its transport; only dial the jump host for a new one.
  const hasReusableConnection =
    !!connectionInfo.assetUuid && Array.from(jumpserverConnections.values()).some((data) => data.jumpserverUuid === connectionInfo.assetUuid)
  if (connectionInfo.jumpHostUuid) {
    if (!hasReusableConnection) {
      const tunnel = await createJumpHostTunnelByUuid(connectionInfo.jumpHostUuid, connectionInfo.host, connectionInfo.port || 22)
      sock = tunnel.sock
      jumpClient = tunnel.jumpClient
    }
  } else if (connectionInfo.needProxy && connectionInfo.proxyConfig) {
    sock = await createProxySocket(connectionInfo.proxyConfig, connectionInfo.host, connectionInfo.port || 22)
  }
  const tearDownJump = () => {
    jumpClient?.end()
  }
  const identToken = connectionInfo.connIdentToken ? `_t=${connectionInfo.connIdentToken}` : ''
  const packageInfo = getPackageInfo()
  const ident = `${packageInfo.name}_${packageInfo.version}` + identToken

  return new Promise((resolve, reject) => {
    const jumpserverUuid = connectionInfo.assetUuid || connectionId

    if (connectionInfo.assetUuid) {
      for (const [, existingData] of jumpserverConnections.entries()) {
        if (existingData.jumpserverUuid === jumpserverUuid) {
          // A reusable connection may appear while the tunnel is being created; it is not needed then.
          tearDownJump()
          sendStatusUpdate('Reusing existing connection, creating new shell session...', 'info', 'ssh.jumpserver.reuseConnection')

          const conn = existingData.conn
          conn.shell({ term: connectionInfo.terminalType || 'xterm-256color', ...JUMPSERVER_MENU_PTY }, (err, newStream) => {
            if (err) {
              logger.error('Failed to create shell with reused connection', {
                event: 'jumpserver.shell.reuse.error',
                connectionId,
                error: err.message
              })
              reject(new Error(`Failed to create shell with reused connection: ${err.message}`))
              return
            }
            // Establish SFTP connection
            // TODO: Reuse conn implementation for JumpServer, other bastion hosts may need new conn
            try {
              sftpAsync(conn, connectionId)
            } catch (e) {
              connectionStatus.set(connectionId, {
                sftpAvailable: false,
                sftpError: 'SFTP connection failed'
              })
            }
            setupJumpServerInteraction(newStream, connectionInfo, connectionId, jumpserverUuid, conn, event, sendStatusUpdate, resolve, reject)
          })

          return
        }
      }
    }

    sendStatusUpdate('Connecting to remote bastion host...', 'info', 'ssh.jumpserver.connectingToBastionHost')

    const conn = new Client()
    // Tear down the jump connection together with the bastion connection.
    conn.once('close', tearDownJump)
    conn.once('error', tearDownJump)

    const connectConfig: {
      host: string
      port: number
      username: string
      keepaliveInterval: number
      readyTimeout: number
      tryKeyboard: boolean
      privateKey?: Buffer
      passphrase?: string
      password?: string
      ident: string
      sock?: Readable
      algorithms?: typeof LEGACY_ALGORITHMS
    } = {
      host: connectionInfo.host,
      port: connectionInfo.port || 22,
      username: connectionInfo.username,
      keepaliveInterval: 10000,
      readyTimeout: 180000,
      tryKeyboard: true,
      ident: ident,
      algorithms: LEGACY_ALGORITHMS
    }

    if (sock) {
      connectConfig.sock = sock
    }

    if (connectionInfo.privateKey) {
      try {
        connectConfig.privateKey = Buffer.from(connectionInfo.privateKey)
        if (connectionInfo.passphrase) {
          connectConfig.passphrase = connectionInfo.passphrase
        }
      } catch (err: unknown) {
        tearDownJump()
        reject(new Error(`Private key format error: ${err instanceof Error ? err.message : String(err)}`))
        return
      }
    } else if (connectionInfo.password) {
      connectConfig.password = connectionInfo.password
    } else {
      tearDownJump()
      reject(new Error('Missing authentication info: private key or password required'))
      return
    }

    conn.on('keyboard-interactive', async (_name, _instructions, _instructionsLang, prompts, finish) => {
      try {
        if (attemptCount === 0) {
          sendStatusUpdate('Two-factor authentication required, please enter verification code...', 'info', 'ssh.jumpserver.mfaRequired')
        } else {
          sendStatusUpdate(
            `Verification failed, please re-enter verification code (${attemptCount + 1}/${MAX_JUMPSERVER_MFA_ATTEMPTS})...`,
            'warning',
            'ssh.jumpserver.mfaRetry',
            {
              attempt: attemptCount + 1,
              max: MAX_JUMPSERVER_MFA_ATTEMPTS
            }
          )
        }

        await handleJumpServerKeyboardInteractive(event, connectionId, prompts, finish)
      } catch (err) {
        sendStatusUpdate('Two-factor authentication failed', 'error', 'ssh.jumpserver.mfaFailed')
        conn.end()
        reject(err as Error)
      }
    })

    conn.on('ready', () => {
      logger.info('JumpServer connection established, creating shell', { event: 'jumpserver.connect', connectionId })
      sendStatusUpdate('Successfully connected to bastion host, please wait...', 'success', 'ssh.jumpserver.connectedToBastionHost')
      attemptSecondaryConnection(event, connectionInfo, conn)

      if (event && keyboardInteractiveOpts.has(connectionId)) {
        logger.info('MFA verification success', { event: 'jumpserver.mfa.success', connectionId })
        event.sender.send('ssh:keyboard-interactive-result', {
          id: connectionId,
          status: 'success'
        })
      }

      conn.shell({ term: connectionInfo.terminalType || 'xterm-256color', ...JUMPSERVER_MENU_PTY }, (err, stream) => {
        if (err) {
          reject(new Error(`Failed to create shell: ${err.message}`))
          return
        }

        setupJumpServerInteraction(stream, connectionInfo, connectionId, jumpserverUuid, conn, event, sendStatusUpdate, resolve, reject)
      })
    })

    conn.on('error', (err) => {
      logger.error('JumpServer connection error', { event: 'jumpserver.error', error: err.message })

      if ((err as any).level === 'client-authentication') {
        logger.info('JumpServer MFA authentication failed', {
          event: 'jumpserver.mfa.failed',
          attemptCount: attemptCount + 1,
          maxAttempts: MAX_JUMPSERVER_MFA_ATTEMPTS
        })

        if (event) {
          event.sender.send('ssh:keyboard-interactive-result', {
            id: connectionId,
            attempts: attemptCount + 1,
            status: 'failed'
          })
        }

        if (attemptCount < MAX_JUMPSERVER_MFA_ATTEMPTS - 1) {
          const retryError = new Error(`JumpServer MFA authentication failed`)
          ;(retryError as any).shouldRetry = true
          ;(retryError as any).attemptCount = attemptCount
          reject(retryError)
          return
        }
      }

      if (event) {
        event.sender.send('ssh:keyboard-interactive-result', {
          id: connectionId,
          status: 'failed',
          final: true
        })
      }

      reject(new Error(`JumpServer connection failed: ${err.message}`))
    })

    try {
      conn.connect(connectConfig)
    } catch (err: unknown) {
      // ssh2 can throw synchronously (e.g. key parsing) before it emits any event.
      tearDownJump()
      reject(err as Error)
    }
  })
}

export const handleJumpServerConnection = async (
  connectionInfo: JumpServerConnectionInfo,
  event?: Electron.IpcMainInvokeEvent
): Promise<{ status: string; message: string }> => {
  let lastError: Error | null = null

  for (let attempt = 0; attempt < MAX_JUMPSERVER_MFA_ATTEMPTS; attempt++) {
    try {
      logger.info('JumpServer connection attempt', {
        event: 'jumpserver.connect.attempt',
        attempt: attempt + 1,
        maxAttempts: MAX_JUMPSERVER_MFA_ATTEMPTS
      })
      const result = await attemptJumpServerConnection(connectionInfo, event, attempt)
      return result
    } catch (error) {
      lastError = error as Error
      logger.warn('JumpServer connection attempt failed', { event: 'jumpserver.connect.failed', attempt: attempt + 1, error: lastError.message })

      if ((lastError as any).shouldRetry && attempt < MAX_JUMPSERVER_MFA_ATTEMPTS - 1) {
        logger.debug('Will retry JumpServer connection', { event: 'jumpserver.connect.retry', nextAttempt: attempt + 2 })
        await new Promise((resolve) => setTimeout(resolve, 1000))
        continue
      }
      break
    }
  }

  if (event) {
    event.sender.send('ssh:keyboard-interactive-result', {
      id: connectionInfo.id,
      status: 'failed',
      final: true
    })
  }

  throw lastError || new Error('JumpServer connection failed')
}

export const registerJumpServerHandlers = () => {
  ipcMain.handle('jumpserver:connect', async (event, connectionInfo: JumpServerConnectionInfo) => {
    try {
      return await handleJumpServerConnection(connectionInfo, event)
    } catch (error: unknown) {
      return buildErrorResponse(error)
    }
  })

  ipcMain.handle('jumpserver:shell', async (_event, { id }) => {
    const stream = jumpserverShellStreams.get(id)
    if (!stream) {
      return { status: 'error', message: 'JumpServer connection not found' }
    }

    return { status: 'success', message: 'JumpServer Shell is ready' }
  })

  ipcMain.on('jumpserver:shell:write', (_event, { id, data, marker }) => {
    const stream = jumpserverShellStreams.get(id)
    if (stream) {
      if (!jumpserverInputBuffer.has(id)) {
        jumpserverInputBuffer.set(id, '')
      }

      if (jumpserverMarkedCommands.has(id)) {
        jumpserverMarkedCommands.delete(id)
      }
      if (marker) {
        jumpserverMarkedCommands.set(id, {
          marker,
          output: '',
          rawChunks: [] as Uint8Array[],
          rawBytes: 0,
          raw: [] as Uint8Array[],
          completed: false,
          lastActivity: Date.now(),
          idleTimer: null
        })
      }
      stream.write(data)
    } else {
      logger.warn('Attempting to write to non-existent JumpServer stream', { event: 'jumpserver.write.notfound', connectionId: id })
    }
  })

  ipcMain.handle('jumpserver:conn:exec', async (_event, { id, cmd }) => {
    const conn = jumpserverConnections.get(id)
    if (!conn) {
      return {
        success: false,
        error: `No JumpServer connection for id=${id}`,
        stdout: '',
        stderr: '',
        exitCode: undefined,
        exitSignal: undefined
      }
    }

    return new Promise((resolve) => {
      conn.conn.exec(cmd, (err, stream) => {
        if (err) {
          resolve({
            success: false,
            error: err.message,
            stdout: '',
            stderr: '',
            exitCode: undefined,
            exitSignal: undefined
          })
          return
        }

        let stdout = ''
        let stderr = ''

        stream.on('data', (data: Buffer) => {
          stdout += data.toString()
        })

        stream.stderr.on('data', (data: Buffer) => {
          stderr += data.toString()
        })

        stream.on('close', (code: number, signal: string) => {
          resolve({
            success: code === 0,
            error: code !== 0 ? `Command failed with exit code: ${code}` : undefined,
            stdout,
            stderr,
            exitCode: code,
            exitSignal: signal
          })
        })
      })
    })
  })

  ipcMain.handle('jumpserver:shell:resize', async (_event, { id, cols, rows }) => {
    const stream = jumpserverShellStreams.get(id)
    if (!stream) {
      return { status: 'error', message: 'JumpServer Shell not found' }
    }

    try {
      stream.setWindow(rows, cols, 0, 0)
      return { status: 'success', message: `JumpServer window size set to ${cols}x${rows}` }
    } catch (error: unknown) {
      return { status: 'error', message: error instanceof Error ? error.message : String(error) }
    }
  })
}
