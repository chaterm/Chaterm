import Database from 'better-sqlite3'
import JumpServerClient from '../../../ssh/jumpserver/asset'
import { buildJumpHostAuth } from '../../../ssh/jumpHost'
import type { JumpHostAuth } from '../../../ssh/jumpHost'
import { v4 as uuidv4 } from 'uuid'
import { capabilityRegistry } from '../../../ssh/capabilityRegistry'
import { getOrganizationAssetTypesWithExisting } from './assets.routes'
const logger = createLogger('db')

/**
 * Extract bastion type from asset_type.
 * Examples:
 *   'organization' -> 'jumpserver' (built-in)
 *   'organization-qizhi' -> 'qizhi'
 *   'organization-tencent' -> 'tencent'
 */
function extractBastionType(assetType: string): string {
  if (assetType === 'organization') {
    return 'jumpserver'
  }
  if (assetType.startsWith('organization-')) {
    return assetType.replace('organization-', '')
  }
  return 'jumpserver'
}

/**
 * Check if asset type is a plugin-based bastion (not built-in JumpServer).
 */
function isPluginBastion(assetType: string): boolean {
  return assetType.startsWith('organization-')
}

/**
 * Build a single searchable title string for organization (bastion) child assets.
 * Used for UI search over IP plus bastion remark, hostname, and user comment.
 */
function buildOrganizationAssetSearchTitle(row: {
  bastion_comment?: string | null
  hostname?: string | null
  comment?: string | null
}): string | undefined {
  const parts: string[] = []
  for (const v of [row.bastion_comment, row.hostname, row.comment]) {
    if (v != null && String(v).trim()) {
      parts.push(String(v).trim())
    }
  }
  return parts.length > 0 ? parts.join(' ') : undefined
}

/** Display title when t_assets.label (name) differs from asset_ip (also used for direct/personal hosts) */
function buildBastionParentTitle(label: string | null | undefined, host: string): string | undefined {
  const name = label != null && String(label).trim() ? String(label).trim() : ''
  if (!name) return undefined
  const h = String(host ?? '').trim()
  if (name === h) return undefined
  return name
}

const PASSWORD_CHAIN_TYPE = 'PASSWORD'

function resolveStoredKeyChainId(value: unknown): number | null {
  const id = Number(value)
  return Number.isFinite(id) && id > 0 ? id : null
}

function readPrivateKeyFromChainRow(row: Record<string, unknown> | undefined): string | undefined {
  if (!row) return undefined
  const candidates = [row.privateKey, row.privatekey, row.chain_private_key]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate
    }
  }
  return undefined
}

function applyKeyChainAuthToAsset(result: Record<string, unknown>, db: Database.Database): void {
  const keyChainId = resolveStoredKeyChainId(result.key_chain_id)
  if (!keyChainId) return

  const keyChainStmt = db.prepare(`
      SELECT chain_private_key as privateKey, passphrase, chain_type
      FROM t_asset_chains
      WHERE key_chain_id = ?
    `)
  const keyChainResult = keyChainStmt.get(keyChainId) as Record<string, unknown> | undefined
  const privateKey = readPrivateKeyFromChainRow(keyChainResult)
  if (privateKey) {
    result.privateKey = privateKey
    if (typeof keyChainResult?.passphrase === 'string') {
      result.passphrase = keyChainResult.passphrase
    }
  }
}

function applyPasswordCredentialToAsset(result: Record<string, unknown>, db: Database.Database): void {
  const keyChainId = resolveStoredKeyChainId(result.key_chain_id)
  if (!keyChainId) return

  const passwordChainStmt = db.prepare(`
      SELECT chain_type, passphrase, chain_public_key as username
      FROM t_asset_chains
      WHERE key_chain_id = ?
    `)
  const passwordChainResult = passwordChainStmt.get(keyChainId) as { chain_type?: string; passphrase?: string; username?: string } | undefined
  if (!passwordChainResult) return

  const chainType = String(passwordChainResult.chain_type || '').toUpperCase()
  const isPasswordChain = chainType === PASSWORD_CHAIN_TYPE
  const passphrase = passwordChainResult.passphrase
  if (isPasswordChain && typeof passphrase === 'string') {
    result.password = passphrase
    result.username = passwordChainResult.username || result.username
  }
}

