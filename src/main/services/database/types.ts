//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0

import type { DbAssetType } from '../../storage/db/chaterm/db-assets'

export interface ResolvedDbCredential {
  dbType: DbAssetType
  host: string | null
  port: number | null
  username: string | null
  password: string | null
  database: string | null
  schemaName?: string | null
  jdbcUrl?: string | null
  sslMode: string | null
  filePath?: string | null
  connectionMode?: 'readwrite' | 'readonly' | null
  options?: Record<string, unknown> | null
}

export interface ConnectionTestResult {
  ok: boolean
  errorCode?: string
  errorMessage?: string
  serverVersion?: string
  latencyMs?: number
}

export interface RuntimeDbConnection {
  assetId: string
  sessionId: string
  dbType: DbAssetType
  /** Driver-specific connection handle. Never crosses the IPC boundary. */
  handle: unknown
  connectedAt: string
}

/**
 * Kinds of schema-scoped objects a driver may enumerate. PostgreSQL/Oracle
 * support all four; MySQL uses only 'tables'/'views' and ignores schemaName.
 */
export type DbObjectKind = 'tables' | 'views' | 'functions' | 'procedures'

/**
 * A schema entry. isSystem flags catalog/system schemas so the renderer can
 * sort or style them differently. MySQL drivers do not emit schema rows.
 */
export interface DbSchemaInfo {
  name: string
  isSystem: boolean
}

export interface DatabaseDriverAdapter {
  testConnection(input: ResolvedDbCredential): Promise<ConnectionTestResult>
  connect(input: ResolvedDbCredential): Promise<unknown>
  disconnect(handle: unknown): Promise<void>
  listDatabases?(handle: unknown): Promise<string[]>
  /**
   * List schemas within a database. Only engines with a schema layer
   * (Postgres/Oracle) implement this; MySQL adapters leave it undefined and the
   * renderer falls back to the legacy database -> tables tree.
   */
  listSchemas?(handle: unknown, databaseName: string): Promise<DbSchemaInfo[]>
  listTables?(handle: unknown, databaseName: string, schemaName?: string): Promise<string[]>
  /**
   * Enumerate schema-scoped objects by kind. PostgreSQL/Oracle implement all
   * four; MySQL returns [] for kinds other than 'tables'/'views'.
   */
  listObjects?(handle: unknown, databaseName: string, schemaName: string, kind: DbObjectKind): Promise<string[]>
  listColumns?(handle: unknown, databaseName: string, tableName: string, schemaName?: string): Promise<string[]>
  executeQuery?(handle: unknown, sql: string, params?: unknown[]): Promise<QueryResult>
  /**
   * Resolve the handle that statements for `databaseName` must run on. Only
   * engines that cannot switch databases on a live connection (Postgres)
   * implement this; others keep using the session handle.
   */
  handleForDatabase?(handle: unknown, databaseName: string): Promise<unknown>
  /**
   * Detect the primary-key column(s) of a table. Returns the ordered column
   * names (by ordinal_position) or null when no primary key is defined.
   * schemaName is used by schema-aware engines (Postgres/Oracle); MySQL drivers ignore it.
   */
  detectPrimaryKey?(handle: unknown, databaseName: string, tableName: string, schemaName?: string): Promise<string[] | null>
  /** Begin a SQL transaction on the given handle. */
  beginTransaction?(handle: unknown): Promise<void>
  /** Commit the current SQL transaction on the given handle. */
  commitTransaction?(handle: unknown): Promise<void>
  /** Rollback the current SQL transaction on the given handle. */
  rollbackTransaction?(handle: unknown): Promise<void>
  /**
   * Forcibly close the connection without waiting for a graceful shutdown.
   * Used by the timeout path to abort an in-flight query immediately. MySQL
   * implementations call `connection.destroy()`; Postgres calls `client.end()`
   * (the pg library has no lower-level destroy API). When absent, the timeout
   * path falls back to `disconnect`.
   */
  forceClose?(handle: unknown): Promise<void>
  /** Quote an identifier (schema/table/column) for safe SQL interpolation. */
  quoteIdentifier?(name: string): string
  /** Build a positional placeholder token for the given 1-based index. */
  placeholder?(index1Based: number): string
}

export interface QueryResult {
  columns: string[]
  rows: Array<Record<string, unknown>>
  rowCount: number
  durationMs: number
}

/**
 * A single parameterized SQL statement that mutates state. Always executed
 * inside an explicit transaction, never sent directly to the wire.
 */
export interface MutationStatement {
  sql: string
  params: unknown[]
}

/**
 * Aggregate result of a mutation batch. The batch is atomic: either all
 * statements commit (ok=true) or none do (ok=false with errorMessage).
 */
export interface MutationBatchResult {
  ok: boolean
  errorMessage?: string
  affected?: number[]
  durationMs: number
}

export interface DbTreeDatabase {
  name: string
}

export interface DbTreeTable {
  name: string
}
