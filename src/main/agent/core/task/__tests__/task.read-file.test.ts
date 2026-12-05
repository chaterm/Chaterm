import { Readable } from 'stream'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Mock } from 'vitest'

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

vi.mock('../offload', () => ({
  getOffloadDir: vi.fn(() => '/offload/test-task'),
  shouldOffload: vi.fn(() => false),
  writeToolOutput: vi.fn()
}))

vi.mock('../../../../services/knowledgebase', () => ({
  getKnowledgeBaseRoot: vi.fn(() => '/mock/knowledgebase')
}))

vi.mock('fs', () => ({
  createReadStream: vi.fn((p: string) => Readable.from([p.includes('knowledgebase') ? 'file content' : '']))
}))

vi.mock('@core/prompts/responses', () => ({
  getFormatResponse: () => ({
    toolError: (msg: string) => `ERROR:${msg}`
  })
}))

import { createReadStream } from 'fs'
import { Task } from '../index'
import type { ToolUse } from '@core/assistant-message'

describe('handleReadFileToolUse', () => {
  let task: any

  beforeEach(() => {
    vi.clearAllMocks()
    task = Object.create((Task as unknown as { prototype: object }).prototype) as any
    task.taskId = 'test-task'
    task.say = vi.fn().mockResolvedValue(undefined)
    task.pushToolResult = vi.fn().mockResolvedValue(undefined)
    task.saveCheckpoint = vi.fn().mockResolvedValue(undefined)
    task.getToolDescription = vi.fn(() => '[read_file]')
    task.responseFormatter = {
      toolError: (msg: string) => `ERROR:${msg}`,
      toolDenied: () => 'The user denied this operation.',
      toolResult: (msg: string) => msg
    }
  })

  it('allows reading files under knowledgebase directory', async () => {
    const block: ToolUse = {
      type: 'tool_use',
      name: 'read_file',
      params: {
        path: '/Users/test/Library/Application Support/chaterm/knowledgebase/测试方案.md',
        limit: '100',
        offset: '0'
      },
      partial: false
    }

    await task.handleReadFileToolUse(block)

    expect(createReadStream).toHaveBeenCalledTimes(1)
    const [calledPath] = (createReadStream as unknown as Mock).mock.calls[0]
    expect(String(calledPath)).toContain('knowledgebase')
    expect(task.pushToolResult).toHaveBeenCalledTimes(1)
    const contentArg = task.pushToolResult.mock.calls[0][1]
    expect(contentArg).toBe('file content')
  })

  it('skips exactly offset lines so consecutive pages neither repeat nor drop a line', async () => {
    const readPage = async (offset: string) => {
      ;(createReadStream as unknown as Mock).mockReturnValueOnce(Readable.from(['line1\nline2\nline3\nline4\nline5\n']))
      task.pushToolResult.mockClear()
      await task.handleReadFileToolUse({
        type: 'tool_use',
        name: 'read_file',
        params: { path: '/Users/test/Library/Application Support/chaterm/knowledgebase/log.txt', limit: '2', offset },
        partial: false
      } as ToolUse)
      return task.pushToolResult.mock.calls[0][1]
    }

    expect(await readPage('0')).toBe('line1\nline2')
    expect(await readPage('2')).toBe('line3\nline4')
    expect(await readPage('4')).toBe('line5')
    expect(task.say).toHaveBeenLastCalledWith('text', 'Read file log.txt L5~5\n', false)
  })

  it('denies reading files outside workspace, offload, and knowledgebase directories', async () => {
    const block: ToolUse = {
      type: 'tool_use',
      name: 'read_file',
      params: {
        path: '/etc/passwd',
        limit: '10',
        offset: '0'
      },
      partial: false
    }

    await task.handleReadFileToolUse(block)

    // Should not attempt to read the file
    expect(createReadStream).not.toHaveBeenCalled()
    expect(task.pushToolResult).toHaveBeenCalledTimes(1)
    const msg = task.pushToolResult.mock.calls[0][1] as string
    expect(msg).toContain('Access denied: file is outside workspace and offload directory')
  })

  it('resolves @knowledgebase/relPath to absolute path and reads file', async () => {
    const block: ToolUse = {
      type: 'tool_use',
      name: 'read_file',
      params: {
        path: '@knowledgebase/test/1.md',
        limit: '100',
        offset: '0'
      },
      partial: false
    }

    await task.handleReadFileToolUse(block)

    expect(createReadStream).toHaveBeenCalledTimes(1)
    const [calledPath] = (createReadStream as unknown as Mock).mock.calls[0]
    expect(String(calledPath).replace(/\\/g, '/')).toBe('/mock/knowledgebase/test/1.md')
    expect(task.pushToolResult).toHaveBeenCalledTimes(1)
    const contentArg = task.pushToolResult.mock.calls[0][1]
    expect(contentArg).toBe('file content')
  })

  it('strips leading @ when rest is absolute path and reads file', async () => {
    // Path must contain 'knowledgebase' to pass security check (isInKnowledgeBase)
    const block: ToolUse = {
      type: 'tool_use',
      name: 'read_file',
      params: {
        path: '@/Users/test/knowledgebase/test/1.md',
        limit: '100',
        offset: '0'
      },
      partial: false
    }

    await task.handleReadFileToolUse(block)

    expect(createReadStream).toHaveBeenCalledTimes(1)
    const [calledPath] = (createReadStream as unknown as Mock).mock.calls[0]
    expect(String(calledPath)).toContain('knowledgebase')
    expect(String(calledPath).replace(/\\/g, '/')).toContain('test/1.md')
    expect(task.pushToolResult).toHaveBeenCalledTimes(1)
    const contentArg = task.pushToolResult.mock.calls[0][1]
    expect(contentArg).toBe('file content')
  })
})