export function connectAssetInfoLogic(db: Database.Database, uuid: string, fallback?: { organizationUuid?: string; ip?: string }): any {
  try {
    const stmt = db.prepare(`
        SELECT uuid, asset_ip, asset_type, auth_type, port, username, password, key_chain_id, need_proxy, proxy_name, jump_host_uuid
        FROM t_assets
        WHERE uuid = ?
      `)
    let result = stmt.get(uuid)
    let sshType = 'ssh'

    if (!result) {
      const orgAssetStmt = db.prepare(`
        SELECT oa.hostname, oa.host, oa.bastion_comment as comment, a.asset_ip, oa.organization_uuid, oa.uuid, oa.jump_server_type,
              a.asset_type, a.auth_type, a.port, a.username, a.password, a.key_chain_id, a.need_proxy, a.proxy_name, a.jump_host_uuid
        FROM t_organization_assets oa
        JOIN t_assets a ON oa.organization_uuid = a.uuid
        WHERE oa.uuid = ?
      `)
      result = orgAssetStmt.get(uuid)
      if (result) {
        // Determine sshType based on jump_server_type or parent asset_type
        // Priority: jump_server_type field > extracted from asset_type
        if (result.jump_server_type) {
          sshType = result.jump_server_type
        } else {
          // Extract bastion type from asset_type (e.g., 'organization-qizhi' -> 'qizhi')
          sshType = extractBastionType(result.asset_type || 'organization')
        }
      }
    } else {
      ;(result as any).host = (result as any).asset_ip
    }

    // Fallback: uuid stale after asset refresh — look up by organizationUuid + host
    if (!result && fallback?.organizationUuid && fallback?.ip) {
      const fallbackStmt = db.prepare(`
        SELECT oa.hostname, oa.host, oa.bastion_comment as comment, a.asset_ip, oa.organization_uuid, oa.uuid, oa.jump_server_type,
              a.asset_type, a.auth_type, a.port, a.username, a.password, a.key_chain_id, a.need_proxy, a.proxy_name, a.jump_host_uuid
        FROM t_organization_assets oa
        JOIN t_assets a ON oa.organization_uuid = a.uuid
        WHERE oa.organization_uuid = ? AND oa.host = ?
        LIMIT 1
      `)
      result = fallbackStmt.get(fallback.organizationUuid, fallback.ip)
      if (result) {
        if ((result as any).jump_server_type) {
          sshType = (result as any).jump_server_type
        } else {
          sshType = extractBastionType((result as any).asset_type || 'organization')
        }
      }
    }

    if (!result) {
      return null
    }

    const assetRecord = result as Record<string, unknown>
    if (assetRecord.auth_type === 'keyBased') {
      applyKeyChainAuthToAsset(assetRecord, db)
    } else if (assetRecord.auth_type === 'passwordCredential') {
      applyPasswordCredentialToAsset(assetRecord, db)
    }
    ;(result as any).sshType = sshType
    ;(result as any).needProxy = !!(result as any).need_proxy
    ;(result as any).proxyName = (result as any).proxy_name
    ;(result as any).jumpHostUuid = (result as any).jump_host_uuid || null
    const organizationUuid = (result as any).organization_uuid
    ;(result as any).assetUuid = organizationUuid || (result as any).uuid
    return result
  } catch (error) {
    logger.error('Chaterm database get asset error', { error: error })
    throw error
  }
}

