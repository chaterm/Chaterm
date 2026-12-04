import { beforeEach, describe, expect, it, vi } from 'vitest'

const { onceHandlers } = vi.hoisted(() => ({
  onceHandlers: new Map<string, (event: unknown, data: unknown) => void>()
}))

vi.mock('electron', () => ({
  ipcMain: {
    once: (channel: string, handler: (event: unknown, data: unknown) => void) => {
      onceHandlers.set(channel, handler)
    }
  }
}))

import { IndexDBMigrator } from '../indexdb-migrator'

type StatusRow = { data_source: string; migrated: number; record_count?: number; error_message?: string }
type AliasRow = { id: string; alias: string | null; command: string | null }

// Minimal in-memory stand-in for the better-sqlite3 statements the migrator uses.
function createFakeDb() {
  const status = new Map<string, StatusRow>()
  const kv = new Map<string, string>()
  const aliases = new Map<string, AliasRow>()

  const prepare = (sql: string) => {
    const text = sql.replace(/\s+/g, ' ').trim()
    return {
      run: (...args: any[]) => {
        if (text.startsWith('INSERT INTO t_aliases') && text.endsWith('ON CONFLICT DO NOTHING')) {
          // Mirrors SQLite: NOT NULL violations abort, key conflicts keep the existing row.
          if (args[1] == null || args[2] == null) throw new Error('NOT NULL constraint failed: t_aliases.alias')
          const conflict = aliases.has(args[0]) || [...aliases.values()].some((row) => row.alias === args[1])
          if (!conflict) aliases.set(args[0], { id: args[0], alias: args[1], command: args[2] })
        } else if (text.startsWith('INSERT OR IGNORE INTO key_value_store')) {
          if (!kv.has(args[0])) kv.set(args[0], args[1])
        } else if (text.includes('VALUES (?, 1, ?, ?)')) {
          status.set(args[0], { data_source: args[0], migrated: 1, record_count: args[2] })
        } else if (text.includes('VALUES (?, 0, ?)')) {
          status.set(args[0], { data_source: args[0], migrated: 0, error_message: args[1] })
        } else {
          throw new Error(`Unexpected run: ${text}`)
        }
      },
      get: (...args: any[]) => {
        if (text.startsWith('SELECT * FROM indexdb_migration_status')) return status.get(args[0])
        if (text.includes('alias IS NULL OR command IS NULL')) {
          return { count: [...aliases.values()].filter((row) => row.alias === null || row.command === null).length }
        }
        if (text.includes('FROM t_aliases')) return { count: aliases.size }
        if (text.includes("key = 'userConfig'")) return { count: kv.has('userConfig') ? 1 : 0 }
        if (text.includes("key != 'userConfig'")) return { count: [...kv.keys()].filter((key) => key !== 'userConfig').length }
        throw new Error(`Unexpected get: ${text}`)
      }
    }
  }

  return { status, kv, aliases, db: { prepare, transaction: (fn: () => void) => fn } }
}

type IndexedDbData = Record<string, unknown>

function createMigrator(fake: ReturnType<typeof createFakeDb>, indexedDb: IndexedDbData) {
  const requested: string[] = []
  const sender = {
    send: (_channel: string, dataSource: string) => {
      requested.push(dataSource)
      // The migrator registers its response listener right after sending.
      queueMicrotask(() => onceHandlers.get(`indexdb-migration:data-response:${dataSource}`)?.({}, indexedDb[dataSource]))
    }
  }
  return { migrator: new IndexDBMigrator(fake.db as any, 1001, sender as any), requested }
}

const parseStored = (value: string | undefined) => JSON.parse(value ?? '{}').json

