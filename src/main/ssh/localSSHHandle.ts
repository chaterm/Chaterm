import { ipcMain, BrowserWindow } from 'electron'
import * as pty from 'node-pty'
import * as os from 'os'
import * as path from 'path'
import * as fs from 'fs'
import { getUserConfig } from '../agent/core/storage/state'
import { findOnWindowsPath, toAbsoluteWindowsShell, windowsSystemCmd } from '../agent/integrations/local-terminal/windowsShell'
import { createTerminalOutputBuffer, type TerminalOutputBuffer } from '../services/terminalOutputBuffer'
import { enterpriseUsageStatsService } from '../services/enterpriseUsageStatsService'
const localLogger = createLogger('terminal')

// Import language translations
const translations = {
  'zh-CN': {
    localhost: '本地连接'
  },
  'zh-TW': {
    localhost: '本地連接'
  },
  'en-US': {
    localhost: 'Localhost'
  },
  'ja-JP': {
    localhost: 'ローカルホスト'
  },
  'ko-KR': {
    localhost: '로컬 호스트'
  },
  'de-DE': {
    localhost: 'Lokaler Host'
  },
  'fr-FR': {
    localhost: 'Hôte local'
  },
  'it-IT': {
    localhost: 'Host locale'
  },
  'pt-PT': {
    localhost: 'Host local'
  },
  'ru-RU': {
    localhost: 'Локальный хост'
  },
  'ar-AR': {
    localhost: 'المضيف المحلي'
  }
}