export function getUserHostsLogic(db: Database.Database, search: string, limit: number = 50): any {
  try {
    const safeSearch = search ?? ''
    const searchPattern = safeSearch ? `%${safeSearch}%` : '%'
    const maxItems = Math.max(1, Math.floor(limit) || 50)

    // Get available organization types dynamically, INCLUDING existing DB types
    // This prevents accidental deletion of assets when plugins are not loaded
    const orgTypes = getOrganizationAssetTypesWithExisting(db)
    const orgTypePlaceholders = orgTypes.map(() => '?').join(', ')

    // Auto cleanup orphaned organization assets
    const deleteOrphanedStmt = db.prepare(`
      DELETE FROM t_organization_assets
      WHERE uuid IN (
        SELECT oa.uuid
        FROM t_organization_assets oa
        LEFT JOIN t_assets a ON oa.organization_uuid = a.uuid AND a.asset_type IN (${orgTypePlaceholders})
        WHERE a.uuid IS NULL
      )
    `)
    deleteOrphanedStmt.run(...orgTypes)

    // Step 1: Query personal assets (asset_type='person' or switch types); match IP, display name (label / hostname) or group name
    const personalStmt = db.prepare(`
        SELECT asset_ip as host, uuid, asset_type, label, group_name, favorite
        FROM t_assets
        WHERE asset_type IN ('person', 'person-switch-cisco', 'person-switch-huawei')
          AND (asset_ip LIKE ? OR IFNULL(label, '') LIKE ? OR IFNULL(group_name, '') LIKE ?)
        GROUP BY asset_ip, uuid, asset_type, label, group_name, favorite
      `)
    const personalResults = personalStmt.all(searchPattern, searchPattern, searchPattern) || []

    // Step 2: Query bastion host nodes (organization types - dynamically)
    const jumpserverStmt = db.prepare(`
        SELECT uuid, asset_ip as host, asset_type, label
        FROM t_assets
        WHERE asset_type IN (${orgTypePlaceholders})
      `)
    const jumpserverResults = jumpserverStmt.all(...orgTypes) || []

    // Step 3: Query jumpserver child assets with optional search filter (IP, bastion remark, hostname, comment)
    const orgAssetsStmt = db.prepare(`
        SELECT
          oa.uuid as asset_uuid,
          oa.host,
          oa.organization_uuid,
          oa.jump_server_type as connection_type,
          oa.bastion_comment,
          oa.hostname,
          oa.comment,
          oa.favorite
        FROM t_organization_assets oa
        JOIN t_assets a ON oa.organization_uuid = a.uuid
        WHERE oa.host LIKE ?
          OR IFNULL(oa.bastion_comment, '') LIKE ?
          OR IFNULL(oa.hostname, '') LIKE ?
          OR IFNULL(oa.comment, '') LIKE ?
      `)
    const orgAssetResults = orgAssetsStmt.all(searchPattern, searchPattern, searchPattern, searchPattern) || []

    // Step 4: Build tree structure

    // Format personal assets
    const toPersonalNode = (item: any, keyPrefix: string) => ({
      key: `${keyPrefix}_${item.uuid}`,
      label: item.host,
      title: buildBastionParentTitle(item.label, item.host),
      type: 'personal',
      selectable: true,
      uuid: item.uuid,
      connection: 'person',
      assetType: item.asset_type,
      groupName: item.group_name ? String(item.group_name).trim() : ''
    })
    const personalData = personalResults.map((item: any) => toPersonalNode(item, 'personal'))

    // An asset behind a bastion; its connection type falls back to the type of that bastion
    const toBastionChildNode = (child: any, orgUuid: string, orgAssetType: string, keyPrefix: string) => ({
      key: `${keyPrefix}_${child.asset_uuid}`,
      label: child.host,
      title: buildOrganizationAssetSearchTitle(child),
      type: 'bastion_child',
      selectable: true,
      uuid: child.asset_uuid,
      connection: child.connection_type || extractBastionType(orgAssetType),
      organizationUuid: orgUuid
    })

    // Group org assets by organization_uuid
    const orgAssetsMap = new Map<string, any[]>()
    for (const asset of orgAssetResults) {
      const orgUuid = (asset as any).organization_uuid
      if (!orgAssetsMap.has(orgUuid)) {
        orgAssetsMap.set(orgUuid, [])
      }
      orgAssetsMap.get(orgUuid)!.push(asset)
    }

    // Build bastion host tree nodes
    const bastionData = (jumpserverResults as any[])
      .filter((js: any) => {
        // Include bastion host if it has matching children or no search term
        return !safeSearch || orgAssetsMap.has(js.uuid)
      })
      .map((js: any) => {
        return {
          key: `bastion_${js.uuid}`,
          label: js.host,
          title: buildBastionParentTitle(js.label, js.host),
          type: 'bastion',
          selectable: false,
          uuid: js.uuid,
          connection: js.asset_type, // Keep original asset_type as connection identifier
          assetType: js.asset_type,
          children: (orgAssetsMap.get(js.uuid) || []).map((child: any) => toBastionChildNode(child, js.uuid, js.asset_type, `bastion_${js.uuid}`))
        }
      })
      .filter((js: any) => js.children.length > 0) // Only include bastion hosts with children

    // Custom folders of the bastion workspace: user-made groups of bastion assets.
    // Their tables are created the first time the asset tree is loaded, so they may not exist yet.
    const folderMap = new Map<string, any>()
    const hasFolderTables =
      (
        db
          .prepare(`SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('t_custom_folders', 't_asset_folder_mapping')`)
          .get() as any
      ).count === 2
    if (hasFolderTables) {
      const folderRows = db
        .prepare(
          `
        SELECT
          f.uuid as folder_uuid,
          f.name as folder_name,
          oa.uuid as asset_uuid,
          oa.host,
          oa.organization_uuid,
          oa.jump_server_type as connection_type,
          oa.bastion_comment,
          oa.hostname,
          oa.comment,
          a.asset_type as org_asset_type
        FROM t_custom_folders f
        JOIN t_asset_folder_mapping afm ON afm.folder_uuid = f.uuid
        JOIN t_organization_assets oa ON afm.organization_uuid = oa.organization_uuid AND afm.asset_host = oa.host
        JOIN t_assets a ON afm.organization_uuid = a.uuid
        WHERE f.name LIKE ?
          OR oa.host LIKE ?
          OR IFNULL(oa.bastion_comment, '') LIKE ?
          OR IFNULL(oa.hostname, '') LIKE ?
          OR IFNULL(oa.comment, '') LIKE ?
        ORDER BY f.created_at DESC, oa.hostname
      `
        )
        .all(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern)
      for (const row of folderRows as any[]) {
        if (!folderMap.has(row.folder_uuid)) {
          folderMap.set(row.folder_uuid, {
            key: `folder_${row.folder_uuid}`,
            label: row.folder_name,
            type: 'group',
            selectable: false,
            uuid: `folder_${row.folder_uuid}`,
            connection: '',
            children: []
          })
        }
        folderMap.get(row.folder_uuid).children.push(toBastionChildNode(row, row.organization_uuid, row.org_asset_type, `folder_${row.folder_uuid}`))
      }
    }

    // Favorites of both workspaces, and the asset categories of Qizhi bastions.
    // A Qizhi asset lists its categories in bastion_comment, separated by "||", and belongs to each of them.
    const favorites: any[] = personalResults.filter((item: any) => item.favorite === 1).map((item: any) => toPersonalNode(item, 'favorite_personal'))
    const categoryMap = new Map<string, any>()
    for (const js of jumpserverResults as any[]) {
      for (const child of orgAssetsMap.get(js.uuid) || []) {
        if (child.favorite === 1) {
          favorites.push(toBastionChildNode(child, js.uuid, js.asset_type, 'favorite'))
        }
        if (js.asset_type !== 'organization-qizhi' || !child.bastion_comment) continue
        for (const rawName of String(child.bastion_comment).split('||')) {
          const name = rawName.trim()
          if (!name) continue
          const key = `qizhi_${js.uuid}_${name}`
          if (!categoryMap.has(key)) {
            // Shown like a bastion row: the title (category) first, the label (its bastion) as the remark
            categoryMap.set(key, {
              key,
              label: js.label || js.host,
              title: name,
              type: 'group',
              selectable: false,
              uuid: key,
              connection: '',
              children: []
            })
          }
          categoryMap.get(key).children.push(toBastionChildNode(child, js.uuid, js.asset_type, key))
        }
      }
    }

    // Calculate total count
    const childrenCount = bastionData.reduce((sum: number, js: any) => sum + js.children.length, 0)
    const total = personalData.length + bastionData.length + childrenCount

    // Step 5: Apply maxItems limit while keeping tree integrity
    const trimmedPersonal: any[] = []
    let remaining = maxItems

    for (const p of personalData) {
      if (remaining <= 0) break
      trimmedPersonal.push(p)
      remaining -= 1
    }

    const trimmedBastions: any[] = []

    for (const js of bastionData) {
      if (remaining <= 1) break // need at least space for parent + one child

      const availableForChildren = remaining - 1
      const children: any[] = []
      for (const child of js.children) {
        if (children.length >= availableForChildren) break
        children.push(child)
      }

      if (children.length === 0) {
        continue
      }

      trimmedBastions.push({
        ...js,
        children
      })

      remaining -= 1 + children.length
      if (remaining <= 0) break
    }

    return {
      data: {
        personal: trimmedPersonal,
        jumpservers: trimmedBastions,
        // Groups are not trimmed: selecting one must cover every host in it
        favorites,
        folders: [...folderMap.values(), ...categoryMap.values()]
      },
      total: total > maxItems ? maxItems : total,
      hasMore: false // No pagination; rely on search to narrow results
    }
  } catch (error) {
    logger.error('Chaterm database get user hosts error', { error: error })
    throw error
  }
}

