import type { Client } from 'ssh2'

export interface ProxyConfig {
  type?: 'HTTP' | 'HTTPS' | 'SOCKS4' | 'SOCKS5'
  host?: string
  port?: number
  enableProxyIdentity?: boolean
  username?: string
  password?: string
  timeout?: number
}

export interface JumpServerNavigationPath {
  selectedUserId?: number
  // The selected account itself. JumpServer v5 lists recently used accounts first, so the ID alone
  // does not identify the account on a later shell.
  selectedUser?: { name: string; username: string }
  needsPassword: boolean
  password?: string
}

export interface JumpServerConnectionData {
  conn: Client
  stream: any
  jumpserverUuid: string
  targetIp: string
  // Asset name, used to tell apart assets sharing targetIp.
  targetHostname?: string
  navigationPath: JumpServerNavigationPath
}

export interface JumpServerMarkedCommand {
  marker: string
  output: string
  completed: boolean
  rawChunks: Uint8Array[]
  rawBytes: number
  raw: Uint8Array[]
  lastActivity: number
  idleTimer: NodeJS.Timeout | null
}

export interface JumpServerExecResult {
  stdout: string
  stderr: string
  exitCode?: number
  exitSignal?: string
}

export interface JumpServerConnectionInfo {
  id: string
  assetUuid?: string
  host: string
  port?: number
  username: string
  password?: string
  privateKey?: string
  passphrase?: string
  targetIp: string
  // Asset name, used to tell apart assets sharing targetIp.
  targetHostname?: string
  terminalType?: string
  needProxy: boolean
  connIdentToken: string
  proxyConfig?: ProxyConfig
  // UUID of a personal asset used as SSH jump host (ProxyJump) to reach the bastion.
  jumpHostUuid?: string
}

export const JUMPSERVER_CONSTANTS = {
  PASSWORD_INPUT_DELAY: 100,
  DATA_COLLECTION_DELAY: 50,
  COMMAND_EXEC_TIMEOUT: 30000,
  NAVIGATION_TIMEOUT: 60000,
  DATA_SETTLE_DELAY: 100
} as const

export const MAX_JUMPSERVER_MFA_ATTEMPTS = 3

// JumpServer v5 (KoKo) opens a full-screen TUI by default on a pty of at least 80x24. Navigation
// relies on the text menu ("Opt>"), which v5 always shows on a smaller pty, so menu shells ask
// for one row less. The terminal resizes its shell once it is attached.
export const JUMPSERVER_MENU_PTY = { cols: 80, rows: 23 } as const
