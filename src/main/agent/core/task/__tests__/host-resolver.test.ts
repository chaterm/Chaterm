import { describe, expect, it } from 'vitest'
import type { McpTarget } from '../../../../../shared/external-mcp'
import type { Host } from '@shared/WebviewMessage'
import {
  HostResolutionError,
  formatManagedHosts,
  hostLabel,
  parseBoundedInt,
  pickManagedTarget,
  pickSelectedHost,
  sharesAddress,
  splitUserHost,
  targetToHost
} from '../host-resolver'

const target = (overrides: Partial<McpTarget & { username?: string }> = {}): McpTarget & { username?: string } => ({
  target_id: 't1',
  name: 'api',
  host: '10.0.0.1',
  port: 22,
  connection_type: 'ssh',
  group: null,
  ...overrides
})

const selected = (uuid: string, username?: string, host = '10.0.0.1'): Host => ({ host, uuid, connection: 'ssh', username })

describe('sharesAddress', () => {
  it('is true only when another entry uses the same address', () => {
    const hosts = [selected('a'), selected('b'), selected('c', undefined, '10.0.0.2')]
    expect(sharesAddress(hosts[0], hosts)).toBe(true)
    expect(sharesAddress(hosts[2], hosts)).toBe(false)
  })
})

describe('splitUserHost', () => {
  it('splits user@host and leaves a bare address alone', () => {
    expect(splitUserHost('alice@10.0.0.1')).toEqual({ username: 'alice', address: '10.0.0.1' })
    expect(splitUserHost('10.0.0.1')).toEqual({ address: '10.0.0.1' })
    expect(splitUserHost('@10.0.0.1')).toEqual({ address: '@10.0.0.1' })
  })
})

describe('hostLabel', () => {
  it('uses the bare address for a host that is alone on it', () => {
    const hosts = [selected('a', 'alice'), selected('b', 'bob', '10.0.0.2')]
    expect(hosts.map((h) => hostLabel(h, hosts))).toEqual(['10.0.0.1', '10.0.0.2'])
  })

  it('uses user@host for accounts sharing an address', () => {
    const hosts = [selected('a', 'alice'), selected('b', 'bob')]
    expect(hosts.map((h) => hostLabel(h, hosts))).toEqual(['alice@10.0.0.1', 'bob@10.0.0.1'])
  })

  it('keeps the bare address when the account is unknown or not distinct', () => {
    const hosts = [selected('a', 'alice'), selected('b'), selected('c', 'bob'), selected('d', 'bob')]
    expect(hosts.map((h) => hostLabel(h, hosts))).toEqual(['alice@10.0.0.1', '10.0.0.1', '10.0.0.1', '10.0.0.1'])
  })
})

describe('pickSelectedHost', () => {
  const alice = selected('a', 'alice')
  const bob = selected('b', 'bob')
  const other = selected('c', 'carol', '10.0.0.2')
  const hosts = [alice, bob, other]

  it('picks the account that user@host names', () => {
    expect(pickSelectedHost('bob@10.0.0.1', hosts)).toBe(bob)
    expect(pickSelectedHost('10.0.0.2', hosts)).toBe(other)
  })

  it('rejects a bare address that several accounts share, listing them', () => {
    expect(() => pickSelectedHost('10.0.0.1', hosts)).toThrow(HostResolutionError)
    expect(() => pickSelectedHost('10.0.0.1', hosts)).toThrow(/Pass one of these as ip: alice@10\.0\.0\.1, bob@10\.0\.0\.1\./)
  })

  it('accepts user@host for a host that is alone on its address, only when the account matches', () => {
    expect(pickSelectedHost('carol@10.0.0.2', hosts)).toBe(other)
    expect(pickSelectedHost('root@10.0.0.2', hosts)).toBeUndefined()
  })

  it('returns nothing for a host that is not selected', () => {
    expect(pickSelectedHost('10.0.0.9', hosts)).toBeUndefined()
  })
})

