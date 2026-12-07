import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getUserHostsLogic } from '../assets.organization'

describe('getUserHostsLogic asset groups', () => {
  let db: Database.Database

  beforeEach(() => {
    db = new Database(':memory:')
    db.exec(`CREATE TABLE t_assets (uuid TEXT, asset_ip TEXT, asset_type TEXT, label TEXT, group_name TEXT, favorite INTEGER);
      CREATE TABLE t_organization_assets (uuid TEXT, organization_uuid TEXT, host TEXT, hostname TEXT, jump_server_type TEXT, bastion_comment TEXT, comment TEXT, favorite INTEGER);`)
    const insert = db.prepare('INSERT INTO t_assets VALUES (?, ?, ?, ?, ?, ?)')
    insert.run('a1', '10.0.0.1', 'person', 'api', 'prod', 1)
    insert.run('a2', '10.0.0.2', 'person', 'db', ' prod ', 0)
    insert.run('a3', '10.0.0.3', 'person', 'cache', null, 0)
  })

  afterEach(() => {
    db.close()
  })

  it('returns the asset group of each personal host', () => {
    const result = getUserHostsLogic(db, '', 50)
    const groups = Object.fromEntries(result.data.personal.map((item: { uuid: string; groupName: string }) => [item.uuid, item.groupName]))

    expect(groups).toEqual({ a1: 'prod', a2: 'prod', a3: '' })
  })

  it('matches hosts by group name when searching', () => {
    const result = getUserHostsLogic(db, 'prod', 50)

    expect(result.data.personal.map((item: { uuid: string }) => item.uuid).sort()).toEqual(['a1', 'a2'])
    expect(getUserHostsLogic(db, 'cache', 50).data.personal.map((item: { uuid: string }) => item.uuid)).toEqual(['a3'])
  })

  it('returns no folders while the folder tables do not exist', () => {
    expect(getUserHostsLogic(db, '', 50).data.folders).toEqual([])
  })

  describe('custom folders of bastion assets', () => {
    beforeEach(() => {
      db.exec(`CREATE TABLE t_custom_folders (uuid TEXT, name TEXT, created_at TEXT);
        CREATE TABLE t_asset_folder_mapping (folder_uuid TEXT, organization_uuid TEXT, asset_host TEXT);`)
      const insertAsset = db.prepare('INSERT INTO t_assets VALUES (?, ?, ?, ?, ?, ?)')
      insertAsset.run('b1', '192.168.1.1', 'organization', 'bastion', null, 0)
      insertAsset.run('b2', '192.168.1.2', 'organization-qizhi', 'qizhi', null, 0)
      insertAsset.run('b3', '192.168.1.3', 'organization-qizhi', null, null, 0)
      const insertChild = db.prepare('INSERT INTO t_organization_assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      insertChild.run('c1', 'b1', '10.2.1.24', 'nginx-01', 'jumpserver', 'not a category', null, 1)
      insertChild.run('c2', 'b1', '10.2.1.25', 'nginx-02', null, null, 'edge', 0)
      insertChild.run('c3', 'b2', '10.3.0.1', 'db-01', null, null, null, 0)
      insertChild.run('c4', 'b2', '10.3.0.2', 'web-01', null, 'web || core||', null, 1)
      insertChild.run('c5', 'b2', '10.3.0.3', 'web-02', null, 'web', null, 0)
      insertChild.run('c6', 'b3', '10.3.1.1', 'app-01', null, 'web', null, 0)
      const insertFolder = db.prepare('INSERT INTO t_custom_folders VALUES (?, ?, ?)')
      insertFolder.run('f1', 'proxy-sh', '2026-01-01')
      insertFolder.run('f2', 'proxy-us', '2026-01-02')
      insertFolder.run('f3', 'empty', '2026-01-03')
      const insertMapping = db.prepare('INSERT INTO t_asset_folder_mapping VALUES (?, ?, ?)')
      insertMapping.run('f1', 'b1', '10.2.1.24')
      insertMapping.run('f1', 'b1', '10.2.1.25')
      insertMapping.run('f2', 'b2', '10.3.0.1')
      insertMapping.run('f2', 'b1', '10.2.1.24')
    })

    it('returns each folder that has hosts as a group, newest first', () => {
      const folders = getUserHostsLogic(db, '', 50).data.folders.filter((folder: { key: string }) => folder.key.startsWith('folder_'))

      expect(folders.map((folder: { key: string; label: string }) => [folder.key, folder.label])).toEqual([
        ['folder_f2', 'proxy-us'],
        ['folder_f1', 'proxy-sh']
      ])
      expect(folders[1]).toMatchObject({ type: 'group', selectable: false, uuid: 'folder_f1', connection: '' })
      expect(folders[1].children).toEqual([
        {
          key: 'folder_f1_c1',
          label: '10.2.1.24',
          title: 'not a category nginx-01',
          type: 'bastion_child',
          selectable: true,
          uuid: 'c1',
          connection: 'jumpserver',
          organizationUuid: 'b1'
        },
        expect.objectContaining({ key: 'folder_f1_c2', title: 'nginx-02 edge', uuid: 'c2', connection: 'jumpserver' })
      ])
      // The connection type falls back to the type of the bastion the asset sits behind
      expect(folders[0].children.map((child: { uuid: string; connection: string }) => [child.uuid, child.connection])).toEqual([
        ['c3', 'qizhi'],
        ['c1', 'jumpserver']
      ])
    })

    it('returns the asset categories of Qizhi bastions as groups, one per bastion and category', () => {
      const categories = getUserHostsLogic(db, '', 50).data.folders.filter((folder: { key: string }) => folder.key.startsWith('qizhi_'))

      expect(
        categories.map((group: { key: string; label: string; title: string; children: Array<{ uuid: string }> }) => [
          group.key,
          group.label,
          group.title,
          group.children.map((child) => child.uuid)
        ])
      ).toEqual([
        ['qizhi_b2_web', 'qizhi', 'web', ['c4', 'c5']],
        ['qizhi_b2_core', 'qizhi', 'core', ['c4']],
        // A bastion without a name is shown by its address
        ['qizhi_b3_web', '192.168.1.3', 'web', ['c6']]
      ])
      expect(categories[0]).toMatchObject({ type: 'group', selectable: false, uuid: 'qizhi_b2_web', connection: '' })
      expect(categories[0].children[0]).toMatchObject({ key: 'qizhi_b2_web_c4', label: '10.3.0.2', connection: 'qizhi', organizationUuid: 'b2' })
    })

    it('collects the favorites of personal hosts and bastion assets', () => {
      const { favorites } = getUserHostsLogic(db, '', 50).data

      expect(favorites.map((item: { key: string; uuid: string; type: string }) => [item.key, item.uuid, item.type])).toEqual([
        ['favorite_personal_a1', 'a1', 'personal'],
        ['favorite_c1', 'c1', 'bastion_child'],
        ['favorite_c4', 'c4', 'bastion_child']
      ])
      expect(favorites[0]).toMatchObject({ label: '10.0.0.1', title: 'api', connection: 'person', assetType: 'person', groupName: 'prod' })
      expect(favorites[1]).toMatchObject({ connection: 'jumpserver', organizationUuid: 'b1' })
      // Searching narrows the favorites like every other host
      expect(getUserHostsLogic(db, 'web-01', 50).data.favorites.map((item: { uuid: string }) => item.uuid)).toEqual(['c4'])
    })

    it('matches a folder by its name or by its hosts when searching', () => {
      const byName = getUserHostsLogic(db, 'proxy-sh', 50).data.folders
      expect(getUserHostsLogic(db, 'proxy-sh', 50).data.favorites).toEqual([])
      expect(byName.map((folder: { key: string; children: unknown[] }) => [folder.key, folder.children.length])).toEqual([['folder_f1', 2]])

      const byHost = getUserHostsLogic(db, 'db-01', 50).data.folders
      expect(byHost.map((folder: { key: string; children: unknown[] }) => [folder.key, folder.children.length])).toEqual([['folder_f2', 1]])
    })
  })
})
