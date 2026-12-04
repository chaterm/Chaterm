import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { Client } from 'pg'
import { PostgresDriverAdapter } from '../drivers/postgres-driver'
import type { ResolvedDbCredential } from '../types'

// Opt in against a local Docker container; never uses an application database for fixtures.
describe.skipIf(!process.env.PG_TEST_CONTAINER)('PostgreSQL database isolation', () => {
  it('loads each database independently with and without a configured database', async () => {
    const details = JSON.parse(execFileSync('docker', ['inspect', process.env.PG_TEST_CONTAINER!], { encoding: 'utf8' }))
    const env = Object.fromEntries(
      details[0].Config.Env.map((entry: string) => {
        const index = entry.indexOf('=')
        return [entry.slice(0, index), entry.slice(index + 1)]
      })
    )
    const config = {
      host: '127.0.0.1',
      port: Number(process.env.PG_TEST_PORT || 5432),
      user: env.POSTGRES_USER || 'postgres',
      password: env.POSTGRES_PASSWORD,
      database: 'postgres'
    }
    const admin = new Client(config)
    const databases = [`chaterm_test_a_${process.pid}`, `chaterm_test_b_${process.pid}`]
    const adapter = new PostgresDriverAdapter()
    await admin.connect()
    try {
      for (const [index, database] of databases.entries()) {
        await admin.query(`CREATE DATABASE "${database}"`)
        const client = new Client({ ...config, database })
        await client.connect()
        try {
          await client.query(`CREATE TABLE public.fixture_${index} (column_${index} integer PRIMARY KEY)`)
          await client.query(`CREATE SCHEMA schema_${index}`)
        } finally {
          await client.end()
        }
      }
      for (const database of [null, databases[0]]) {
        const handle = await adapter.connect({
          host: config.host,
          port: config.port,
          username: config.user,
          password: config.password,
          database
        } as ResolvedDbCredential)
        try {
          for (const [index, target] of databases.entries()) {
            expect(await adapter.listTables(handle, target, 'public')).toEqual([`fixture_${index}`])
            expect(await adapter.listObjects(handle, target, 'public', 'tables')).toEqual([`fixture_${index}`])
            expect(await adapter.listColumns(handle, target, `fixture_${index}`, 'public')).toEqual([`column_${index}`])
            expect(await adapter.detectPrimaryKey(handle, target, `fixture_${index}`, 'public')).toEqual([`column_${index}`])
            expect((await adapter.listSchemas(handle, target)).map((schema) => schema.name)).toContain(`schema_${index}`)
          }
          const results = await Promise.all(databases.map((target) => adapter.listTables(handle, target, 'public')))
          expect(results).toEqual([['fixture_0'], ['fixture_1']])
          await expect(adapter.listTables(handle, `chaterm_missing_${process.pid}`, 'public')).rejects.toThrow()
        } finally {
          await adapter.disconnect(handle)
        }
      }
    } finally {
      for (const database of databases) await admin.query(`DROP DATABASE IF EXISTS "${database}"`)
      await admin.end()
    }
  }, 30000)
})
