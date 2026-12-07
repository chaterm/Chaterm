import { describe, expect, it } from 'vitest'
import type { AssetNode } from '../types'
import {
  buildSshCommand,
  filterAssetGroups,
  findCardInDirection,
  formatConnection,
  formatRelativeTime,
  parseConnectedAt,
  splitHighlight
} from '../assetListView'

const host = (overrides: Partial<AssetNode>): AssetNode => ({ key: 'k', title: 'host', ...overrides })

describe('formatConnection', () => {
  it('joins the user, address and port a host has', () => {
    expect(formatConnection(host({ username: 'root', ip: '10.0.0.1', port: 22 }))).toBe('root@10.0.0.1:22')
    expect(formatConnection(host({ ip: '10.0.0.1', port: 2222 }))).toBe('10.0.0.1:2222')
    expect(formatConnection(host({ username: 'root', ip: '10.0.0.1' }))).toBe('root@10.0.0.1')
  })

  it('falls back to the user alone, or nothing, without an address', () => {
    expect(formatConnection(host({ username: 'root' }))).toBe('root')
    expect(formatConnection(host({}))).toBe('')
  })
})

describe('buildSshCommand', () => {
  it('adds the port only when it is not 22 and the user only when known', () => {
    expect(buildSshCommand(host({ username: 'root', ip: '10.0.0.1', port: 22 }))).toBe('ssh root@10.0.0.1')
    expect(buildSshCommand(host({ username: 'ops', ip: '10.0.0.1', port: 2222 }))).toBe('ssh -p 2222 ops@10.0.0.1')
    expect(buildSshCommand(host({ ip: '10.0.0.1' }))).toBe('ssh 10.0.0.1')
  })
})

describe('splitHighlight', () => {
  it('returns the text unmarked for an empty query', () => {
    expect(splitHighlight('web-1', '  ')).toEqual([{ text: 'web-1', match: false }])
  })

  it('marks every case-insensitive occurrence and keeps the original casing', () => {
    expect(splitHighlight('Web-web', 'WEB')).toEqual([
      { text: 'Web', match: true },
      { text: '-', match: false },
      { text: 'web', match: true }
    ])
    expect(splitHighlight('my-web-1', 'web')).toEqual([
      { text: 'my-', match: false },
      { text: 'web', match: true },
      { text: '-1', match: false }
    ])
  })

  it('returns the text unmarked when nothing matches', () => {
    expect(splitHighlight('db', 'web')).toEqual([{ text: 'db', match: false }])
  })
})

describe('parseConnectedAt', () => {
  it('reads SQLite timestamps as UTC and ISO strings as given', () => {
    expect(parseConnectedAt('2026-04-20 10:00:00')).toBe(Date.UTC(2026, 3, 20, 10, 0, 0))
    expect(parseConnectedAt('2026-04-20T10:00:00.000Z')).toBe(Date.UTC(2026, 3, 20, 10, 0, 0))
  })

  it('is NaN for missing or unparseable values', () => {
    expect(parseConnectedAt(undefined)).toBeNaN()
    expect(parseConnectedAt('')).toBeNaN()
    expect(parseConnectedAt('yesterday-ish')).toBeNaN()
  })
})

describe('formatRelativeTime', () => {
  const now = Date.UTC(2026, 3, 20, 12, 0, 0)

  it('is empty for hosts that were never connected', () => {
    expect(formatRelativeTime('', 'en-US', now)).toBe('')
  })

  it('picks the largest unit that fits', () => {
    expect(formatRelativeTime('2026-04-20 11:59:50', 'en-US', now)).toBe('this minute')
    expect(formatRelativeTime('2026-04-20 11:55:00', 'en-US', now)).toBe('5 minutes ago')
    expect(formatRelativeTime('2026-04-20 09:00:00', 'en-US', now)).toBe('3 hours ago')
    expect(formatRelativeTime('2026-04-18 12:00:00', 'en-US', now)).toBe('2 days ago')
    expect(formatRelativeTime('2026-02-01 12:00:00', 'en-US', now)).toBe('2 months ago')
    expect(formatRelativeTime('2024-04-01 12:00:00', 'en-US', now)).toBe('2 years ago')
  })

  it('treats timestamps slightly in the future as now', () => {
    expect(formatRelativeTime('2026-04-20 12:00:30', 'en-US', now)).toBe('this minute')
  })
})