export async function refreshOrganizationAssetsLogic(
  db: Database.Database,
  organizationUuid: string,
  jumpServerConfig: any,
  keyboardInteractiveHandler?: any,
  authResultCallback?: any
): Promise<any> {
  try {
    logger.info('Starting to refresh organization assets, organization UUID', { value: organizationUuid })

    // Query asset_type to determine which client to use
    const assetTypeStmt = db.prepare(`
      SELECT asset_type FROM t_assets WHERE uuid = ?
    `)
    const assetTypeResult = assetTypeStmt.get(organizationUuid)
    const assetType = assetTypeResult?.asset_type || 'organization'

    // Extract bastion type and check if it's plugin-based
    const bastionType = extractBastionType(assetType)
    const isPluginBased = isPluginBastion(assetType)

    logger.info(`Organization type: ${assetType}, bastionType: ${bastionType}, isPluginBased: ${isPluginBased}`)

    let finalConfig = {
      host: jumpServerConfig.host,
      port: jumpServerConfig.port || 22,
      username: jumpServerConfig.username,
      privateKey: '',
      passphrase: '',
      password: '',
      connIdentToken: jumpServerConfig.connIdentToken,
      jumpserverUuid: organizationUuid
    }

    if (jumpServerConfig.keyChain && jumpServerConfig.keyChain > 0) {
      const keyChainStmt = db.prepare(`
        SELECT chain_private_key as privateKey, passphrase
        FROM t_asset_chains
        WHERE key_chain_id = ?
      `)
      const keyChainResult = keyChainStmt.get(jumpServerConfig.keyChain)

      if (keyChainResult && keyChainResult.privateKey) {
        finalConfig.privateKey = keyChainResult.privateKey
        if (keyChainResult.passphrase) {
          finalConfig.passphrase = keyChainResult.passphrase
        }
      } else {
        throw new Error('Keychain not found')
      }
    } else if (jumpServerConfig.password) {
      finalConfig.password = jumpServerConfig.password
    } else {
      throw new Error('Missing authentication information: private key or password required')
    }

    logger.info('Final configuration', {
      value: { ...finalConfig, privateKey: finalConfig.privateKey ? '[HIDDEN]' : undefined, password: finalConfig.password ? '[HIDDEN]' : undefined }
    })

    // Route to different client based on asset type
    let assets: Array<{ name: string; address: string; description?: string }>
    if (isPluginBased) {
      // Use plugin-based bastion asset refresh via capability registry
      const bastionCapability = capabilityRegistry.getBastion(bastionType)

      if (!bastionCapability || !bastionCapability.refreshAssets) {
        throw new Error(`Bastion plugin '${bastionType}' not installed or does not support asset refresh`)
      }

      logger.info(`Using ${bastionType} asset refresh via capability registry...`)
      const capabilityResult = await bastionCapability.refreshAssets({
        organizationUuid,
        host: finalConfig.host,
        port: finalConfig.port,
        username: finalConfig.username,
        password: finalConfig.password || undefined,
        privateKey: finalConfig.privateKey || undefined,
        passphrase: finalConfig.passphrase || undefined,
        onProgress: (message, current, total) => {
          logger.info(`[${bastionType} Refresh] ${message}${current !== undefined ? ` (${current}/${total})` : ''}`)
        },
        onMfaRequired: keyboardInteractiveHandler
          ? async (promptFromPlugin?: string) => {
              const prompt = (promptFromPlugin && promptFromPlugin.trim()) || 'MFA Token:'

              return new Promise((resolve) => {
                keyboardInteractiveHandler([{ prompt }], (responses: string[]) => {
                  resolve(responses?.[0] || null)
                }).catch((error) => {
                  logger.warn(`${bastionType} MFA handler error`, { error: error })
                  resolve(null)
                })
              })
            }
          : undefined,
        onMfaResult: authResultCallback
          ? (success: boolean, message?: string) => {
              authResultCallback(success, message)
            }
          : undefined
      })

      if (!capabilityResult.success) {
        throw new Error(capabilityResult.error || `Failed to refresh ${bastionType} assets via capability`)
      }

      assets = (capabilityResult.assets || []).map((a: any) => ({
        name: a.hostname || a.name,
        address: a.host || a.address,
        description: a.comment || a.description
      }))
      logger.info(`${bastionType} assets retrieved via capability: ${assets.length}`)
    } else {
      // Use JumpServer client
      logger.info('Using JumpServer client...')
      // Reach the bastion through the configured jump host (ProxyJump), if any.
      const jumpHostRow = db.prepare('SELECT jump_host_uuid FROM t_assets WHERE uuid = ?').get(organizationUuid)
      let jumpHostAuth: JumpHostAuth | undefined
      if (jumpHostRow?.jump_host_uuid) {
        const jumpAsset = connectAssetInfoLogic(db, jumpHostRow.jump_host_uuid)
        if (!jumpAsset) {
          throw new Error('Jump host asset not found')
        }
        jumpHostAuth = buildJumpHostAuth(jumpAsset)
      }
      const client = new JumpServerClient({ ...finalConfig, jumpHostAuth }, keyboardInteractiveHandler, authResultCallback)
      // The JumpServer asset list calls its remark column "comment"
      assets = (await client.getAllAssets()).map((a) => ({ name: a.name, address: a.address, description: a.comment }))
      client.close()
    }

    logger.info('Assets retrieved, count', { value: assets.length })
    if (assets.length > 0) {
      logger.info('First few asset examples', { value: assets.slice(0, 3) })
    }

    logger.info('Querying existing organization assets...')
    const existingAssetsStmt = db.prepare(`
      SELECT host, hostname, uuid, favorite
      FROM t_organization_assets
      WHERE organization_uuid = ? AND (data_source IS NULL OR data_source = 'refresh')
    `)
    const existingAssets = existingAssetsStmt.all(organizationUuid) || []
    logger.info('Number of existing organization assets', { value: existingAssets.length })
    const makeKey = (x: { address?: string; hostname?: string; name?: string; host?: string }) =>
      `${x.host ?? x.address ?? ''}||${x.hostname ?? x.name ?? ''}`
    const existingAssetsByHost = new Map(existingAssets.map((asset) => [makeKey(asset), asset]))

    // Use different update statement for plugin-based bastions (includes jump_server_type)
    const updateStmt = isPluginBased
      ? db.prepare(`
      UPDATE t_organization_assets
      SET hostname = ?, bastion_comment = ?, jump_server_type = ?, updated_at = CURRENT_TIMESTAMP
      WHERE organization_uuid = ? AND host = ? AND hostname = ?
    `)
      : db.prepare(`
      UPDATE t_organization_assets
      SET hostname = ?, bastion_comment = ?, updated_at = CURRENT_TIMESTAMP
      WHERE organization_uuid = ? AND host = ? AND hostname = ?
    `)

    const insertStmt = isPluginBased
      ? db.prepare(`
      INSERT INTO t_organization_assets (
        organization_uuid, hostname, host, bastion_comment, uuid, jump_server_type, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `)
      : db.prepare(`
      INSERT INTO t_organization_assets (
        organization_uuid, hostname, host, bastion_comment, uuid, jump_server_type, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `)

    const currentAssetHosts = new Set<string>()
    // Note: jump_server_type field stores the bastion type (historical field name, see design doc)
    const jumpServerType = bastionType
    logger.info(`Starting to process assets retrieved from ${bastionType}...`)
    for (const asset of assets) {
      currentAssetHosts.add(asset.address)
      if (existingAssetsByHost.has(makeKey(asset))) {
        logger.info('Updating existing asset', { event: 'org.asset.update', name: asset.name })
        if (isPluginBased) {
          updateStmt.run(asset.name, asset.description || '', jumpServerType, organizationUuid, asset.address, asset.name)
        } else {
          updateStmt.run(asset.name, asset.description || '', organizationUuid, asset.address, asset.name)
        }
      } else {
        const assetUuid = uuidv4()
        logger.info('Inserting new asset', { event: 'org.asset.insert', name: asset.name })
        if (isPluginBased) {
          insertStmt.run(organizationUuid, asset.name, asset.address, asset.description || '', assetUuid, jumpServerType)
        } else {
          insertStmt.run(organizationUuid, asset.name, asset.address, asset.description || '', assetUuid, jumpServerType)
        }
      }
    }
    logger.info('Asset processing completed')

    const deleteStmt = db.prepare(`
      DELETE FROM t_organization_assets
      WHERE organization_uuid = ? AND host = ?
    `)

    for (const existingAsset of existingAssets) {
      if (!currentAssetHosts.has(existingAsset.host)) {
        deleteStmt.run(organizationUuid, existingAsset.host)
      }
    }

    logger.info('Organization asset refresh completed, returning success result')
    return {
      data: {
        message: 'success',
        totalAssets: assets.length
      }
    }
  } catch (error) {
    logger.error('Failed to refresh organization assets, error details', { error: error })
    logger.error('Error stack', { error })
    return {
      data: {
        message: 'failed',
        error: error
      }
    }
  }
}

