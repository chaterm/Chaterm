import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResolvedDbCredential } from '../types'

vi.mock('@logging/index', () => ({
  createLogger: vi.fn(() => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }))
}))

/**
 * Fake pg Client that records which database every statement ran against, so
 * tests can assert on connection routing without a server.
 */
class FakeClient {
  static instances: FakeClient[] = []
  static failConnectFor = new Set<string>()
  static failEndFor = new Set<string>()

  readonly database: string | undefined
  readonly sqls: string[] = []
  ended = false
  private errorListener: ((error: Error) => void) | null = null

  constructor(config: Record<string, unknown>) {
    this.database = config.database as string | undefined
    FakeClient.instances.push(this)
  }

  async connect(): Promise<void> {
    if (this.database && FakeClient.failConnectFor.has(this.database)) throw new Error('database does not exist')
  }

  async query(sql: string): Promise<{ rows: unknown[] }> {
    this.sqls.push(sql)
    if (sql.includes('to_regtype')) return { rows: [{ has_type: true, has_fn: true }] }
    if (sql.includes('pg_get_tabledef')) return { rows: [{ ddl: `ddl from ${this.database}` }] }
    return { rows: [{ table_name: `table_in_${this.database}` }] }
  }

  async end(): Promise<void> {
    this.ended = true
    if (this.database && FakeClient.failEndFor.has(this.database)) throw new Error('end failed')
  }

  on(_event: 'error', listener: (error: Error) => void): this {
    this.errorListener = listener
    return this
  }

  emitError(): void {
    this.errorListener?.(new Error('terminated'))
  }
}

vi.mock('pg', () => ({ Client: FakeClient }))

const { PostgresDriverAdapter, fetchPostgresTableDdl } = await import('../drivers/postgres-driver')

const credential = { dbType: 'postgresql', host: 'h', port: 5432, username: 'u', password: 'p', database: 'appdb' } as ResolvedDbCredential

function clientsFor(database: string): FakeClient[] {
  return FakeClient.instances.filter((c) => c.database === database)
}

describe('PostgresDriverAdapter - per-database connections', () => {
  let adapter: InstanceType<typeof PostgresDriverAdapter>

  beforeEach(() => {
    FakeClient.instances = []
    FakeClient.failConnectFor.clear()
    FakeClient.failEndFor.clear()
    adapter = new PostgresDriverAdapter()
  })

  it('returns the base handle for the connected database or an empty name', async () => {
    const base = await adapter.connect(credential)
    expect(await adapter.handleForDatabase(base, 'appdb')).toBe(base)
    expect(await adapter.handleForDatabase(base, '')).toBe(base)
    expect(FakeClient.instances).toHaveLength(1)
  })

  it('opens one client per other database and reuses it across calls', async () => {
    const base = await adapter.connect(credential)
    const [first, second] = await Promise.all([adapter.handleForDatabase(base, 'other'), adapter.handleForDatabase(base, 'other')])
    expect(first).toBe(second)
    expect(first).not.toBe(base)
    expect(clientsFor('other')).toHaveLength(1)

    await adapter.executeQuery(first, 'SET search_path TO "s", public')
    await adapter.executeQuery(await adapter.handleForDatabase(base, 'other'), 'SELECT 1')
    expect(clientsFor('other')[0].sqls).toEqual(['SET search_path TO "s", public', 'SELECT 1'])
    expect(clientsFor('appdb')[0].sqls).toEqual([])
  })

  it('routes metadata listing and DDL to the client of the requested database', async () => {
    const base = await adapter.connect(credential)
    expect(await adapter.listTables(base, 'other', 'public')).toEqual(['table_in_other'])
    expect(await fetchPostgresTableDdl(base, 'other', 'public', 'orders')).toBe('ddl from other')
    expect(await fetchPostgresTableDdl(base, 'appdb', 'public', 'orders')).toBe('ddl from appdb')
    expect(clientsFor('other')).toHaveLength(1)
  })

  it('does not cache a client whose connect failed', async () => {
    const base = await adapter.connect(credential)
    FakeClient.failConnectFor.add('missing')
    await expect(adapter.handleForDatabase(base, 'missing')).rejects.toThrow('database does not exist')
    expect(clientsFor('missing')[0].ended).toBe(true)

    FakeClient.failConnectFor.clear()
    const retried = await adapter.handleForDatabase(base, 'missing')
    expect(retried).toBe(clientsFor('missing')[1])
  })

  it('reconnects after the server drops an idle per-database client', async () => {
    const base = await adapter.connect(credential)
    const first = await adapter.handleForDatabase(base, 'other')
    clientsFor('other')[0].emitError()
    const second = await adapter.handleForDatabase(base, 'other')
    expect(second).not.toBe(first)
    expect(clientsFor('other')).toHaveLength(2)
  })

  it('disconnect closes per-database clients and tolerates their close errors', async () => {
    const base = await adapter.connect(credential)
    await adapter.handleForDatabase(base, 'other')
    await adapter.handleForDatabase(base, 'broken')
    FakeClient.failEndFor.add('broken')

    await adapter.disconnect(base)
    expect(FakeClient.instances.map((c) => c.ended)).toEqual([true, true, true])

    // A later lookup opens a fresh client instead of handing out a closed one.
    const reopened = await adapter.handleForDatabase(base, 'other')
    expect(reopened).toBe(clientsFor('other')[1])
  })
})
