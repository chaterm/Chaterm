// execute_write_query: run a write SQL statement after explicit user approval.
//
// Safety:
//   - SQL must classify as `requires_approval`. A statement that merely fails
//     the read-only check is NOT sufficient: that set also contains syntax
//     errors, multi-statement input and procedures we cannot bound.
//   - SQL size is capped at 50KB.
//   - Final execution approval is handled by Task.askApproval('command', sql).

import { classifySql } from '../../../../services/database-ai/sql-readonly-guard'
import type { DbAiActiveSession, DbToolResult } from './shared'
import { optionalStringParam, requireStringParam, unexpectedError } from './shared'

export interface ExecuteWriteQueryInput {
  database?: string
  schema?: string
  sql: string
}

export interface ExecuteWriteQueryResult {
  engine: 'mysql' | 'postgresql' | 'sqlite' | 'oracle'
  executedSql: string
  columns: string[]
  rows: Array<Record<string, unknown>>
  rowCount: number
  truncated: boolean
  durationMs: number
}

const MAX_SQL_BYTES = 50 * 1024

function byteLen(s: string): number {
  return Buffer.byteLength(s, 'utf8')
}

function stripLeadingSqlComments(sql: string): string {
  return String(sql ?? '')
    .replace(/^(?:\s|--[^\n\r]*(?:\r?\n|$)|\/\*[\s\S]*?\*\/)*/g, '')
    .trim()
}

function isOracleTransactionalDml(sql: string): boolean {
  return /^(insert|update|delete|merge)\b/i.test(stripLeadingSqlComments(sql))
}

export async function runExecuteWriteQuery(
  session: DbAiActiveSession,
  input: ExecuteWriteQueryInput
): Promise<DbToolResult<ExecuteWriteQueryResult>> {
  const sqlParam = requireStringParam(input.sql, 'sql')
  if (!sqlParam.ok) return sqlParam
  if (byteLen(sqlParam.value) > MAX_SQL_BYTES) {
    return { ok: false, errorCode: 'E_SQL_TOO_LARGE', errorMessage: 'SQL exceeds the 50KB safety limit.' }
  }

  const dbOk = optionalStringParam(input.database, 'database')
  if (!dbOk.ok) return dbOk
  const schemaOk = optionalStringParam(input.schema, 'schema')
  if (!schemaOk.ok) return schemaOk

  // Positive identification: execute only what classified as a recognized
  // stateful statement. Anything else — read-only, unparseable, or a verb we
  // cannot bound — is refused rather than handed to the driver.
  const disposition = classifySql(sqlParam.value, session.dbType)
  if (disposition.kind === 'readonly') {
    return {
      ok: false,
      errorCode: 'E_INVALID_PARAM',
      errorMessage: 'SQL is read-only. Use execute_readonly_query for SELECT/SHOW/DESCRIBE/EXPLAIN/PRAGMA.'
    }
  }
  if (disposition.kind === 'reject') {
    return {
      ok: false,
      errorCode: 'E_SQL_UNVERIFIABLE',
      errorMessage: 'SQL could not be safely verified and was not executed. Submit a single, complete statement.'
    }
  }

  try {
    const result = await session.executeQuery(sqlParam.value, { maxRows: 200, timeoutMs: 30_000, database: dbOk.value })
    if (session.dbType === 'oracle' && isOracleTransactionalDml(sqlParam.value)) {
      await session.executeQuery('COMMIT', { maxRows: 1, timeoutMs: 30_000 })
    }
    return {
      ok: true,
      data: {
        engine: session.dbType,
        executedSql: sqlParam.value,
        columns: result.columns,
        rows: result.rows,
        rowCount: result.rowCount,
        truncated: result.truncated,
        durationMs: result.durationMs
      }
    }
  } catch (error) {
    return unexpectedError(error)
  }
}

export const __testing = { byteLen, stripLeadingSqlComments, isOracleTransactionalDml, MAX_SQL_BYTES }