export function updateOrganizationAssetFavoriteLogic(db: Database.Database, organizationUuid: string, host: string, status: number): any {
  try {
    const selectStmt = db.prepare(`
      SELECT * FROM t_organization_assets
      WHERE organization_uuid = ? AND host = ?
    `)
    const currentRecord = selectStmt.get(organizationUuid, host)

    if (!currentRecord) {
      return {
        data: {
          message: 'failed',
          error: 'No matching record found'
        }
      }
    }

    const updateStmt = db.prepare(`
      UPDATE t_organization_assets
      SET favorite = ?, updated_at = CURRENT_TIMESTAMP
      WHERE organization_uuid = ? AND host = ?
    `)
    const result = updateStmt.run(status, organizationUuid, host)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('updateOrganizationAssetFavoriteLogic error', { error: error })
    throw error
  }
}

export function updateOrganizationAssetCommentLogic(db: Database.Database, organizationUuid: string, host: string, comment: string): any {
  try {
    const selectStmt = db.prepare(`
      SELECT * FROM t_organization_assets
      WHERE organization_uuid = ? AND host = ?
    `)
    const currentRecord = selectStmt.get(organizationUuid, host)

    if (!currentRecord) {
      return {
        data: {
          message: 'failed',
          error: 'No matching record found'
        }
      }
    }

    const updateStmt = db.prepare(`
      UPDATE t_organization_assets
      SET comment = ?, updated_at = CURRENT_TIMESTAMP
      WHERE organization_uuid = ? AND host = ?
    `)
    const result = updateStmt.run(comment, organizationUuid, host)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('updateOrganizationAssetCommentLogic error', { error: error })
    throw error
  }
}

