import { beforeEach, describe, expect, it, vi } from 'vitest'

const { shouldOffloadMock, writeToolOutputMock, saveApiConversationHistoryMock, getGlobalStateMock } = vi.hoisted(() => ({
  shouldOffloadMock: vi.fn(() => false),
  writeToolOutputMock: vi.fn(async () => ({ relativePath: 'tool/out.txt', size: 128 })),
  saveApiConversationHistoryMock: vi.fn(async () => undefined),
  getGlobalStateMock: vi.fn(async (_key?: string) => undefined as unknown)
}))

vi.mock('electron', () => ({
  app: { getAppPath: () => '' },
  BrowserWindow: { fromWebContents: () => null },
  ipcMain: { handle: vi.fn(), on: vi.fn(), once: vi.fn(), removeAllListeners: vi.fn() },
  dialog: { showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })) }
}))

vi.mock('@storage/db/chaterm.service', () => ({
  ChatermDatabaseService: { getInstance: vi.fn(async () => ({})) }
}))
vi.mock('@storage/database', () => ({ connectAssetInfo: vi.fn(async () => undefined) }))
vi.mock('../../../../ssh/agentHandle', () => ({
  remoteSshConnect: vi.fn(),
  remoteSshDisconnect: vi.fn(),
  isWakeupSession: vi.fn().mockReturnValue(false),
  openWakeupShell: vi.fn(),
  findWakeupConnectionInfoByHost: vi.fn().mockReturnValue(null)
}))
vi.mock('@integrations/remote-terminal', () => ({
  RemoteTerminalManager: class {
    disposeAll = vi.fn()
  }
}))
vi.mock('@integrations/local-terminal', () => ({
  LocalTerminalManager: class {},
  LocalCommandProcess: class {}
}))
vi.mock('@services/telemetry/TelemetryService', () => ({ telemetryService: { captureTaskFeedback: vi.fn() } }))
vi.mock('@api/index', () => ({
  ApiHandler: class {},
  buildApiHandler: vi.fn(() => ({}))
}))
vi.mock('@core/storage/disk', () => ({
  getSavedApiConversationHistory: vi.fn(async () => []),
  getChatermMessages: vi.fn(async () => []),
  saveApiConversationHistory: saveApiConversationHistoryMock,
  saveChatermMessages: vi.fn(async () => undefined),
  touchTaskUpdatedAt: vi.fn(async () => undefined)
}))
vi.mock('@core/storage/state', () => ({
  getGlobalState: getGlobalStateMock,
  getUserConfig: vi.fn(async () => ({ language: 'en-US' }))
}))
vi.mock('../../offload', () => ({
  getOffloadDir: vi.fn(() => '/tmp/offload'),
  shouldOffload: shouldOffloadMock,
  writeToolOutput: writeToolOutputMock,
  buildOffloadPreview: vi.fn((_content: string, docPath: string) => `preview of ${docPath}`)
}))

import { Task } from '../index'
import { messagesEN } from '../messages'

describe('Task credential handling', () => {
  let task: any

  beforeEach(() => {
    vi.clearAllMocks()
    task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.messages = messagesEN
  })

  it('puts the authentication guidance above a 401 or 403 from the provider', () => {
    expect(task.formatErrorWithStatusCode({ status: 401, message: 'Incorrect API key provided' })).toBe(
      `${messagesEN.authErrorGuidance}\n\n401 - Incorrect API key provided`
    )
    expect(task.formatErrorWithStatusCode({ response: { status: 403 }, message: 'Forbidden' })).toContain(messagesEN.authErrorGuidance)
  })

  it('leaves other provider errors as they are', () => {
    expect(task.formatErrorWithStatusCode({ status: 500, message: 'upstream failed' })).toBe('500 - upstream failed')
  })

  it('hides credentials in remote URLs printed by git commands', async () => {
    task.runCommandTool = vi.fn(async () => 'origin\thttps://alice:ghp_secret@github.com/acme/app.git (fetch)')

    expect(await task.executeCommandTool('git remote -v', '10.0.0.1')).toBe('origin\thttps://alice:***@github.com/acme/app.git (fetch)')
  })

  it('hides URL credentials from non-Git commands at the model boundary too', async () => {
    const output = 'DATABASE_URL=postgres://app:pw@db/prod'
    task.runCommandTool = vi.fn(async () => output)

    expect(await task.executeCommandTool('cat .env', '10.0.0.1')).toBe('DATABASE_URL=postgres://app:***@db/prod')
  })
})
