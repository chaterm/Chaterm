import { describe, it, expect, beforeEach, vi } from 'vitest'
import type Database from 'better-sqlite3'

vi.mock('@logging/index', () => ({
  createLogger: vi.fn(() => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn()
  }))
}))

const { upgradeAssetColorTagSupport } = await import('../add-asset-color-tag-support')

describe('upgradeAssetColorTagSupport', () => {
  let tableColumns: Array<{ name?: string }>
  let execCalls: string[]
  let db: Database.Database

  beforeEach(() => {
    tableColumns = []
    execCalls = []
    db = {
      prepare: (sql: string) => {
        if (!sql.includes('PRAGMA table_info(t_assets)')) throw new Error(`Unexpected SQL: ${sql}`)
        return { all: () => tableColumns }
      },
      exec: (sql: string) => {
        execCalls.push(sql)
      }
    } as unknown as Database.Database
  })

  it('adds the color_tag column when it does not exist', async () => {
    tableColumns = [{ name: 'uuid' }, { name: 'label' }]

    await upgradeAssetColorTagSupport(db)

    expect(execCalls).toEqual(['ALTER TABLE t_assets ADD COLUMN color_tag TEXT'])
  })

  it('does nothing when the column already exists, so it can be replayed', async () => {
    tableColumns = [{ name: 'uuid' }, { name: 'color_tag' }]

    await upgradeAssetColorTagSupport(db)
    await upgradeAssetColorTagSupport(db)

    expect(execCalls).toEqual([])
  })

  it('rethrows a database error', async () => {
    const failingDb = {
      prepare: () => {
        throw new Error('table missing')
      }
    } as unknown as Database.Database

    await expect(upgradeAssetColorTagSupport(failingDb)).rejects.toThrow('table missing')
  })
})
