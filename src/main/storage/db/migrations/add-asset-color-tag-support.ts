import Database from 'better-sqlite3'
const logger = createLogger('db')

/**
 * Add color_tag column to t_assets table.
 * Stores the id of the color tag the user assigned to the asset (see src/shared/assetColorTag.ts).
 */
export async function upgradeAssetColorTagSupport(db: Database.Database): Promise<void> {
  try {
    const tableInfo = db.prepare('PRAGMA table_info(t_assets)').all() as Array<{
      name?: unknown
    }>

    const colorTagExists = tableInfo.some((col) => col.name === 'color_tag')

    if (!colorTagExists) {
      logger.info('Adding color_tag column to t_assets table...')
      db.exec('ALTER TABLE t_assets ADD COLUMN color_tag TEXT')
      logger.info('color_tag column added successfully')
    } else {
      logger.info('color_tag column already exists, skipping migration')
    }
  } catch (error) {
    logger.error('Failed to upgrade asset color tag support', { error: error })
    throw error
  }
}
