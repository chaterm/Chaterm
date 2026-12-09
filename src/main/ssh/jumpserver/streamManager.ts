import { hasPasswordPrompt, hasPasswordError, detectDirectConnectionReason } from './navigator'
import { hasUserSelectionPrompt, pickJumpServerAssetId, findJumpServerUserId } from './parser'
import { OutputParser } from './executor'
import { jumpserverConnections, jumpserverExecStreams, deleteExecStreamPromise, getExecStreamPromise, setExecStreamPromise } from './state'
import { JUMPSERVER_CONSTANTS, JUMPSERVER_MENU_PTY, type JumpServerNavigationPath } from './constants'
const logger = createLogger('jumpserver')

export async function navigateToJumpServerAsset(
  stream: any,
  targetIp: string,
  navigationPath: JumpServerNavigationPath,
  jumpserverUuid: string,
  targetHostname?: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    let outputBuffer = ''
    let connectionPhase = 'connecting'
    let connectionEstablished = false
    // JumpServer v5 lists the assets again when a connection attempt fails; selecting again would retry forever.
    let assetSelected = false

    const cleanup = () => {
      stream.removeListener('data', dataHandler)
      stream.removeListener('error', errorHandler)
      stream.removeListener('close', closeHandler)
    }

    const handleNavigationSuccess = (reason: string) => {
      if (connectionEstablished) return
      connectionEstablished = true
      logger.debug('JumpServer exec stream navigation successful', { event: 'jumpserver.exec.navigation.success', jumpserverUuid, reason })
      connectionPhase = 'connected'
      outputBuffer = ''
      cleanup()
      resolve()
    }

    const dataHandler = (data: Buffer) => {
      const ansiRegex = /[\u001b\u009b][[()#;?]*.{0,2}(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nry=><]/g
      const chunk = data.toString().replace(ansiRegex, '')
      outputBuffer += chunk

      if (connectionPhase === 'connecting' && outputBuffer.includes('Opt>')) {
        logger.debug('JumpServer exec stream: Menu detected', { event: 'jumpserver.exec.menu.detected' })
        connectionPhase = 'inputIp'
        outputBuffer = ''
        stream.write(targetIp + '\r')
        return
      }

      if (connectionPhase === 'inputIp') {
        const assetId = pickJumpServerAssetId(outputBuffer, targetIp, targetHostname)
        if (assetId !== null && !assetSelected) {
          logger.debug('JumpServer exec stream: Multiple assets share the target IP, selecting by name', {
            event: 'jumpserver.exec.asset.select',
            assetId
          })
          assetSelected = true
          outputBuffer = ''
          stream.write(assetId.toString() + '\r')
          return
        }

        if (hasUserSelectionPrompt(outputBuffer)) {
          // JumpServer v5 moves recently used accounts to the top, so look the account up again
          const selectedUserId =
            (navigationPath.selectedUser && findJumpServerUserId(outputBuffer, navigationPath.selectedUser)) ?? navigationPath.selectedUserId
          if (selectedUserId !== undefined) {
            logger.debug('JumpServer exec stream: User selection prompt detected, auto-selecting', {
              event: 'jumpserver.exec.user.autoselect',
              selectedUserId
            })
            connectionPhase = 'selectUser'
            outputBuffer = ''
            stream.write(selectedUserId.toString() + '\r')
          } else {
            cleanup()
            reject(new Error('JumpServer exec stream: Multiple user scenario detected but selectedUserId not provided'))
          }
          return
        }

        if (hasPasswordPrompt(outputBuffer)) {
          if (navigationPath.password) {
            logger.debug('JumpServer exec stream: Password prompt detected, using saved password', { event: 'jumpserver.exec.auth.password' })
            connectionPhase = 'inputPassword'
            outputBuffer = ''
            setTimeout(() => {
              stream.write(navigationPath.password + '\r')
            }, JUMPSERVER_CONSTANTS.PASSWORD_INPUT_DELAY)
          } else {
            const reason = detectDirectConnectionReason(outputBuffer)
            if (reason) {
              logger.debug('JumpServer exec stream: No password, attempting direct connection', { event: 'jumpserver.exec.connect.direct', reason })
              handleNavigationSuccess(`Direct connection without password - ${reason}`)
            } else {
              logger.warn('JumpServer exec stream: Password required but not recorded', { event: 'jumpserver.exec.auth.missing' })
            }
          }
          return
        }

        const reason = detectDirectConnectionReason(outputBuffer)
        if (reason) {
          handleNavigationSuccess(`No password required - ${reason}`)
        }
        return
      }

      if (connectionPhase === 'selectUser') {
        if (hasPasswordPrompt(outputBuffer)) {
          if (navigationPath.password) {
            logger.debug('JumpServer exec stream: Password prompt after user selection', { event: 'jumpserver.exec.auth.password' })
            connectionPhase = 'inputPassword'
            outputBuffer = ''
            setTimeout(() => {
              stream.write(navigationPath.password + '\r')
            }, JUMPSERVER_CONSTANTS.PASSWORD_INPUT_DELAY)
          } else {
            const reason = detectDirectConnectionReason(outputBuffer)
            if (reason) {
              logger.debug('JumpServer exec stream: No password after user selection, direct connection', {
                event: 'jumpserver.exec.connect.direct',
                reason
              })
              handleNavigationSuccess(`Direct connection without password after user selection - ${reason}`)
            } else {
              logger.warn('JumpServer exec stream: Password required after user selection but not recorded', {
                event: 'jumpserver.exec.auth.missing'
              })
            }
          }
          return
        }

        const reason = detectDirectConnectionReason(outputBuffer)
        if (reason) {
          handleNavigationSuccess(`After user selection - ${reason}`)
        }
        return
      }

      if (connectionPhase === 'inputPassword') {
        if (hasPasswordError(outputBuffer)) {
          cleanup()
          reject(new Error('JumpServer exec stream: Password authentication failed'))
          return
        }

        const reason = detectDirectConnectionReason(outputBuffer)
        if (reason) {
          handleNavigationSuccess(`After password verification - ${reason}`)
        }
      }
    }

    const errorHandler = (error: Error) => {
      logger.error('JumpServer exec stream navigation error', { event: 'jumpserver.exec.navigation.error', error: error.message })
      cleanup()
      clearTimeout(timeout)
      reject(error)
    }

    const closeHandler = () => {
      logger.debug('JumpServer exec stream closed during navigation', { event: 'jumpserver.exec.stream.close' })
      cleanup()
      if (connectionPhase !== 'connected') {
        clearTimeout(timeout)
        reject(new Error('exec stream closed before navigation completed'))
      }
    }

    stream.on('data', dataHandler)
    stream.on('error', errorHandler)
    stream.on('close', closeHandler)

    const timeout = setTimeout(() => {
      cleanup()
      reject(new Error('JumpServer exec stream navigation timeout'))
    }, JUMPSERVER_CONSTANTS.NAVIGATION_TIMEOUT)
    const clearNavigationTimeout = () => clearTimeout(timeout)

    const originalResolve = resolve
    resolve = (value?: any) => {
      clearNavigationTimeout()
      originalResolve(value)
    }

    const originalReject = reject
    reject = (reason?: any) => {
      clearNavigationTimeout()
      originalReject(reason)
    }
  })
}

