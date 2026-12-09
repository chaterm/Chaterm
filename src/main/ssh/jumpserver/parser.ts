// ssh2jumpserver/parser.ts
const logger = createLogger('jumpserver')

export interface Asset {
  id: number
  name: string
  address: string
  platform: string
  organization: string
  comment: string
}

export interface PaginationInfo {
  currentPage: number
  totalPages: number
}

export interface ParsedOutput {
  assets: Asset[]
  pagination: PaginationInfo
}

export interface JumpServerUser {
  id: number
  name: string
  username: string
}

// Separator under a table header. Headers are localized, the separator is not.
const TABLE_SEPARATOR = '---+---'

/**
 * Detect the prompt JumpServer shows under an asset list: "[Host]>" up to v4, "Asset>" since v5.
 */
export const hasAssetListPrompt = (text: string): boolean => text.includes('[Host]>') || text.includes('Asset>')

const hasUserTableHeader = (line: string): boolean => {
  const upperLine = line.toUpperCase()
  return line.includes('ID') && ((upperLine.includes('NAME') && upperLine.includes('USERNAME')) || (line.includes('名称') && line.includes('用户名')))
}

function parseAssets(output: string): Asset[] {
  const assets: Asset[] = []
  const lines = output.split('\n')
  const assetRegex = /^\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*$/

  let foundAssetHeader = false

  for (const line of lines) {
    // Only detect header if not found yet
    if (!foundAssetHeader) {
      const upperLine = line.toUpperCase()

      // Try Chinese header first
      if (line.includes('ID') && (line.includes('名称') || line.includes('地址'))) {
        foundAssetHeader = true
        continue
      }

      // Fallback to English header - use ADDRESS to distinguish from user table
      if (upperLine.includes('ID') && upperLine.includes('ADDRESS') && !upperLine.includes('USERNAME')) {
        foundAssetHeader = true
        continue
      }

      // Generic separator detection
      if (line.includes('-----+--')) {
        foundAssetHeader = true
        continue
      }
    }

    if (foundAssetHeader) {
      const match = line.match(assetRegex)
      if (match) {
        try {
          const asset: Asset = {
            id: parseInt(match[1].trim()),
            name: match[2].trim(),
            address: match[3].trim(),
            platform: match[4].trim(),
            organization: match[5].trim(),
            comment: match[6].trim()
          }
          assets.push(asset)
        } catch (e) {
          logger.debug('Failed to parse asset line', { event: 'jumpserver.parser.asset.error', error: e })
        }
      }
    }
  }
  return assets
}

function parsePagination(output: string): PaginationInfo {
  // Try Chinese format first
  const chineseRegex = /页码：\s*(\d+).*?总页数：\s*(\d+)/
  const chineseMatch = output.match(chineseRegex)
  if (chineseMatch) {
    return {
      currentPage: parseInt(chineseMatch[1], 10),
      totalPages: parseInt(chineseMatch[2], 10)
    }
  }

  // Fallback to English format
  const englishRegex = /Page:\s*(\d+).*?Total Page:\s*(\d+)/
  const englishMatch = output.match(englishRegex)
  if (englishMatch) {
    return {
      currentPage: parseInt(englishMatch[1], 10),
      totalPages: parseInt(englishMatch[2], 10)
    }
  }

  // JumpServer v5 prints the row range and the totals instead of page numbers,
  // e.g. "1-14 / Connectable 88 / Total 90". Paging runs over the first total.
  for (const line of output.split('\n')) {
    if (line.includes('|')) continue
    const rangeMatch = line.match(/(?:^|\s)(\d+)-(\d+)\s*\/\s*\D*?(\d+)\s*\/\s*\D*?\d+\s*$/)
    if (!rangeMatch) continue

    const start = parseInt(rangeMatch[1], 10)
    const end = parseInt(rangeMatch[2], 10)
    const total = parseInt(rangeMatch[3], 10)
    const pageSize = end - start + 1
    if (start < 1 || pageSize < 1) break

    // The last page can be short, which overestimates the page count; it is still the last page.
    const totalPages = Math.ceil(total / pageSize)
    return { currentPage: end >= total ? totalPages : Math.ceil(end / pageSize), totalPages }
  }

  // Default value
  return { currentPage: 1, totalPages: 1 }
}