describe('IndexDBMigrator', () => {
  beforeEach(() => {
    onceHandlers.clear()
  })

  it('rejects an invalid user id', () => {
    expect(() => new IndexDBMigrator({} as any, 0, {} as any)).toThrow('Invalid userId for migration')
  })

  it('migrates all sources from IndexedDB on first run', async () => {
    const fake = createFakeDb()
    const { migrator } = createMigrator(fake, {
      aliases: [{ id: 'a1', alias: 'll', command: 'ls -l', createdAt: 1 }],
      userConfig: { fontSize: 14 },
      keyValueStore: [{ key: 'global_state', value: { a: 1 } }]
    })

    await expect(migrator.migrateAllDataWithRetry(1)).resolves.toBe(true)

    expect(fake.aliases.get('a1')?.command).toBe('ls -l')
    expect(parseStored(fake.kv.get('userConfig'))).toEqual({ fontSize: 14 })
    expect(parseStored(fake.kv.get('global_state'))).toEqual({ a: 1 })
    expect([...fake.status.values()].every((row) => row.migrated === 1)).toBe(true)
  })

  it('marks empty sources as migrated without writing data', async () => {
    const fake = createFakeDb()
    const { migrator } = createMigrator(fake, { aliases: null, userConfig: null, keyValueStore: null })

    await expect(migrator.migrateAllDataWithRetry(1)).resolves.toBe(true)

    expect(fake.kv.size).toBe(0)
    expect(fake.aliases.size).toBe(0)
  })

  it('does not import again after the user removes all migrated aliases', async () => {
    const fake = createFakeDb()
    fake.status.set('aliases', { data_source: 'aliases', migrated: 1, record_count: 2 })
    fake.status.set('userConfig', { data_source: 'userConfig', migrated: 1, record_count: 1 })
    fake.status.set('keyValueStore', { data_source: 'keyValueStore', migrated: 1, record_count: 3 })
    const { migrator, requested } = createMigrator(fake, {
      aliases: [{ id: 'a1', alias: 'll', command: 'ls -l' }]
    })

    await expect(migrator.migrateAllDataWithRetry(1)).resolves.toBe(true)

    expect(requested).toEqual([])
    expect(fake.aliases.size).toBe(0)
  })

  it('keeps completed sources and newer SQLite data when another source fails', async () => {
    const fake = createFakeDb()
    fake.status.set('aliases', { data_source: 'aliases', migrated: 1, record_count: 0 })
    fake.status.set('userConfig', { data_source: 'userConfig', migrated: 1, record_count: 1 })
    fake.kv.set('userConfig', JSON.stringify({ json: { fontSize: 20 } }))
    const { migrator, requested } = createMigrator(fake, {
      userConfig: { fontSize: 12 },
      keyValueStore: { error: 'IndexedDB unavailable' }
    })

    await expect(migrator.migrateAllDataWithRetry(2)).resolves.toBe(false)

    expect(requested).toEqual(['keyValueStore', 'keyValueStore'])
    expect(fake.status.get('userConfig')?.migrated).toBe(1)
    expect(fake.status.get('keyValueStore')).toMatchObject({ migrated: 0, error_message: 'IndexedDB unavailable' })
    expect(parseStored(fake.kv.get('userConfig'))).toEqual({ fontSize: 20 })
  })

  it('does not overwrite an existing SQLite config when the migration status was lost', async () => {
    const fake = createFakeDb()
    fake.kv.set('userConfig', JSON.stringify({ json: { fontSize: 20 } }))
    fake.kv.set('global_state', JSON.stringify({ json: { a: 2 } }))
    fake.aliases.set('a1', { id: 'a1', alias: 'll', command: 'ls -la' })
    const { migrator } = createMigrator(fake, {
      aliases: [{ id: 'a1', alias: 'll', command: 'ls -l' }],
      userConfig: { fontSize: 12 },
      keyValueStore: [{ key: 'global_state', value: { a: 1 } }]
    })

    await expect(migrator.migrateAllDataWithRetry(1)).resolves.toBe(true)

    expect(parseStored(fake.kv.get('userConfig'))).toEqual({ fontSize: 20 })
    expect(parseStored(fake.kv.get('global_state'))).toEqual({ a: 2 })
    expect(fake.aliases.get('a1')?.command).toBe('ls -la')
  })

  it('fails the migration when an alias has null fields next to a valid one', async () => {
    const fake = createFakeDb()
    const { migrator } = createMigrator(fake, {
      aliases: [
        { id: 'a1', alias: 'll', command: 'ls' },
        { id: 'a2', alias: null, command: null }
      ]
    })

    await expect(migrator.migrateAllDataWithRetry(1)).resolves.toBe(false)

    expect(fake.status.get('aliases')).toMatchObject({ migrated: 0, error_message: expect.stringContaining('NOT NULL') })
  })
})