export async function createJumpServerExecStream(connectionId: string): Promise<any> {
  if (jumpserverExecStreams.has(connectionId)) {
    logger.debug('Reusing existing exec stream', { event: 'jumpserver.exec.reuse', connectionId })
    return jumpserverExecStreams.get(connectionId)
  }

  const existingPromise = getExecStreamPromise(connectionId)
  if (existingPromise) {
    logger.debug('Waiting for exec stream being created', { event: 'jumpserver.exec.wait', connectionId })
    return existingPromise
  }

  logger.debug('Starting to create new exec stream', { event: 'jumpserver.exec.create', connectionId })

  const creationPromise = (async () => {
    try {
      const connData = jumpserverConnections.get(connectionId)
      if (!connData) {
        logger.error('Connection data not found for exec stream', { event: 'jumpserver.exec.notfound', connectionId })
        throw new Error(`JumpServer connection not found: ${connectionId}`)
      }

      const { conn, jumpserverUuid, targetIp, targetHostname, navigationPath } = connData

      if (!targetIp) {
        logger.error('Target asset information missing', { event: 'jumpserver.exec.target.missing', connectionId })
        throw new Error(`JumpServer unable to get target asset information: ${connectionId}`)
      }

      if (!navigationPath) {
        logger.error('Navigation path not recorded', { event: 'jumpserver.exec.navpath.missing', connectionId })
        throw new Error(`JumpServer connection missing navigation path: ${connectionId}`)
      }

      const execStream: any = await new Promise((resolve, reject) => {
        conn.shell({ term: 'xterm-256color', ...JUMPSERVER_MENU_PTY }, (err: Error | undefined, stream: any) => {
          if (err) {
            logger.error('Exec stream creation failed', { event: 'jumpserver.exec.create.error', connectionId, error: err.message })
            reject(err)
          } else {
            resolve(stream)
          }
        })
      })

      await navigateToJumpServerAsset(execStream, targetIp, navigationPath, jumpserverUuid, targetHostname)

      jumpserverExecStreams.set(connectionId, execStream)

      execStream.on('close', () => {
        jumpserverExecStreams.delete(connectionId)
        deleteExecStreamPromise(connectionId)
      })

      deleteExecStreamPromise(connectionId)
      return execStream
    } catch (error) {
      deleteExecStreamPromise(connectionId)
      throw error
    }
  })()

  setExecStreamPromise(connectionId, creationPromise)
  return creationPromise
}

