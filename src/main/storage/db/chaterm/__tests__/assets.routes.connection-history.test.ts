import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('better-sqlite3', () => ({
  default: class {}
}))

vi.mock('../../../../ssh/capabilityRegistry', () => ({
  capabilityRegistry: {
    listBastionDefinitions: vi.fn(() => [])
  }
}))

vi.mock('../../../../agent/core/storage/state', () => ({
  getUserConfig: vi.fn().mockResolvedValue({ language: 'zh-CN' })
}))

describe('recordConnectionLogic', () => {
  it('should insert connection record with all fields', async () => {
    const { recordConnectionLogic } = await import('../assets.routes')

    const runFn = vi.fn(() => ({ changes: 1 }))
    const cleanupRunFn = vi.fn(() => ({ changes: 0 }))

    const prepareMock = vi.fn((sql: string) => {
      if (sql.includes('INSERT INTO t_connection_history')) {
        return { run: runFn }
      }
      if (sql.includes('DELETE FROM t_connection_history')) {
        return { run: cleanupRunFn }
      }
      return { run: vi.fn(), all: vi.fn(() => []) }
    })

    const mockDb = { prepare: prepareMock } as any

    recordConnectionLogic(mockDb, {
      assetUuid: 'uuid-123',
      assetIp: '192.168.1.1',
      assetLabel: 'test-host',
      assetPort: 22,
      assetUsername: 'root',
      assetType: 'person',
      organizationId: 'personal'
    })

    expect(runFn).toHaveBeenCalledWith('uuid-123', '192.168.1.1', 'test-host', 22, 'root', 'person', 'personal')
    // Cleanup should also be called
    expect(cleanupRunFn).toHaveBeenCalled()
  })

  it('should use default values for optional fields', async () => {
    const { recordConnectionLogic } = await import('../assets.routes')

    const runFn = vi.fn(() => ({ changes: 1 }))

    const prepareMock = vi.fn((sql: string) => {
      if (sql.includes('INSERT INTO t_connection_history')) {
        return { run: runFn }
      }
      if (sql.includes('DELETE FROM t_connection_history')) {
        return { run: vi.fn(() => ({ changes: 0 })) }
      }
      return { run: vi.fn(), all: vi.fn(() => []) }
    })

    const mockDb = { prepare: prepareMock } as any

    recordConnectionLogic(mockDb, {
      assetUuid: 'uuid-456',
      assetIp: '10.0.0.1',
      assetType: 'organization'
    })

    // assetLabel -> null, assetPort -> 22, assetUsername -> null, organizationId -> 'personal'
    expect(runFn).toHaveBeenCalledWith('uuid-456', '10.0.0.1', null, 22, null, 'organization', 'personal')
  })

  it('should not throw when database error occurs', async () => {
    const { recordConnectionLogic } = await import('../assets.routes')

    const prepareMock = vi.fn(() => {
      throw new Error('DB error')
    })

    const mockDb = { prepare: prepareMock } as any

    // Should not throw - errors are caught internally
    expect(() =>
      recordConnectionLogic(mockDb, {
        assetUuid: 'uuid-789',
        assetIp: '10.0.0.1',
        assetType: 'person'
      })
    ).not.toThrow()
  })

  it('should run cleanup after insert', async () => {
    const { recordConnectionLogic } = await import('../assets.routes')

    const callOrder: string[] = []
    const prepareMock = vi.fn((sql: string) => {
      if (sql.includes('INSERT INTO t_connection_history')) {
        return {
          run: vi.fn(() => {
            callOrder.push('insert')
            return { changes: 1 }
          })
        }
      }
      if (sql.includes('DELETE FROM t_connection_history')) {
        return {
          run: vi.fn(() => {
            callOrder.push('cleanup')
            return { changes: 0 }
          })
        }
      }
      return { run: vi.fn(), all: vi.fn(() => []) }
    })

    const mockDb = { prepare: prepareMock } as any

    recordConnectionLogic(mockDb, {
      assetUuid: 'uuid-abc',
      assetIp: '10.0.0.1',
      assetType: 'person'
    })

    expect(callOrder).toEqual(['insert', 'cleanup'])
  })
})

