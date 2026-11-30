import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronState = vi.hoisted(() => ({ focused: null as unknown, all: [] as unknown[] }))

vi.mock('electron', () => ({
  app: {
    getPath: () => '/tmp/chaterm-external-mcp-test',
    getAppPath: () => process.cwd(),
    setPath: () => undefined,
    isPackaged: false
  },
  webContents: {
    getFocusedWebContents: () => electronState.focused,
    getAllWebContents: () => electronState.all
  }
}))

vi.mock('../execution-service', () => ({
  RemoteExecutionService: class {
    reset() {
      return undefined
    }
    async dispose() {
      return Promise.resolve()
    }
  }
}))

vi.mock('../../../agent/core/storage/state', () => ({
  getGlobalState: vi.fn().mockResolvedValue({ enabled: false })
}))

vi.mock('../../../storage/database', () => ({
  connectAssetInfo: vi.fn().mockResolvedValue(null)
}))

import { createServer, type Server } from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { ExternalMcpServer } from '../server'
import { connectAssetInfo } from '../../../storage/database'

describe('ExternalMcpServer', () => {
  let server: ExternalMcpServer

  beforeEach(async () => {
    server = new ExternalMcpServer(
      async () =>
        ({
          listMcpTargets: () => [{ target_id: 'asset-1', name: 'test', host: '127.0.0.1', port: 22, connection_type: 'ssh', group: null }],
          getMcpTarget: (id: string) =>
            id === 'asset-1' ? { target_id: 'asset-1', name: 'test', host: '127.0.0.1', port: 22, connection_type: 'ssh', group: null } : null
        }) as any,
      '/tmp/chaterm-external-mcp-test/external-mcp.json'
    )
  })

  it('serves only the two Chaterm tools over Streamable HTTP without credentials', async () => {
    await server.setEnabled(true)
    const status = server.status()
    expect(status).toEqual({ enabled: true, endpoint: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/) })

    const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: { elicitation: {} } })
    const transport = new StreamableHTTPClientTransport(new URL(status.endpoint!))
    await client.connect(transport)
    const tools = await client.listTools()
    expect(tools.tools.map((tool) => tool.name)).toEqual(['chaterm_list_targets', 'chaterm_exec', 'chaterm_refresh_targets'])
    await client.close()
    await server.dispose()
  })

  it('rejects requests from a foreign browser origin', async () => {
    await server.setEnabled(true)
    const status = server.status()
    const response = await fetch(status.endpoint!, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
    })
    expect(response.status).toBe(403)
    await server.dispose()
  })

  it('reports no endpoint once disabled', async () => {
    await server.setEnabled(true)
    expect(await server.setEnabled(false)).toEqual({ enabled: false, endpoint: null })
  })

  describe('chaterm_exec approval elicitation', () => {
    const callExec = async (client: Client) => {
      const result = await client.callTool({
        name: 'chaterm_exec',
        arguments: { target_id: 'asset-1', command: 'echo hi', requires_approval: true }
      })
      return (result.content as Array<{ text: string }>)[0].text
    }

    const connectWithElicitation = async (respond: () => { action: 'accept' | 'decline' | 'cancel' }) => {
      await server.setEnabled(true)
      const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: { elicitation: {} } })
      await client.connect(new StreamableHTTPClientTransport(new URL(server.status().endpoint!)))
      client.setRequestHandler(ElicitRequestSchema, () => respond())
      return client
    }

    it('accept proceeds past the prompt (no approve field required)', async () => {
      const client = await connectWithElicitation(() => ({ action: 'accept' }))
      // connectAssetInfo returns null, so an accepted prompt reaches invalid_target
      expect(await callExec(client)).toContain('invalid_target')
      await client.close()
      await server.dispose()
    })

    it('decline returns approval_denied', async () => {
      const client = await connectWithElicitation(() => ({ action: 'decline' }))
      expect(await callExec(client)).toContain('approval_denied')
      await client.close()
      await server.dispose()
    })

    it('cancel returns approval_cancelled', async () => {
      const client = await connectWithElicitation(() => ({ action: 'cancel' }))
      expect(await callExec(client)).toContain('approval_cancelled')
      await client.close()
      await server.dispose()
    })
  })

  describe('chaterm_refresh_targets', () => {
    const opened: ExternalMcpServer[] = []
    const clients: Client[] = []

    afterEach(async () => {
      for (const client of clients.splice(0)) await client.close().catch(() => undefined)
      for (const s of opened.splice(0)) await s.dispose()
      electronState.focused = null
      electronState.all = []
      vi.mocked(connectAssetInfo).mockReset().mockResolvedValue(null)
    })

    const storedBastion = { asset_ip: '10.0.0.5', port: 2222, username: 'ops', password: 'pw', key_chain_id: 7 }

    const openClient = async (refresh: (...args: any[]) => unknown, options: { elicitation?: boolean; respond?: (request: any) => any } = {}) => {
      const db = {
        listMcpTargets: () => [],
        getMcpTarget: () => null,
        listMcpOrganizationUuids: () => ['org-1'],
        refreshOrganizationAssetsWithAuth: vi.fn(refresh)
      }
      const s = new ExternalMcpServer(async () => db as any, '/tmp/chaterm-external-mcp-test/external-mcp.json')
      opened.push(s)
      await s.setEnabled(true)
      const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: options.elicitation === false ? {} : { elicitation: {} } })
      await client.connect(new StreamableHTTPClientTransport(new URL(s.status().endpoint!)))
      clients.push(client)
      if (options.respond) client.setRequestHandler(ElicitRequestSchema, options.respond)
      return { client, db }
    }

    const callRefresh = async (client: Client) => {
      const result = await client.callTool({ name: 'chaterm_refresh_targets', arguments: {} })
      return { isError: result.isError, ...(result.structuredContent as object) }
    }

    it('refreshes each bastion with its stored credentials and the renderer session token', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce({ ...storedBastion, auth_type: 'keyBased' })
      electronState.focused = { executeJavaScript: async () => 'session-token' }
      const { client, db } = await openClient(async () => ({ data: { message: 'success', totalAssets: 12 } }))

      expect(await callRefresh(client)).toEqual({ isError: false, organizations: [{ uuid: 'org-1', status: 'success', totalAssets: 12 }] })
      expect(db.refreshOrganizationAssetsWithAuth).toHaveBeenCalledWith(
        'org-1',
        { host: '10.0.0.5', port: 2222, username: 'ops', password: 'pw', keyChain: 7, connIdentToken: 'session-token' },
        expect.any(Function)
      )
      await client.close()
    })

    it('passes no keychain for a password-credential bastion so the resolved password is used', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce({ ...storedBastion, auth_type: 'passwordCredential' })
      const { client, db } = await openClient(async () => ({ data: { message: 'success', totalAssets: 1 } }))

      await callRefresh(client)
      expect(db.refreshOrganizationAssetsWithAuth.mock.calls[0][1]).toMatchObject({ password: 'pw', keyChain: undefined })
      await client.close()
    })

    it('reports a bastion whose credential lookup throws as failed instead of failing the whole call', async () => {
      vi.mocked(connectAssetInfo).mockRejectedValueOnce(new Error('database is locked'))
      const { client } = await openClient(async () => ({ data: { message: 'success' } }))

      expect(await callRefresh(client)).toEqual({
        isError: true,
        organizations: [{ uuid: 'org-1', status: 'failed', error: 'database is locked' }]
      })
      await client.close()
    })

    it('answers the bastion two-factor prompt through an elicitation form', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce(storedBastion)
      const finish = vi.fn()
      const requests: any[] = []
      const { client } = await openClient(
        async (_uuid: string, _config: unknown, handler: (prompts: unknown[], done: typeof finish) => Promise<void>) => {
          await handler([{ prompt: 'Verification code:' }], finish)
          return { data: { message: 'success', totalAssets: 3 } }
        },
        {
          respond: (request) => {
            requests.push(request)
            return { action: 'accept', content: { response0: '123456' } }
          }
        }
      )

      expect(await callRefresh(client)).toMatchObject({ isError: false, organizations: [{ status: 'success' }] })
      expect(finish).toHaveBeenCalledWith(['123456'])
      expect(requests[0].params.requestedSchema.properties).toEqual({ response0: { type: 'string', title: 'Verification code:' } })
      await client.close()
    })

    it('treats an accepted prompt without content as empty answers', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce(storedBastion)
      const finish = vi.fn()
      const { client } = await openClient(
        async (_uuid: string, _config: unknown, handler: (prompts: unknown[], done: typeof finish) => Promise<void>) => {
          await handler([{ prompt: 'Code:' }], finish)
          return { data: { message: 'success', totalAssets: 0 } }
        },
        { respond: () => ({ action: 'accept' }) }
      )

      await callRefresh(client)
      expect(finish).toHaveBeenCalledWith([''])
      await client.close()
    })

    it('reports a declined two-factor prompt as a failed bastion and defaults the port to 22', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce({ ...storedBastion, port: undefined })
      const finish = vi.fn()
      const { client, db } = await openClient(
        async (_uuid: string, _config: unknown, handler: (prompts: unknown[], done: typeof finish) => Promise<void>) => {
          await handler([{ prompt: 'Code:' }], finish).catch(() => undefined)
          return { data: { message: 'failed', error: new Error('Two-factor prompt was declined') } }
        },
        { respond: () => ({ action: 'decline' }) }
      )

      expect(await callRefresh(client)).toEqual({
        isError: true,
        organizations: [{ uuid: 'org-1', status: 'failed', error: 'Two-factor prompt was declined' }]
      })
      expect(finish).toHaveBeenCalledWith([])
      expect(db.refreshOrganizationAssetsWithAuth.mock.calls[0][1].port).toBe(22)
      await client.close()
    })

    it('reports a non-Error failure with a generic message', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce(storedBastion)
      const { client } = await openClient(async () => ({ data: { message: 'failed', error: 'boom' } }))

      expect(await callRefresh(client)).toMatchObject({ isError: true, organizations: [{ status: 'failed', error: 'Refresh failed' }] })
      await client.close()
    })

    it('fails the bastion without refreshing when its credentials are missing', async () => {
      const { client, db } = await openClient(async () => ({ data: { message: 'success' } }))

      expect(await callRefresh(client)).toEqual({
        isError: true,
        organizations: [{ uuid: 'org-1', status: 'failed', error: 'Organization credentials are unavailable' }]
      })
      expect(db.refreshOrganizationAssetsWithAuth).not.toHaveBeenCalled()
      await client.close()
    })

    it('reports an unsupported client when two-factor prompts cannot be elicited', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce(storedBastion)
      const finish = vi.fn()
      const { client } = await openClient(
        async (_uuid: string, _config: unknown, handler: (prompts: unknown[], done: typeof finish) => Promise<void>) => {
          await handler([{ prompt: 'Code:' }], finish).catch(() => undefined)
          return { data: { message: 'failed', error: new Error('no prompt') } }
        },
        { elicitation: false }
      )

      expect(await callRefresh(client)).toMatchObject({ isError: true, organizations: [{ status: 'failed' }] })
      expect(finish).toHaveBeenCalledWith([])
      await client.close()
    })

    it('uses the first window when no window is focused and an empty token when none is available', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValue(storedBastion)
      electronState.all = [{ executeJavaScript: async () => null }]
      const first = await openClient(async () => ({ data: { message: 'success' } }))
      await callRefresh(first.client)
      expect(first.db.refreshOrganizationAssetsWithAuth.mock.calls[0][1].connIdentToken).toBe('')
      await first.client.close()

      electronState.all = []
      const second = await openClient(async () => ({ data: { message: 'success' } }))
      await callRefresh(second.client)
      expect(second.db.refreshOrganizationAssetsWithAuth.mock.calls[0][1].connIdentToken).toBe('')
      await second.client.close()
    })

    it('falls back to an empty token when the window script fails', async () => {
      vi.mocked(connectAssetInfo).mockResolvedValueOnce(storedBastion)
      electronState.focused = {
        executeJavaScript: async () => {
          throw new Error('page is loading')
        }
      }
      const { client, db } = await openClient(async () => ({ data: { message: 'success' } }))
      await callRefresh(client)
      expect(db.refreshOrganizationAssetsWithAuth.mock.calls[0][1].connIdentToken).toBe('')
      await client.close()
    })
  })

  describe('port selection', () => {
    const targets = async () => ({ listMcpTargets: () => [], getMcpTarget: () => null }) as any
    const blockers: Server[] = []
    let runtimePath: string

    const occupy = (port: number) =>
      new Promise<void>((resolve, reject) => {
        const blocker = createServer()
        blocker.once('error', reject)
        blocker.listen(port, '127.0.0.1', () => {
          blockers.push(blocker)
          resolve()
        })
      })
    // A port whose next few neighbours are free, so tests do not depend on 9727 being free on this machine
    const freeBase = async () => {
      for (;;) {
        const probe = createServer()
        await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', () => resolve()))
        const port = (probe.address() as { port: number }).port
        await new Promise<void>((resolve) => probe.close(() => resolve()))
        if (port < 65000) return port
      }
    }
    const portOf = (s: ExternalMcpServer) => Number(new URL(s.status().endpoint!).port)

    beforeEach(() => {
      runtimePath = join(mkdtempSync(join(tmpdir(), 'chaterm-external-mcp-')), 'external-mcp.json')
    })
    afterEach(async () => {
      for (const blocker of blockers.splice(0)) await new Promise<void>((resolve) => blocker.close(() => resolve()))
    })

    it('defaults to the fixed port 9727', () => {
      expect((new ExternalMcpServer(targets, runtimePath) as any).preferredPort).toBe(9727)
    })

    it('binds the preferred port when it is free and persists it', async () => {
      const base = await freeBase()
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.setEnabled(true)
      expect(portOf(s)).toBe(base)
      expect(JSON.parse(readFileSync(runtimePath, 'utf8'))).toEqual({ enabled: true, port: base })
      await s.dispose()
    })

    it('steps +1 from the preferred port while ports are occupied', async () => {
      const base = await freeBase()
      await occupy(base)
      await occupy(base + 1)
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.setEnabled(true)
      expect(portOf(s)).toBe(base + 2)
      await s.dispose()
    })

    it('reuses the remembered fallback port after a restart while the preferred port stays busy', async () => {
      const base = await freeBase()
      await occupy(base)
      writeFileSync(runtimePath, JSON.stringify({ enabled: true, port: base + 3 }))
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.start()
      expect(portOf(s)).toBe(base + 3)
      await s.dispose()
    })

    it('steps +1 from the remembered port when both it and the preferred port are busy', async () => {
      const base = await freeBase()
      await occupy(base)
      await occupy(base + 3)
      writeFileSync(runtimePath, JSON.stringify({ enabled: true, port: base + 3 }))
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.start()
      expect(portOf(s)).toBe(base + 4)
      await s.dispose()
    })

    it('returns to the preferred port once it is free again', async () => {
      const base = await freeBase()
      writeFileSync(runtimePath, JSON.stringify({ enabled: true, port: base + 3 }))
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.start()
      expect(portOf(s)).toBe(base)
      await s.dispose()
    })

    it('keeps the same port across disable and enable', async () => {
      const base = await freeBase()
      await occupy(base)
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.setEnabled(true)
      expect(portOf(s)).toBe(base + 1)
      await s.setEnabled(false)
      expect(JSON.parse(readFileSync(runtimePath, 'utf8')).port).toBe(base + 1)
      await s.setEnabled(true)
      expect(portOf(s)).toBe(base + 1)
      await s.dispose()
    })

    it('ignores an invalid remembered port', async () => {
      const base = await freeBase()
      writeFileSync(runtimePath, JSON.stringify({ enabled: true, port: 'abc' }))
      const s = new ExternalMcpServer(targets, runtimePath, base)
      await s.start()
      expect(portOf(s)).toBe(base)
      await s.dispose()
    })

    it('fails when every candidate port is occupied', async () => {
      await occupy(65535)
      const s = new ExternalMcpServer(targets, runtimePath, 65535)
      await expect(s.setEnabled(true)).rejects.toThrow('No free port for external MCP server')
    })

    it('rethrows bind errors other than EADDRINUSE', async () => {
      const s = new ExternalMcpServer(targets, runtimePath, 70000)
      await expect(s.setEnabled(true)).rejects.toThrow()
    })
  })
})