export async function executeCommandOnJumpServerExec(
  execStream: any,
  cmd: string
): Promise<{
  success: boolean
  stdout?: string
  stderr?: string
  exitCode?: number
  error?: string
}> {
  return new Promise((resolve) => {
    const { marker, exitCodeMarker } = OutputParser.generateMarkers()

    let outputBuffer = ''
    let timeoutHandle: NodeJS.Timeout
    let commandSent = false

    const dataHandler = (data: Buffer) => {
      if (!commandSent) return

      const chunk = data.toString()
      outputBuffer += chunk

      const hasMarker = outputBuffer.includes(marker)
      const hasExitCode = new RegExp(`${exitCodeMarker}\\d+`).test(outputBuffer)

      if (hasMarker && hasExitCode) {
        setTimeout(() => {
          cleanup()

          try {
            const markerPattern = new RegExp(`[\\r\\n]${marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\r\\n]`)
            const markerMatch = outputBuffer.match(markerPattern)

            if (!markerMatch || markerMatch.index === undefined) {
              throw new Error('Marker not found or format incorrect')
            }

            const rawOutput = outputBuffer.substring(0, markerMatch.index + 1)
            const stdout = OutputParser.cleanCommandOutput(rawOutput)
            const exitCode = OutputParser.extractExitCode(outputBuffer, exitCodeMarker)

            resolve({
              success: exitCode === 0,
              stdout,
              stderr: '',
              exitCode
            })
          } catch (parseError) {
            logger.error('Command output parsing error', {
              event: 'jumpserver.exec.parse.error',
              error: parseError
            })
            resolve({
              success: false,
              error: `Failed to parse command output: ${parseError}`,
              stdout: outputBuffer,
              stderr: '',
              exitCode: undefined
            })
          }
        }, JUMPSERVER_CONSTANTS.DATA_SETTLE_DELAY)
      }
    }

    const cleanup = () => {
      execStream.removeListener('data', dataHandler)
      clearTimeout(timeoutHandle)
    }

    timeoutHandle = setTimeout(() => {
      logger.warn('Command execution timeout', { event: 'jumpserver.exec.timeout', timeoutMs: JUMPSERVER_CONSTANTS.COMMAND_EXEC_TIMEOUT })
      cleanup()
      resolve({
        success: false,
        error: 'Command execution timeout',
        stdout: outputBuffer,
        stderr: '',
        exitCode: undefined
      })
    }, JUMPSERVER_CONSTANTS.COMMAND_EXEC_TIMEOUT)

    execStream.on('data', dataHandler)

    // Leading space prevents the command from being recorded in shell history
    const fullCommand = ` ${cmd}; echo "${marker}"; echo "${exitCodeMarker}$?"\r`
    execStream.write(fullCommand)

    setTimeout(() => {
      commandSent = true
    }, JUMPSERVER_CONSTANTS.DATA_COLLECTION_DELAY)
  })
}