/**
 * Parse JumpServer raw output
 * @param output JumpServer shell raw output string
 * @returns Parsed assets and pagination information
 */
export function parseJumpserverOutput(output: string): ParsedOutput {
  const assets = parseAssets(output)
  const pagination = parsePagination(output)
  return { assets, pagination }
}

/**
 * Identity of a JumpServer asset. Assets of different kinds (e.g. a host and a database on it)
 * can share one address, so the address alone is not unique.
 */
export function getJumpServerAssetKey(asset: Pick<Asset, 'address' | 'name'>): string {
  return `${asset.address}||${asset.name}`
}

/**
 * When the searched address matches several assets, JumpServer lists them and waits for an ID
 * instead of connecting. Pick the ID of the asset to connect to from that list.
 * @returns the asset ID, or null if the output is not a complete list containing the target address
 */
export function pickJumpServerAssetId(output: string, targetIp: string, targetHostname?: string): number | null {
  if (!hasAssetListPrompt(output)) return null

  const candidates = parseAssets(output).filter((asset) => asset.address === targetIp)
  if (candidates.length === 0) return null

  const named = targetHostname ? candidates.find((asset) => asset.name === targetHostname) : undefined
  return (named ?? candidates[0]).id
}

/**
 * Parse JumpServer user list from output
 * @param output JumpServer shell output containing user table
 * @returns Array of parsed users
 */
export function parseJumpServerUsers(output: string): JumpServerUser[] {
  const users: JumpServerUser[] = []
  const lines = output.split('\n')
  // Match pattern: ID | NAME | USERNAME
  const userRegex = /^\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*$/

  let foundUserHeader = false

  for (const line of lines) {
    // Detect user table header (ID | NAME | USERNAME)
    if (hasUserTableHeader(line)) {
      foundUserHeader = true
      continue
    }

    // The separator also marks the start of the rows when the header is in an unrecognized language
    if (line.includes(TABLE_SEPARATOR)) {
      foundUserHeader = true
      continue
    }

    if (foundUserHeader) {
      // Stop parsing when we hit Tips or other non-table content
      if (line.includes('Tips:') || line.includes('提示：') || line.includes('Back:') || line.includes('返回：') || line.includes('ID>')) {
        break
      }

      const match = line.match(userRegex)
      if (match) {
        try {
          const user: JumpServerUser = {
            id: parseInt(match[1].trim()),
            name: match[2].trim(),
            username: match[3].trim()
          }
          users.push(user)
        } catch (e) {
          logger.debug('Failed to parse user line', { event: 'jumpserver.parser.user.error', error: e })
        }
      }
    }
  }

  return users
}

/**
 * Detect if output contains user selection prompt
 * @param output JumpServer shell output
 * @returns true if user selection is required
 */
export function hasUserSelectionPrompt(output: string): boolean {
  // JumpServer v5 asks with an "Account>" prompt under the account table
  if (output.includes('Account>')) return output.includes(TABLE_SEPARATOR)

  return (/\baccount\s+id\b/i.test(output) || /账号\s*id/i.test(output)) && output.split('\n').some(hasUserTableHeader)
}

/**
 * Find the ID under which an account is listed in a user selection table.
 * @returns the account ID, or undefined if the account is not listed
 */
export function findJumpServerUserId(output: string, user: Pick<JumpServerUser, 'name' | 'username'>): number | undefined {
  return parseJumpServerUsers(output).find((item) => item.name === user.name && item.username === user.username)?.id
}