describe('removeConnectionHistoryLogic', () => {
  it('removes all history for an asset within its workspace', async () => {
    const { removeConnectionHistoryLogic } = await import('../assets.routes')
    const runFn = vi.fn(() => ({ changes: 2 }))
    const prepareMock = vi.fn(() => ({ run: runFn }))
    const mockDb = { prepare: prepareMock } as any

    const result = removeConnectionHistoryLogic(mockDb, {
      assetUuid: 'uuid-123',
      assetIp: '10.0.0.1',
      organizationId: 'personal'
    })

    expect(prepareMock).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM t_connection_history'))
    expect(runFn).toHaveBeenCalledWith('uuid-123', 'personal')
    expect(result).toEqual({ data: { message: 'success', changes: 2 } })
  })

  it('falls back to the connection details when the asset uuid is unavailable', async () => {
    const { removeConnectionHistoryLogic } = await import('../assets.routes')
    const runFn = vi.fn(() => ({ changes: 1 }))
    const prepareMock = vi.fn(() => ({ run: runFn }))
    const mockDb = { prepare: prepareMock } as any

    removeConnectionHistoryLogic(mockDb, {
      assetIp: '10.0.0.2',
      assetUsername: '',
      assetType: 'shell',
      organizationId: 'personal'
    })

    expect(runFn).toHaveBeenCalledWith('10.0.0.2', '', 'shell', 'personal')
  })

  it('rejects a removal request without an asset identifier', async () => {
    const { removeConnectionHistoryLogic } = await import('../assets.routes')
    const prepareMock = vi.fn()
    const mockDb = { prepare: prepareMock } as any

    expect(removeConnectionHistoryLogic(mockDb, {})).toEqual({ data: { message: 'failed', changes: 0 } })
    expect(prepareMock).not.toHaveBeenCalled()
  })
})