export function createCustomFolderLogic(db: Database.Database, name: string, description?: string): any {
  try {
    const folderUuid = uuidv4()

    const insertStmt = db.prepare(`
      INSERT INTO t_custom_folders (uuid, name, description)
      VALUES (?, ?, ?)
    `)
    const result = insertStmt.run(folderUuid, name, description || '')

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        folderUuid: folderUuid,
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('createCustomFolderLogic error', { error: error })
    throw error
  }
}

export function getCustomFoldersLogic(db: Database.Database): any {
  try {
    const selectStmt = db.prepare(`
      SELECT uuid, name, description, created_at, updated_at
      FROM t_custom_folders
      ORDER BY created_at DESC
    `)
    const folders = selectStmt.all()

    return {
      data: {
        message: 'success',
        folders: folders
      }
    }
  } catch (error) {
    logger.error('getCustomFoldersLogic error', { error: error })
    throw error
  }
}

export function updateCustomFolderLogic(db: Database.Database, folderUuid: string, name: string, description?: string): any {
  try {
    const updateStmt = db.prepare(`
      UPDATE t_custom_folders
      SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP
      WHERE uuid = ?
    `)
    const result = updateStmt.run(name, description || '', folderUuid)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('updateCustomFolderLogic error', { error: error })
    throw error
  }
}