// Function to get user's language preference
const getUserLanguage = async (): Promise<string> => {
  try {
    const userConfig = await getUserConfig()
    return userConfig?.language || 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

// Function to get translated text
const getTranslation = async (key: string, lang?: string): Promise<string> => {
  const language = lang || (await getUserLanguage())
  return translations[language]?.[key] || translations['zh-CN'][key] || key
}

interface LocalTerminalConfig {
  id: string
  shell?: string
  cwd?: string
  env?: Record<string, string>
  cols?: number
  rows?: number
  termType?: string
  startupMode?: 'interactive' | 'fast'
}

interface LocalTerminal {
  id: string
  pty: pty.IPty
  isAlive: boolean
  shell: string
  outputBuffer: TerminalOutputBuffer
}

interface ShellItem {
  key: string
  title: string
  ip: string
  uuid: string
  group_name: string
  label: string
  authType: string
  port: number
  username: string
  password: string
  key_chain_id: number
  asset_type: string
  organizationId: string
}

interface LocalShellsResult {
  key: string
  title: string
  children: ShellItem[]
}

const terminals: Map<string, LocalTerminal> = new Map()

const sendToRenderer = (channel: string, data: unknown) => {
  const windows = BrowserWindow.getAllWindows()
  windows.forEach((window) => {
    window.webContents.send(channel, data)
  })
}

const getDefaultShell = (): string => {
  const platform = os.platform()
  switch (platform) {
    case 'win32':
      return process.env.SHELL || findExecutable(['pwsh.exe', 'powershell.exe', 'cmd.exe']) || windowsSystemCmd()
    case 'darwin':
      return process.env.SHELL || findExecutable(['/bin/zsh', '/bin/bash']) || '/bin/bash'
    case 'linux':
    default:
      return process.env.SHELL || '/bin/bash'
  }
}

const getLocalShellStartupArgs = (shellBase: string, startupMode: LocalTerminalConfig['startupMode']): string[] => {
  if (os.platform() === 'win32') return []
  if (startupMode !== 'fast') return []

  switch (shellBase) {
    case 'zsh':
      return ['-f']
    case 'bash':
      return ['--noprofile', '--norc']
    case 'fish':
      return ['--no-config']
    default:
      return []
  }
}

const buildLocalTerminalEnv = (overrides?: Record<string, string>): NodeJS.ProcessEnv => {
  const env = { ...process.env, ...overrides }

  for (const key of Object.keys(env)) {
    if (key.startsWith('VSCODE_') || key.startsWith('CURSOR_')) {
      delete env[key]
    }
  }

  env.TERM_PROGRAM = 'Chaterm'
  return env
}

const createTerminal = async (config: LocalTerminalConfig): Promise<LocalTerminal> => {
  const requestedShell = config.shell || getDefaultShell()
  // A bare shell name on Windows would resolve against the terminal's working directory first.
  const shell = os.platform() === 'win32' ? toAbsoluteWindowsShell(requestedShell, findExecutable) : requestedShell
  const cwd = config.cwd || os.homedir()
  const env = buildLocalTerminalEnv(config.env)
  const shellBase = path.basename(shell)
  const startupMode = config.startupMode || 'interactive'
  const args = getLocalShellStartupArgs(shellBase, startupMode)

  // Fast mode intentionally skips shell startup files. This keeps the local
  // terminal responsive when user shell configs are slow, at the cost of aliases
  // or PATH mutations that only exist in those startup files.

  localLogger.info('Creating local terminal', {
    event: 'terminal.local.connect.start',
    terminalId: config.id,
    shell,
    cwd
  })

  const ptyProcess = pty.spawn(shell, args, {
    name: config.termType || 'xterm',
    cols: config.cols || 80,
    rows: config.rows || 24,
    cwd,
    env
  })
  const outputBuffer = createTerminalOutputBuffer({
    send: (data) => sendToRenderer(`local:data:${config.id}`, data)
  })
  const terminal: LocalTerminal = {
    id: config.id,
    pty: ptyProcess,
    isAlive: true,
    shell: shell,
    outputBuffer
  }

  ptyProcess.onData((data) => {
    if (data.includes('command not found') || data.includes('error') || data.includes('Error')) {
      sendToRenderer(`local:error:${config.id}`, data)
    }
    outputBuffer.push(data)
  })

  ptyProcess.onExit((exitCode) => {
    localLogger.debug('Local terminal exited', { event: 'terminal.exit', terminalId: config.id, exitCode: exitCode?.exitCode })
    terminal.isAlive = false
    outputBuffer.flush()
    outputBuffer.dispose()
    sendToRenderer(`local:exit:${config.id}`, exitCode)
    terminals.delete(config.id)
  })

  terminals.set(config.id, terminal)
  localLogger.info('Local terminal created', {
    event: 'terminal.local.connect.success',
    terminalId: config.id,
    shell
  })
  return terminal
}

const closeTerminal = (terminalId: string) => {
  const terminal = terminals.get(terminalId)
  if (terminal) {
    try {
      terminal.outputBuffer.flush()
      terminal.outputBuffer.dispose()
      terminal.pty.kill()
      terminal.isAlive = false
      terminals.delete(terminalId)
      localLogger.info('Local terminal closed', { event: 'terminal.local.disconnect.success', terminalId })
      return { success: true }
    } catch (error: unknown) {
      const e = error as Error
      localLogger.error('Failed to close local terminal', {
        event: 'terminal.local.disconnect.error',
        terminalId,
        error: e.message
      })
      return { success: false, message: e.message }
    }
  }
  localLogger.warn('Attempted to close non-existent local terminal', {
    event: 'terminal.local.disconnect.notfound',
    terminalId
  })
  return { success: false, message: 'Terminal not found' }
}

const getAvailableShells = async (): Promise<LocalShellsResult> => {
  const platform = os.platform()
  const shells: ShellItem[] = []

  // Get system default shell
  const defaultShell = getDefaultShell()
  localLogger.debug('System default shell detected', { event: 'terminal.shell', shell: defaultShell })

  // Define shell candidates based on platform
  let candidates: { name: string; path: string }[] = []

  if (platform === 'win32') {
    candidates = [
      { name: 'Command Prompt (CMD)', path: 'cmd.exe' },
      { name: 'PowerShell Core 7+', path: 'pwsh.exe' },
      { name: 'Windows PowerShell', path: 'powershell.exe' },
      { name: 'Git Bash Terminal', path: 'bash.exe' }
    ]
  } else if (platform === 'darwin') {
    // macOS: only show default shell
    const shellName = path.basename(defaultShell)
    candidates = [{ name: `${shellName} Shell (Default)`, path: defaultShell }]
  } else {
    // Linux: prioritize default shell, then add other common shells
    const commonShells = [
      { name: 'Bash Shell', path: '/bin/bash' },
      { name: 'Zsh Shell', path: '/bin/zsh' },
      { name: 'Fish Shell', path: '/usr/bin/fish' },
      { name: 'Dash Shell', path: '/bin/dash' }
    ]

    // Find default shell and mark it as default
    const defaultShellInfo = commonShells.find((shell) => shell.path === defaultShell)
    if (defaultShellInfo) {
      defaultShellInfo.name += ' (Default)'
      candidates = [defaultShellInfo, ...commonShells.filter((shell) => shell.path !== defaultShell)]
    } else {
      // If default shell not in common list, add it first
      const shellName = path.basename(defaultShell)
      candidates = [{ name: `${shellName} Shell (Default)`, path: defaultShell }, ...commonShells]
    }
  }

  for (const candidate of candidates) {
    const actualPath = platform === 'win32' ? findExecutable([candidate.path]) || candidate.path : candidate.path

    if (isShellAvailable(actualPath)) {
      shells.push({
        key: `local-shell-${candidate.name.toLowerCase().replace(/\s+/g, '-')}`,
        title: candidate.name,
        ip: '127.0.0.1',
        uuid: actualPath, // Use shell path as uuid
        group_name: await getTranslation('localhost'),
        label: await getTranslation('localhost'),
        authType: '',
        port: 0,
        username: '',
        password: '',
        key_chain_id: 0,
        asset_type: 'shell',
        organizationId: 'person'
      })
    }
  }

  return {
    key: 'localTerm',
    title: await getTranslation('localhost'),
    children: shells
  }
}

const findExecutable = (commands: string[]): string | null => {
  for (const cmd of commands) {
    try {
      if (os.platform() === 'win32') {
        const searchPaths: string[] = []

        if (cmd === 'pwsh.exe') {
          // Find PowerShell 7+ path
          searchPaths.push(
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'PowerShell', '7', cmd),
            path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'PowerShell', '7', cmd),
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'PowerShell', '6', cmd)
          )
        } else if (cmd === 'powershell.exe') {
          // Find PowerShell path
          searchPaths.push(
            path.join(process.env.SYSTEMROOT || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', cmd),
            path.join(process.env.SYSTEMROOT || 'C:\\Windows', 'System32', cmd)
          )
        } else if (cmd === 'cmd.exe') {
          // Find Command path
          searchPaths.push(path.join(process.env.SYSTEMROOT || 'C:\\Windows', 'System32', cmd))
        } else if (cmd === 'bash.exe') {
          // Find Git Bash path
          searchPaths.push(
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Git', 'bin', cmd),
            path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Git', 'bin', cmd),
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Git', 'usr', 'bin', cmd)
          )
        }

        for (const fullPath of searchPaths) {
          if (fs.existsSync(fullPath)) {
            return fullPath
          }
        }

        const onPath = findOnWindowsPath(cmd)
        if (onPath) {
          return onPath
        }
      } else {
        // Unix/Linux/macOS systems
        if (fs.existsSync(cmd) && fs.statSync(cmd).mode & parseInt('111', 8)) {
          return cmd
        }

        try {
          const { execSync } = require('child_process')
          const result = execSync(`which ${cmd}`, { encoding: 'utf8', stdio: 'pipe' })
          const foundPath = result.trim()
          if (foundPath && fs.existsSync(foundPath)) {
            return foundPath
          }
        } catch {}
      }
    } catch {}
  }
  return null
}
const isShellAvailable = (shellPath: string): boolean => {
  try {
    return fs.existsSync(shellPath)
  } catch {
    return false
  }
}
export const registerLocalSSHHandlers = () => {
  ipcMain.handle('local:connect', async (_event, config: LocalTerminalConfig) => {
    try {
      await createTerminal(config)
      void enterpriseUsageStatsService.captureEvent({
        eventType: 'desktop_ssh_connected',
        eventAt: new Date().toISOString()
      })
      return { success: true, message: 'Local terminal connected successfully' }
    } catch (error: unknown) {
      localLogger.error('Local terminal connection failed', {
        event: 'terminal.error',
        error: error instanceof Error ? error.message : String(error)
      })
      const e = error as Error
      return { success: false, message: e.message }
    }
  })

  ipcMain.handle('local:send:data', (_event, terminalId: string, data: string) => {
    const terminal = terminals.get(terminalId)
    if (terminal && terminal.isAlive) {
      if (data.endsWith('\n')) {
        const command = data.slice(0, -1)
        const platform = os.platform()
        terminal.pty.write(command)
        const shellPath = terminal.shell || ''
        const isGitBash = shellPath.toLowerCase().includes('git') && shellPath.toLowerCase().includes('bash')

        if (platform === 'win32' && !isGitBash) {
          terminal.pty.write('\r')
        } else {
          terminal.pty.write('\n')
        }
      } else {
        terminal.pty.write(data)
      }
      return { success: true }
    }
    return { success: false, message: 'Terminal not found or not alive' }
  })

  ipcMain.handle('local:resize', (_event, terminalId: string, cols: number, rows: number) => {
    const terminal = terminals.get(terminalId)
    if (terminal && terminal.isAlive) {
      terminal.pty.resize(cols, rows)
      return { success: true }
    }
    return { success: false, message: 'Terminal not found or not alive' }
  })

  ipcMain.handle('local:close', (_event, terminalId: string) => {
    return closeTerminal(terminalId)
  })

  ipcMain.handle('local:get:shells', async () => {
    return getAvailableShells()
  })

  ipcMain.handle('local:get-working-directory', async () => {
    try {
      const cwd = process.cwd()
      return { success: true, cwd }
    } catch (error: unknown) {
      const e = error as Error
      return { success: false, error: e.message }
    }
  })

  ipcMain.handle('local:execute-command', async (_event, command: string) => {
    try {
      const { execSync } = require('child_process')
      const output = execSync(command, {
        encoding: 'utf8',
        timeout: 30000,
        maxBuffer: 1024 * 1024
      })
      return {
        success: true,
        output: output.toString()
      }
    } catch (error: unknown) {
      let errorMessage = 'Unknown error'
      let outputMessage = ''
      if (error instanceof Error) {
        errorMessage = error.message
        const execError = error as Error & {
          stdout?: Buffer | string
          stderr?: Buffer | string
          status?: number
          signal?: string
        }

        if (execError.stdout) {
          outputMessage = execError.stdout.toString()
        }
      } else if (typeof error === 'string') {
        errorMessage = error
      } else if (error && typeof error === 'object') {
        errorMessage = (error as Record<string, unknown>).message?.toString() || 'Command execution failed'

        if ('stdout' in error) {
          const stdout = (error as Record<string, unknown>).stdout
          outputMessage = stdout ? stdout.toString() : ''
        }
      }

      return {
        success: false,
        error: errorMessage,
        output: outputMessage
      }
    }
  })
}
