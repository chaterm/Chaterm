import { describe, it, expect, vi } from 'vitest'
import type Database from 'better-sqlite3'

vi.mock('better-sqlite3', () => ({
  default: class {}
}))

vi.mock('../../../data_sync/core/SyncController', () => ({
  SyncController: {
    triggerIncrementalSync: vi.fn()
  }
}))

vi.mock('../../../../ssh/capabilityRegistry', () => ({
  capabilityRegistry: {
    listBastionDefinitions: vi.fn(() => [])
  }
}))

vi.mock('../../../../agent/core/storage/state', () => ({
  getUserConfig: vi.fn().mockResolvedValue({ language: 'en-US' })
}))

// Position of a column's value among the bound parameters of an INSERT or UPDATE,
// read from the order the columns appear in the statement.
const columnIndex = (sql: string, column: string): number => {
  const columns = Array.from(sql.matchAll(/^\s*(?:SET\s+)?([a-z_]+)(?:\s*=\s*\?)?,?\s*$/gm)).map((m) => m[1])
  return columns.indexOf(column)
}

const baseForm = {
  ip: '10.0.0.1',
  label: 'prod-db',
  username: 'root',
  port: 22,
  auth_type: 'password',
  password: 'secret',
  group_name: 'Hosts',
  asset_type: 'person'
}

describe('asset color tag persistence', () => {
  const createDb = () => {
    const writes: Array<{ sql: string; args: unknown[] }> = []
    const db = {
      prepare: (sql: string) => ({
        get: () => undefined,
        run: (...args: unknown[]) => {
          writes.push({ sql, args })
          return { changes: 1 }
        }
      })
    } as unknown as Database.Database
    return { db, writes }
  }

  const storedColorTag = (write: { sql: string; args: unknown[] }) => write.args[columnIndex(write.sql, 'color_tag')]

  it('stores the color tag when creating an asset', async () => {
    const { createAssetLogic } = await import('../assets.mutations')
    const { db, writes } = createDb()

    createAssetLogic(db, { ...baseForm, colorTag: 'red' })

    expect(writes).toHaveLength(1)
    expect(writes[0].sql).toContain('INSERT INTO t_assets')
    expect(storedColorTag(writes[0])).toBe('red')
  })

  it('stores null when the form has no color tag or an unknown one', async () => {
    const { createAssetLogic } = await import('../assets.mutations')
    const { db, writes } = createDb()

    createAssetLogic(db, baseForm)
    createAssetLogic(db, { ...baseForm, colorTag: 'javascript:alert(1)' })

    expect(storedColorTag(writes[0])).toBeNull()
    expect(storedColorTag(writes[1])).toBeNull()
  })

  it('updates the color tag of an existing asset and clears it with an empty value', async () => {
    const { updateAssetLogic } = await import('../assets.mutations')
    const { db, writes } = createDb()

    updateAssetLogic(db, { ...baseForm, uuid: 'asset-1', colorTag: 'green' })
    updateAssetLogic(db, { ...baseForm, uuid: 'asset-1', colorTag: '' })

    expect(writes[0].sql).toContain('UPDATE t_assets')
    expect(storedColorTag(writes[0])).toBe('green')
    expect(storedColorTag(writes[1])).toBeNull()
    // The uuid stays the last bound parameter, so the WHERE clause still targets the asset.
    expect(writes[0].args[writes[0].args.length - 1]).toBe('asset-1')
  })
})

describe('asset color tag in asset routes', () => {
  const assetRow = {
    label: 'prod-db',
    asset_ip: '10.0.0.1',
    uuid: 'asset-1',
    group_name: 'Hosts',
    auth_type: 'password',
    port: 22,
    username: 'root',
    asset_type: 'person',
    favorite: 1,
    color_tag: 'red'
  }

  const createDb = (row: Record<string, unknown>) =>
    ({
      prepare: (sql: string) => {
        if (sql.includes('PRAGMA table_info')) return { all: () => [{ name: 'comment' }] }
        if (sql.includes('sqlite_master')) return { get: () => ({ name: 'exists' }) }
        if (sql.includes('t_connection_history')) {
          return {
            all: () => [
              {
                asset_uuid: row.uuid,
                asset_ip: row.asset_ip,
                asset_label: row.label,
                asset_type: 'person',
                organization_id: 'personal',
                color_tag: row.color_tag
              }
            ]
          }
        }
        if (sql.includes('SELECT DISTINCT group_name')) return { all: () => [{ group_name: 'Hosts' }] }
        if (sql.includes('FROM t_assets')) return { all: () => [row] }
        return { all: () => [], get: () => undefined }
      }
    }) as unknown as Database.Database

  it('returns the color tag on asset config nodes', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')

    const result = await getLocalAssetRouteLogic(createDb(assetRow), 'assetConfig')

    expect(result.data.routers[0].children[0].colorTag).toBe('red')
  })

  it('returns the latest connection time on asset config nodes, also for a bastion reached through its managed hosts', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const rows = [
      { ...assetRow, uuid: 'asset-1' },
      { ...assetRow, uuid: 'bastion-1', asset_type: 'organization' },
      { ...assetRow, uuid: 'never-connected' }
    ]
    const history = [
      { asset_uuid: 'asset-1', organization_id: 'personal', last_connected: '2026-04-20 10:00:00' },
      { asset_uuid: 'managed-1', organization_id: 'bastion-1', last_connected: '2026-04-19 08:00:00' },
      { asset_uuid: 'managed-2', organization_id: 'bastion-1', last_connected: '2026-04-21 08:00:00' },
      { asset_uuid: 'managed-3', organization_id: null, last_connected: null }
    ]
    const db = {
      prepare: (sql: string) => {
        if (sql.includes('PRAGMA table_info')) return { all: () => [{ name: 'comment' }] }
        if (sql.includes('sqlite_master')) return { get: () => ({ name: 'exists' }) }
        if (sql.includes('t_connection_history')) return { all: () => history }
        if (sql.includes('SELECT DISTINCT group_name')) return { all: () => [{ group_name: 'Hosts' }] }
        return { all: () => rows }
      }
    } as unknown as Database.Database

    const result = await getLocalAssetRouteLogic(db, 'assetConfig')

    expect(result.data.routers[0].children.map((node: { lastConnected: string }) => node.lastConnected)).toEqual([
      '2026-04-20 10:00:00',
      '2026-04-21 08:00:00',
      ''
    ])
  })

  it('returns the color tag on recent, favorite and group nodes of the personal workspace tree', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')

    const result = await getLocalAssetRouteLogic(createDb(assetRow), 'tree', ['person'])

    const byKey = (key: string) => result.data.routers.find((router: { key: string }) => router.key === key)
    expect(byKey('recent_connections').children[0].colorTag).toBe('red')
    expect(byKey('favorite').children[0].colorTag).toBe('red')
    expect(byKey('Hosts').children[0].colorTag).toBe('red')
  })

  it('returns an empty color tag for assets without one', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')

    const result = await getLocalAssetRouteLogic(createDb({ ...assetRow, color_tag: null }), 'tree', ['person'])

    for (const router of result.data.routers) {
      expect(router.children[0].colorTag).toBe('')
    }
  })
})