export function deleteCustomFolderLogic(db: Database.Database, folderUuid: string): any {
  try {
    const deleteMappingStmt = db.prepare(`
      DELETE FROM t_asset_folder_mapping
      WHERE folder_uuid = ?
    `)
    deleteMappingStmt.run(folderUuid)

    const deleteFolderStmt = db.prepare(`
      DELETE FROM t_custom_folders
      WHERE uuid = ?
    `)
    const result = deleteFolderStmt.run(folderUuid)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('deleteCustomFolderLogic error', { error: error })
    throw error
  }
}

export function moveAssetToFolderLogic(db: Database.Database, folderUuid: string, organizationUuid: string, assetHost: string): any {
  try {
    const assetStmt = db.prepare(`
      SELECT * FROM t_organization_assets
      WHERE organization_uuid = ? AND host = ?
    `)
    const asset = assetStmt.get(organizationUuid, assetHost)

    if (!asset) {
      return {
        data: {
          message: 'failed',
          error: 'Specified asset not found'
        }
      }
    }

    const folderStmt = db.prepare(`
      SELECT * FROM t_custom_folders
      WHERE uuid = ?
    `)
    const folder = folderStmt.get(folderUuid)

    if (!folder) {
      return {
        data: {
          message: 'failed',
          error: 'Specified folder not found'
        }
      }
    }

    const insertStmt = db.prepare(`
      INSERT OR REPLACE INTO t_asset_folder_mapping (folder_uuid, organization_uuid, asset_host)
      VALUES (?, ?, ?)
    `)
    const result = insertStmt.run(folderUuid, organizationUuid, assetHost)

    return {
      data: {
        message: 'success',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('moveAssetToFolderLogic error', { error: error })
    throw error
  }
}

export function removeAssetFromFolderLogic(db: Database.Database, folderUuid: string, organizationUuid: string, assetHost: string): any {
  try {
    const deleteStmt = db.prepare(`
      DELETE FROM t_asset_folder_mapping
      WHERE folder_uuid = ? AND organization_uuid = ? AND asset_host = ?
    `)
    const result = deleteStmt.run(folderUuid, organizationUuid, assetHost)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('removeAssetFromFolderLogic error', { error: error })
    throw error
  }
}

export function getAssetsInFolderLogic(db: Database.Database, folderUuid: string): any {
  try {
    const selectStmt = db.prepare(`
      SELECT
        afm.folder_uuid,
        afm.organization_uuid,
        afm.asset_host,
        oa.hostname,
        oa.favorite,
        oa.comment,
        a.label as org_label
      FROM t_asset_folder_mapping afm
      JOIN t_organization_assets oa ON afm.organization_uuid = oa.organization_uuid AND afm.asset_host = oa.host
      JOIN t_assets a ON afm.organization_uuid = a.uuid
      WHERE afm.folder_uuid = ?
      ORDER BY oa.hostname
    `)
    const assets = selectStmt.all(folderUuid)

    return {
      data: {
        message: 'success',
        assets: assets
      }
    }
  } catch (error) {
    logger.error('getAssetsInFolderLogic error', { error: error })
    throw error
  }
}

// ==================== Manual Asset Management ====================

export function getOrganizationAssetsLogic(db: Database.Database, organizationUuid: string, search?: string, page?: number, pageSize?: number): any {
  try {
    const currentPage = Math.max(1, page || 1)
    const size = Math.max(1, pageSize || 50)
    const offset = (currentPage - 1) * size

    let countSql = `SELECT COUNT(*) as total FROM t_organization_assets WHERE organization_uuid = ?`
    let querySql = `
      SELECT uuid, hostname, host, comment, bastion_comment, data_source, favorite, jump_server_type, created_at, updated_at
      FROM t_organization_assets
      WHERE organization_uuid = ?
    `
    const params: any[] = [organizationUuid]

    if (search && search.trim()) {
      const searchPattern = `%${search.trim()}%`
      const searchCondition = ` AND (hostname LIKE ? OR host LIKE ?)`
      countSql += searchCondition
      querySql += searchCondition
      params.push(searchPattern, searchPattern)
    }

    querySql += ` ORDER BY data_source ASC, hostname ASC LIMIT ? OFFSET ?`

    const countResult = db.prepare(countSql).get(...params) as any
    const total = countResult?.total || 0

    const queryParams = [...params, size, offset]
    const assets = db.prepare(querySql).all(...queryParams)

    return {
      data: {
        message: 'success',
        assets: assets,
        total: total,
        page: currentPage,
        pageSize: size
      }
    }
  } catch (error) {
    logger.error('getOrganizationAssetsLogic error', { error: error })
    throw error
  }
}

export function createOrganizationAssetLogic(
  db: Database.Database,
  organizationUuid: string,
  assetData: { hostname: string; host: string; comment?: string }
): any {
  try {
    if (!organizationUuid || !assetData.hostname || !assetData.host) {
      return {
        data: {
          message: 'failed',
          error: 'Missing required fields: organizationUuid, hostname, host'
        }
      }
    }

    // Check for duplicate host+hostname under the same organization
    const existingStmt = db.prepare(`
      SELECT uuid FROM t_organization_assets
      WHERE organization_uuid = ? AND host = ? AND hostname = ?
    `)
    const existing = existingStmt.get(organizationUuid, assetData.host, assetData.hostname)
    if (existing) {
      return {
        data: {
          message: 'failed',
          error: 'Asset with the same hostname and host already exists'
        }
      }
    }

    // Get bastion type from parent asset
    const parentStmt = db.prepare(`SELECT asset_type FROM t_assets WHERE uuid = ?`)
    const parentAsset = parentStmt.get(organizationUuid)
    const assetType = parentAsset?.asset_type || 'organization'
    const jumpServerType = extractBastionType(assetType)

    const assetUuid = uuidv4()
    const insertStmt = db.prepare(`
      INSERT INTO t_organization_assets (
        organization_uuid, hostname, host, comment, uuid, jump_server_type, data_source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'manual', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `)
    const result = insertStmt.run(organizationUuid, assetData.hostname, assetData.host, assetData.comment || '', assetUuid, jumpServerType)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        uuid: assetUuid,
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('createOrganizationAssetLogic error', { error: error })
    throw error
  }
}

export function updateOrganizationAssetLogic(
  db: Database.Database,
  uuid: string,
  assetData: { hostname?: string; host?: string; comment?: string }
): any {
  try {
    if (!uuid) {
      return { data: { message: 'failed', error: 'UUID is required' } }
    }

    // Non-manual assets are allowed to update comment only.
    const checkStmt = db.prepare(`
      SELECT uuid, data_source FROM t_organization_assets WHERE uuid = ?
    `)
    const existing = checkStmt.get(uuid) as any
    if (!existing) {
      return { data: { message: 'failed', error: 'Asset not found' } }
    }

    const isManualAsset = existing.data_source === 'manual'
    if (!isManualAsset) {
      const isUpdatingProtectedFields = assetData.hostname !== undefined || assetData.host !== undefined
      if (isUpdatingProtectedFields) {
        return { data: { message: 'failed', error: 'Only comment can be edited for refreshed assets' } }
      }
    }

    const updates: string[] = []
    const values: any[] = []

    if (assetData.hostname !== undefined) {
      updates.push('hostname = ?')
      values.push(assetData.hostname)
    }
    if (assetData.host !== undefined) {
      updates.push('host = ?')
      values.push(assetData.host)
    }
    if (assetData.comment !== undefined) {
      updates.push('comment = ?')
      values.push(assetData.comment)
    }

    if (updates.length === 0) {
      return { data: { message: 'failed', error: 'No fields to update' } }
    }

    updates.push('updated_at = CURRENT_TIMESTAMP')
    values.push(uuid)

    const updateStmt = db.prepare(`
      UPDATE t_organization_assets SET ${updates.join(', ')} WHERE uuid = ?
    `)
    const result = updateStmt.run(...values)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('updateOrganizationAssetLogic error', { error: error })
    throw error
  }
}

export function deleteOrganizationAssetLogic(db: Database.Database, uuid: string): any {
  try {
    if (!uuid) {
      return { data: { message: 'failed', error: 'UUID is required' } }
    }

    const checkStmt = db.prepare(`
      SELECT uuid FROM t_organization_assets WHERE uuid = ?
    `)
    const existing = checkStmt.get(uuid) as any
    if (!existing) {
      return { data: { message: 'failed', error: 'Asset not found' } }
    }

    const deleteStmt = db.prepare(`DELETE FROM t_organization_assets WHERE uuid = ?`)
    const result = deleteStmt.run(uuid)

    return {
      data: {
        message: result.changes > 0 ? 'success' : 'failed',
        changes: result.changes
      }
    }
  } catch (error) {
    logger.error('deleteOrganizationAssetLogic error', { error: error })
    throw error
  }
}

export function batchDeleteOrganizationAssetsLogic(db: Database.Database, uuids: string[]): any {
  try {
    if (!uuids || uuids.length === 0) {
      return { data: { message: 'failed', error: 'UUIDs array is required' } }
    }

    const placeholders = uuids.map(() => '?').join(', ')
    const deleteStmt = db.prepare(`
      DELETE FROM t_organization_assets
      WHERE uuid IN (${placeholders})
    `)
    const result = deleteStmt.run(...uuids)

    return {
      data: {
        message: 'success',
        changes: result.changes,
        requested: uuids.length
      }
    }
  } catch (error) {
    logger.error('batchDeleteOrganizationAssetsLogic error', { error: error })
    throw error
  }
}