describe('pickManagedTarget', () => {
  it('returns the only match', () => {
    const only = target()
    expect(pickManagedTarget('10.0.0.1', [only])).toBe(only)
  })

  it('rejects a host that is not managed', () => {
    expect(() => pickManagedTarget('10.9.9.9', [])).toThrow(HostResolutionError)
    expect(() => pickManagedTarget('10.9.9.9', [])).toThrow(/not a host managed by Chaterm/)
  })

  it('lists the candidates when several managed hosts share the address', () => {
    const candidates = [target({ target_id: 'a', name: 'api-via-a', group: 'bastion-a' }), target({ target_id: 'b', name: 'api-via-b' })]
    expect(() => pickManagedTarget('10.0.0.1', candidates)).toThrow(HostResolutionError)
    expect(() => pickManagedTarget('10.0.0.1', candidates)).toThrow(
      /matches 2 managed hosts \(api-via-a \(port 22, group: bastion-a\); api-via-b \(port 22\)\)/
    )
  })
})

describe('pickManagedTarget with accounts', () => {
  it('names the account of each candidate', () => {
    const candidates = [target({ target_id: 'a', username: 'alice' }), target({ target_id: 'b', username: 'bob' })]
    expect(() => pickManagedTarget('10.0.0.1', candidates)).toThrow(/api \(user: alice, port 22\); api \(user: bob, port 22\)/)
  })
})

describe('targetToHost', () => {
  it('carries the account of the managed target', () => {
    expect(targetToHost(target({ username: 'alice' }))).toMatchObject({ uuid: 't1', username: 'alice' })
  })

  it('maps a managed target to the Host the task connects with', () => {
    expect(targetToHost(target({ target_id: 'u1', host: '10.0.0.2', connection_type: 'jumpserver' }))).toEqual({
      host: '10.0.0.2',
      uuid: 'u1',
      connection: 'jumpserver'
    })
  })
})

describe('parseBoundedInt', () => {
  it('falls back for missing or non-numeric input', () => {
    expect(parseBoundedInt(undefined, 50, 1, 200)).toBe(50)
    expect(parseBoundedInt('abc', 50, 1, 200)).toBe(50)
  })

  it('clamps to the range', () => {
    expect(parseBoundedInt('0', 50, 1, 200)).toBe(1)
    expect(parseBoundedInt('999', 50, 1, 200)).toBe(200)
    expect(parseBoundedInt('25', 50, 1, 200)).toBe(25)
  })
})

describe('formatManagedHosts', () => {
  it('reports an empty first page and an exhausted later page differently', () => {
    expect(formatManagedHosts([], 50, 0)).toBe('No managed hosts found.')
    expect(formatManagedHosts([], 50, 50)).toBe('No more managed hosts.')
  })

  it('lists each host with its group when present', () => {
    const text = formatManagedHosts(
      [target(), target({ host: '10.0.0.2', name: 'db', port: 2222, connection_type: 'jumpserver', group: 'prod' })],
      50,
      0
    )
    expect(text).toContain('- host: 10.0.0.1 | name: api | port: 22 | type: ssh\n')
    expect(text).toContain('- host: 10.0.0.2 | name: db | port: 2222 | type: jumpserver | group: prod')
    expect(text).not.toContain('target_id')
    expect(text).not.toContain('Results may continue')
  })

  it('lists a host as user@host when its account is known', () => {
    const text = formatManagedHosts([target({ username: 'alice' }), target({ username: 'bob' })], 50, 0)
    expect(text).toContain('- host: alice@10.0.0.1 | name: api')
    expect(text).toContain('- host: bob@10.0.0.1 | name: api')
  })

  it('points to the next offset when the page is full', () => {
    const text = formatManagedHosts([target(), target({ host: '10.0.0.2' })], 2, 4)
    expect(text).toContain('call list_hosts again with offset 6')
  })
})