describe('filterAssetGroups', () => {
  const groups: AssetNode[] = [
    {
      key: 'prod',
      title: 'Production',
      children: [
        host({ key: 'a', uuid: 'a', title: 'web-1', ip: '10.0.0.1', username: 'root', favorite: true, lastConnected: '2026-04-20 09:00:00' }),
        host({ key: 'b', uuid: 'b', title: 'db-1', ip: '10.0.0.2', username: 'postgres' })
      ]
    },
    {
      key: 'lab',
      title: 'Lab',
      children: [
        host({ key: 'c', uuid: 'c', title: 'sandbox', ip: '192.168.1.5', username: 'dev', lastConnected: '2026-04-20 11:00:00' }),
        host({ key: 'd', uuid: 'd', title: 'gateway', children: [host({ key: 'e', title: 'managed-web' })] })
      ]
    }
  ]
  const titles = (result: AssetNode[]) => result.map((group) => [group.title, (group.children || []).map((asset) => asset.title)])

  it('returns the groups untouched without a query or view filter', () => {
    expect(filterAssetGroups(groups, '', 'all', 'Recent')).toBe(groups)
  })

  it('matches hosts by title, address or user', () => {
    expect(titles(filterAssetGroups(groups, 'DB-1', 'all', 'Recent'))).toEqual([['Production', ['db-1']]])
    expect(titles(filterAssetGroups(groups, '192.168', 'all', 'Recent'))).toEqual([['Lab', ['sandbox']]])
    expect(titles(filterAssetGroups(groups, 'postgres', 'all', 'Recent'))).toEqual([['Production', ['db-1']]])
  })

  it('keeps a whole group when its title matches and a host when only a managed child matches', () => {
    expect(titles(filterAssetGroups(groups, 'lab', 'all', 'Recent'))).toEqual([['Lab', ['sandbox', 'gateway']]])
    const result = filterAssetGroups(groups, 'managed', 'all', 'Recent')
    expect(titles(result)).toEqual([['Lab', ['gateway']]])
    expect(result[0].children![0].children!.map((asset) => asset.title)).toEqual(['managed-web'])
  })

  it('keeps only favorite hosts and drops groups without any', () => {
    expect(titles(filterAssetGroups(groups, '', 'favorite', 'Recent'))).toEqual([['Production', ['web-1']]])
  })

  it('lists connected hosts in one group, most recent first', () => {
    expect(titles(filterAssetGroups(groups, '', 'recent', 'Recent'))).toEqual([['Recent', ['sandbox', 'web-1']]])
  })

  it('returns nothing for the recent view when no visible host was connected', () => {
    expect(filterAssetGroups(groups, 'db-1', 'recent', 'Recent')).toEqual([])
  })
})

describe('findCardInDirection', () => {
  // Two rows of three, then a new group with a single card.
  const cards = [
    { top: 0, left: 0 },
    { top: 0, left: 300 },
    { top: 0, left: 600 },
    { top: 60, left: 0 },
    { top: 60, left: 300 },
    { top: 160, left: 0 }
  ]

  it('moves left and right in document order and stops at the ends', () => {
    expect(findCardInDirection(cards, 0, 'ArrowRight')).toBe(1)
    expect(findCardInDirection(cards, 2, 'ArrowRight')).toBe(3)
    expect(findCardInDirection(cards, 5, 'ArrowRight')).toBe(-1)
    expect(findCardInDirection(cards, 3, 'ArrowLeft')).toBe(2)
    expect(findCardInDirection(cards, 0, 'ArrowLeft')).toBe(-1)
  })

  it('moves to the horizontally closest card of the adjacent row', () => {
    expect(findCardInDirection(cards, 1, 'ArrowDown')).toBe(4)
    expect(findCardInDirection(cards, 2, 'ArrowDown')).toBe(4)
    expect(findCardInDirection(cards, 4, 'ArrowDown')).toBe(5)
    expect(findCardInDirection(cards, 5, 'ArrowUp')).toBe(3)
    expect(findCardInDirection(cards, 4, 'ArrowUp')).toBe(1)
  })

  it('stays put on the first and last rows, for other keys and for unknown cards', () => {
    expect(findCardInDirection(cards, 1, 'ArrowUp')).toBe(-1)
    expect(findCardInDirection(cards, 5, 'ArrowDown')).toBe(-1)
    expect(findCardInDirection(cards, 1, 'Enter')).toBe(-1)
    expect(findCardInDirection(cards, -1, 'ArrowDown')).toBe(-1)
  })
})
