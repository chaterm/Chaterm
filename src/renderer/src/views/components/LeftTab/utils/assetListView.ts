import type { AssetNode } from './types'

export type AssetViewFilter = 'all' | 'favorite' | 'recent'

export interface TextSegment {
  text: string
  match: boolean
}

export interface CardPosition {
  top: number
  left: number
}

// "user@host:port" for a host card; parts the asset does not have are left out.
export function formatConnection(asset: AssetNode): string {
  if (!asset.ip) return asset.username || ''
  const host = asset.port ? `${asset.ip}:${asset.port}` : asset.ip
  return asset.username ? `${asset.username}@${host}` : host
}

// OpenSSH command line that reaches the host, e.g. "ssh -p 2222 root@10.0.0.1".
export function buildSshCommand(asset: AssetNode): string {
  const target = asset.username ? `${asset.username}@${asset.ip}` : `${asset.ip}`
  return asset.port && asset.port !== 22 ? `ssh -p ${asset.port} ${target}` : `ssh ${target}`
}

// Split text around case-insensitive occurrences of the query so matches can be highlighted.
export function splitHighlight(text: string, query: string): TextSegment[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return [{ text, match: false }]

  const segments: TextSegment[] = []
  const haystack = text.toLowerCase()
  let cursor = 0
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    if (index > cursor) segments.push({ text: text.slice(cursor, index), match: false })
    segments.push({ text: text.slice(index, index + needle.length), match: true })
    cursor = index + needle.length
    index = haystack.indexOf(needle, cursor)
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false })
  return segments
}

const matchesQuery = (node: AssetNode, needle: string): boolean => {
  return [node.title, node.ip, node.username].some((value) => typeof value === 'string' && value.toLowerCase().includes(needle))
}

const filterNodes = (nodes: AssetNode[], keep: (node: AssetNode) => boolean): AssetNode[] => {
  return nodes.flatMap((node) => {
    if (keep(node)) return [node]
    const children = filterNodes(node.children || [], keep)
    return children.length > 0 ? [{ ...node, children }] : []
  })
}

// SQLite CURRENT_TIMESTAMP is "YYYY-MM-DD HH:MM:SS" in UTC without a zone marker.
export function parseConnectedAt(value: string | undefined): number {
  if (!value) return NaN
  return Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(' ', 'T')}Z` : value)
}

// Groups to show for a search query and a view filter.
// A group or host that matches the query is kept whole; otherwise only its matching children are kept.
export function filterAssetGroups(groups: AssetNode[], query: string, view: AssetViewFilter, recentTitle: string): AssetNode[] {
  const needle = query.trim().toLowerCase()
  let result = needle ? filterNodes(groups, (node) => matchesQuery(node, needle)) : groups

  if (view === 'favorite') {
    result = result.flatMap((group) => {
      const children = (group.children || []).filter((asset) => asset.favorite)
      return children.length > 0 ? [{ ...group, children }] : []
    })
  }

  if (view === 'recent') {
    const recent = result
      .flatMap((group) => group.children || [])
      .filter((asset) => !Number.isNaN(parseConnectedAt(asset.lastConnected)))
      .sort((a, b) => parseConnectedAt(b.lastConnected) - parseConnectedAt(a.lastConnected))
    result = recent.length > 0 ? [{ key: 'recent_connections', title: recentTitle, children: recent }] : []
  }

  return result
}

const RELATIVE_UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; seconds: number }> = [
  { unit: 'year', seconds: 365 * 24 * 3600 },
  { unit: 'month', seconds: 30 * 24 * 3600 },
  { unit: 'day', seconds: 24 * 3600 },
  { unit: 'hour', seconds: 3600 },
  { unit: 'minute', seconds: 60 }
]

// Localized "3 hours ago" for a connection timestamp; empty when the host was never connected.
export function formatRelativeTime(value: string | undefined, locale: string | undefined, now: number = Date.now()): string {
  const time = parseConnectedAt(value)
  if (Number.isNaN(time)) return ''

  const elapsed = Math.max(0, (now - time) / 1000)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const step = RELATIVE_UNITS.find(({ seconds }) => elapsed >= seconds)
  return step ? formatter.format(-Math.floor(elapsed / step.seconds), step.unit) : formatter.format(0, 'minute')
}

// Index of the card to focus when an arrow key is pressed on the card at `index`, or -1 to stay.
// Left and right follow document order; up and down pick the horizontally closest card of the adjacent row.
export function findCardInDirection(cards: CardPosition[], index: number, key: string): number {
  const current = cards[index]
  if (!current) return -1
  if (key === 'ArrowRight') return index + 1 < cards.length ? index + 1 : -1
  if (key === 'ArrowLeft') return index - 1
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return -1

  const direction = key === 'ArrowDown' ? 1 : -1
  let best = -1
  cards.forEach((card, candidate) => {
    const rowDistance = (card.top - current.top) * direction
    if (rowDistance <= 0) return
    if (best === -1) {
      best = candidate
      return
    }
    const bestRowDistance = (cards[best].top - current.top) * direction
    const closerRow = rowDistance < bestRowDistance
    const sameRowCloser = rowDistance === bestRowDistance && Math.abs(card.left - current.left) < Math.abs(cards[best].left - current.left)
    if (closerRow || sameRowCloser) best = candidate
  })
  return best
}
