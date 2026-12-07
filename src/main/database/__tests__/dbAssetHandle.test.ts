import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown, payload: unknown) => Promise<Record<string, unknown>>

const handlers = new Map<string, Handler>()

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: Handler) => {
      handlers.set(channel, handler)
    })
  }
}))

vi.mock('@logging/index', () => ({
  createLogger: vi.fn(() => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }))
}))

const asset = { id: 'asset-1', db_type: 'postgresql', schema_name: null }

vi.mock('../../storage/db/chaterm.service', () => ({
  ChatermDatabaseService: { getInstance: vi.fn(async () => ({ getDbAsset: vi.fn(() => asset) })) }
}))

const mgr = {
  isConnected: vi.fn(() => true),
  getSession: vi.fn(() => ({ handle: { base: true } })),
  listColumns: vi.fn(async () => ['id', 'name']),
  executeQuery: vi.fn(async (..._args: unknown[]) => ({ columns: ['id'], rows: [{ v: 3 }], rowCount: 1, durationMs: 1 })),
  executeMutations: vi.fn(async () => ({ ok: true, affected: [1], durationMs: 1 }))
}

vi.mock('../../services/database', () => ({
  getConnectionManager: vi.fn(async () => mgr)
}))

vi.mock('../../services/database/credential-store', () => ({
  getCredentialStore: vi.fn()
}))

const fetchPostgresTableDdl = vi.fn(async () => 'CREATE TABLE orders ()')

vi.mock('../../services/database/drivers/postgres-driver', () => ({ fetchPostgresTableDdl }))
vi.mock('../../services/database/drivers/mysql-driver', () => ({ fetchMysqlTableDdl: vi.fn() }))
vi.mock('../../services/database/drivers/sqlite-driver', () => ({ fetchSqliteTableDdl: vi.fn() }))
vi.mock('../../services/database/drivers/oracle-driver', () => ({ fetchOracleTableDdl: vi.fn() }))

const { registerDbAssetHandlers } = await import('../dbAssetHandle')
registerDbAssetHandlers()

function invoke(channel: string, payload: unknown): Promise<Record<string, unknown>> {
  const handler = handlers.get(channel)
  if (!handler) throw new Error(`handler not registered: ${channel}`)
  return handler({}, payload)
}

describe('dbAssetHandle - PostgreSQL statements target the requested database', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('execute-query runs search_path and the SQL against the tab database', async () => {
    const res = await invoke('db-asset-execute-query', { id: 'asset-1', sql: 'SELECT 1', databaseName: 'other', schemaName: 'sales' })

    expect(res.ok).toBe(true)
    expect(mgr.executeQuery.mock.calls).toEqual([
      ['asset-1', 'SET search_path TO "sales", public', [], 'other'],
      ['asset-1', 'SELECT 1', [], 'other']
    ])
  })

  it('query-table runs the page and count queries against the table database', async () => {
    const res = await invoke('db-asset-query-table', {
      id: 'asset-1',
      database: 'other',
      schema: 'public',
      table: 'orders',
      page: 1,
      pageSize: 50,
      withTotal: true
    })

    expect(res.ok).toBe(true)
    expect(res.total).toBe(3)
    expect(mgr.executeQuery).toHaveBeenCalledTimes(2)
    for (const call of mgr.executeQuery.mock.calls) {
      expect(call[3]).toBe('other')
    }
  })

  it('count-table runs the count query against the table database', async () => {
    const res = await invoke('db-asset-count-table', { id: 'asset-1', database: 'other', schema: 'public', table: 'orders' })

    expect(res).toMatchObject({ ok: true, total: 3 })
    expect(mgr.executeQuery).toHaveBeenCalledTimes(1)
    expect(mgr.executeQuery.mock.calls[0][3]).toBe('other')
  })

  it('column-distinct runs the distinct query against the table database', async () => {
    const res = await invoke('db-asset-column-distinct', { id: 'asset-1', database: 'other', schema: 'public', table: 'orders', column: 'name' })

    expect(res).toEqual({ ok: true, values: [3] })
    expect(mgr.executeQuery).toHaveBeenCalledWith('asset-1', expect.stringContaining('FROM "public"."orders"'), [], 'other')
  })

  it('execute-mutations runs the transaction against the table database', async () => {
    const statements = [{ sql: 'UPDATE "public"."orders" SET name = $1 WHERE id = $2', params: ['a', 1] }]
    const res = await invoke('db-asset:execute-mutations', { id: 'asset-1', database: 'other', schema: 'public', statements })

    expect(res.ok).toBe(true)
    expect(mgr.executeMutations).toHaveBeenCalledWith('asset-1', statements, 'other')
  })

  it('table-ddl asks the driver for the DDL of the requested database', async () => {
    const res = await invoke('db-asset-table-ddl', { id: 'asset-1', database: 'other', schema: 'public', table: 'orders' })

    expect(res).toEqual({ ok: true, ddl: 'CREATE TABLE orders ()' })
    expect(fetchPostgresTableDdl).toHaveBeenCalledWith({ base: true }, 'other', 'public', 'orders')
  })
})