describe('getLocalAssetRouteLogic - recent connections', () => {
  let prepareMock: ReturnType<typeof vi.fn>

  const recentConnectionRow = {
    asset_uuid: 'recent-uuid',
    asset_ip: '10.0.0.5',
    asset_label: 'recent-host',
    asset_port: 22,
    asset_username: 'admin',
    asset_type: 'person',
    organization_id: 'personal',
    last_connected: '2026-04-20 10:00:00'
  }

  beforeEach(() => {
    prepareMock = vi.fn((sql: string) => {
      // Migration checks
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      // Recent connections query
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return { all: () => [recentConnectionRow] }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id != 'personal'")) {
        return { all: () => [] }
      }
      // Favorites
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      // Groups
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })
  })

  it('should include recent connections node before favorites for personal workspace', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: prepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    expect(result.code).toBe(200)

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeDefined()
    expect(recentRouter.asset_type).toBe('recent_connections')
    expect(recentRouter.children).toHaveLength(1)

    const child = recentRouter.children[0]
    expect(child.title).toBe('recent-host')
    expect(child.ip).toBe('10.0.0.5')
    expect(child.uuid).toBe('recent-uuid')
    expect(child.port).toBe(22)
    expect(child.username).toBe('admin')
    expect(child.asset_type).toBe('person')
    expect(child.organizationId).toBe('personal')
    expect(child.isRecentConnection).toBe(true)
    expect(child.lastConnected).toBe('2026-04-20 10:00:00')
  })

  it('should place recent connections before favorites', async () => {
    // Override prepareMock to also return favorites
    prepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return { all: () => [recentConnectionRow] }
      }
      if (sql.includes('favorite = 1')) {
        return {
          all: () => [
            {
              label: 'fav-host',
              asset_ip: '192.168.1.1',
              uuid: 'fav-uuid',
              group_name: 'default',
              auth_type: 'password',
              port: 22,
              username: 'root',
              password: '',
              key_chain_id: 0,
              asset_type: 'person'
            }
          ]
        }
      }
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: prepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    // Recent connections should be first, favorites second
    expect(result.data.routers.length).toBeGreaterThanOrEqual(2)
    expect(result.data.routers[0].key).toBe('recent_connections')
    expect(result.data.routers[1].key).toBe('favorite')
  })

  it('should not include recent connections when history is empty', async () => {
    const emptyPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history')) {
        return { all: () => [] }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: emptyPrepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeUndefined()
  })

  it('should not include recent connections for assetConfig search type', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: prepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'assetConfig', ['person'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeUndefined()
  })

  it('should use zh-CN translation for recent connections title', async () => {
    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: prepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeDefined()
    expect(recentRouter.title).toBe('最近连接')
  })

  it('should use asset_ip as fallback title when asset_label is missing', async () => {
    const noLabelPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return {
          all: () => [
            {
              asset_uuid: 'uuid-no-label',
              asset_ip: '172.16.0.1',
              asset_label: null,
              asset_port: 2222,
              asset_username: null,
              asset_type: 'person',
              organization_id: 'personal',
              last_connected: '2026-04-20 10:00:00'
            }
          ]
        }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: noLabelPrepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeDefined()
    const child = recentRouter.children[0]
    expect(child.title).toBe('172.16.0.1')
    expect(child.port).toBe(2222)
    expect(child.username).toBe('')
  })

  it('should use current personal asset label when recent asset is renamed', async () => {
    const renamedPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return {
          all: () => [
            {
              ...recentConnectionRow,
              asset_label: sql.includes('JOIN t_assets') ? 'renamed-host' : 'old-host'
            }
          ]
        }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id != 'personal'")) {
        return { all: () => [] }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: renamedPrepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeDefined()
    expect(recentRouter.children[0].title).toBe('renamed-host')
  })

  it('should hide personal recent connections whose asset was deleted', async () => {
    const deletedPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return { all: () => (sql.includes('JOIN t_assets') ? [] : [recentConnectionRow]) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id != 'personal'")) {
        return { all: () => [] }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: deletedPrepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeUndefined()
  })

  it('should use current organization asset label when recent asset is renamed', async () => {
    const renamedOrgPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return { all: () => [] }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id != 'personal'")) {
        return {
          all: () => [
            {
              asset_uuid: 'org-child-uuid',
              asset_ip: '10.0.0.9',
              asset_label: sql.includes('JOIN t_organization_assets') ? 'renamed-org-host' : 'old-org-host',
              asset_port: 22,
              asset_username: 'admin',
              asset_type: 'organization',
              organization_id: 'org-uuid',
              last_connected: '2026-04-20 10:00:00'
            }
          ]
        }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: renamedOrgPrepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['organization'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeDefined()
    expect(recentRouter.children[0].title).toBe('renamed-org-host')
    expect(recentRouter.children[0].lastConnected).toBe('2026-04-20 10:00:00')
  })

  it('should carry the organization asset comment on recent connections', async () => {
    const recentSql: string[] = []
    const commentPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id = 'personal'")) {
        return { all: () => [] }
      }
      if (sql.includes('t_connection_history') && sql.includes("organization_id != 'personal'")) {
        recentSql.push(sql)
        return {
          all: () => [
            {
              asset_uuid: 'org-child-uuid',
              asset_ip: '10.0.0.9',
              asset_label: 'org-host',
              comment: 'gpu node',
              bastion_comment: 'prod database',
              asset_port: 22,
              asset_username: 'admin',
              asset_type: 'organization',
              organization_id: 'org-uuid',
              last_connected: '2026-04-20 10:00:00'
            }
          ]
        }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: commentPrepareMock } as any

    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['organization'])

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter.children[0].comment).toBe('gpu node')
    expect(recentRouter.children[0].bastionComment).toBe('prod database')
    expect(recentSql).toHaveLength(1)
    expect(recentSql[0]).toContain('oa.comment')
    expect(recentSql[0]).toContain('oa.bastion_comment')
  })

  it('should carry the bastion remark on every organization asset node', async () => {
    const jumpNode = {
      asset_name: 'server-01',
      asset_ip: '10.0.0.11',
      organization_uuid: 'jms-uuid',
      uuid: 'node-1',
      favorite: 1,
      comment: null,
      bastion_comment: 'prod database'
    }
    const qizhiNodes = [
      { asset_name: 'server-02', asset_ip: '10.0.0.12', organization_uuid: 'qizhi-uuid', uuid: 'node-2', favorite: 0, bastion_comment: 'web' },
      { asset_name: 'server-03', asset_ip: '10.0.0.13', organization_uuid: 'qizhi-uuid', uuid: 'node-3', favorite: 0, bastion_comment: null }
    ]
    const bastionPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master')) {
        return { get: () => ({ name: 'exists' }) }
      }
      if (sql.includes('t_connection_history')) {
        return { all: () => [] }
      }
      if (sql.includes('oa.favorite = 1')) {
        return { all: () => [{ ...jumpNode, asset_type: 'organization' }] }
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      if (sql.includes('FROM t_custom_folders')) {
        return { all: () => [{ uuid: 'folder-1', name: 'Folder' }] }
      }
      if (sql.includes('FROM t_asset_folder_mapping afm')) {
        return {
          all: () => [
            { organization_uuid: 'jms-uuid', asset_host: '10.0.0.11', hostname: 'server-01', asset_uuid: 'node-1', bastion_comment: 'prod database' }
          ]
        }
      }
      if (sql.includes('WHERE organization_uuid IN')) {
        return { all: () => [jumpNode, ...qizhiNodes] }
      }
      if (sql.includes('FROM t_assets')) {
        return {
          all: () => [
            { uuid: 'jms-uuid', label: 'JumpServer', asset_type: 'organization' },
            { uuid: 'qizhi-uuid', label: 'Qizhi', asset_type: 'organization-qizhi' }
          ]
        }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const result = await getLocalAssetRouteLogic({ prepare: bastionPrepareMock } as any, 'tree', ['organization'])
    const routerByKey = (key: string) => result.data.routers.find((r: any) => r.key === key)

    expect(routerByKey('favorites').children[0].bastionComment).toBe('prod database')
    expect(routerByKey('folder_folder-1').children[0].bastionComment).toBe('prod database')
    expect(routerByKey('jms-uuid').children[0].bastionComment).toBe('prod database')

    const [qizhiGroup, qizhiUngrouped] = routerByKey('qizhi-uuid').children
    expect(qizhiGroup.children[0].bastionComment).toBe('web')
    expect(qizhiUngrouped.bastionComment).toBeNull()
  })

  it('should gracefully handle t_connection_history table not existing', async () => {
    const errorPrepareMock = vi.fn((sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return { all: () => [{ name: 'comment' }] }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_custom_folders')) {
        return { get: () => ({ name: 't_custom_folders' }) }
      }
      if (sql.includes('SELECT name FROM sqlite_master') && sql.includes('t_asset_folder_mapping')) {
        return { get: () => ({ name: 't_asset_folder_mapping' }) }
      }
      if (sql.includes('t_connection_history')) {
        throw new Error('no such table: t_connection_history')
      }
      if (sql.includes('favorite = 1')) {
        return { all: () => [] }
      }
      if (sql.includes('SELECT DISTINCT group_name')) {
        return { all: () => [] }
      }
      return { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }
    })

    const { getLocalAssetRouteLogic } = await import('../assets.routes')
    const mockDb = { prepare: errorPrepareMock } as any

    // Should not throw - the error is caught silently
    const result = await getLocalAssetRouteLogic(mockDb, 'tree', ['person'])
    expect(result.code).toBe(200)

    const recentRouter = result.data.routers.find((r: any) => r.key === 'recent_connections')
    expect(recentRouter).toBeUndefined()
  })
})
