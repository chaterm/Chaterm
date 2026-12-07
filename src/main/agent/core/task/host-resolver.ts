// Copyright (c) 2025-present, chaterm.ai  All rights reserved.
// This source code is licensed under the GPL-3.0

// Resolves the `ip` a tool call names against the assets Chaterm manages, for hosts the
// user did not @-select.

import type { Host } from '@shared/WebviewMessage'
import type { McpTarget } from '../../../../shared/external-mcp'

export const LIST_HOSTS_DEFAULT_LIMIT = 50
export const LIST_HOSTS_MAX_LIMIT = 200

/** The named host cannot be mapped to exactly one managed asset. Not a connection failure. */
export class HostResolutionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HostResolutionError'
  }
}

/** A managed asset plus the SSH account it logs in with, when that is known. */
export type ManagedTarget = McpTarget & { username?: string }

/** Whether another entry of `items` has the same address, so the address alone does not identify `item`. */
export function sharesAddress<T extends { host: string }>(item: T, items: T[]): boolean {
  return items.filter((other) => other.host === item.host).length > 1
}

/** Split `user@host` into its parts; a bare address has no username. */
export function splitUserHost(value: string): { username?: string; address: string } {
  const at = value.lastIndexOf('@')
  return at > 0 ? { username: value.slice(0, at), address: value.slice(at + 1) } : { address: value }
}

/**
 * The value the model passes as `ip` for a selected host: the bare address, or `user@host` when
 * several selected hosts share the address and the account tells this one apart.
 */
export function hostLabel(host: Host, hosts: Host[]): string {
  const sameAddress = hosts.filter((other) => other.host === host.host)
  const isDistinctAccount = !!host.username && sameAddress.filter((other) => other.username === host.username).length === 1
  return sameAddress.length > 1 && isDistinctAccount ? `${host.username}@${host.host}` : host.host
}

/** Pick the selected host that `ip` names, either by its label or by an address only one host uses. */
export function pickSelectedHost(ip: string, hosts: Host[]): Host | undefined {
  const byLabel = hosts.find((host) => hostLabel(host, hosts) === ip)
  if (byLabel) return byLabel
  const sameAddress = hosts.filter((host) => host.host === ip)
  if (sameAddress.length > 0) {
    throw new HostResolutionError(
      `Host "${ip}" is selected with several accounts. Pass one of these as ip: ${sameAddress.map((host) => hostLabel(host, hosts)).join(', ')}.`
    )
  }
  const { username, address } = splitUserHost(ip)
  return username ? hosts.find((host) => host.host === address && host.username === username) : undefined
}

const describeTarget = (target: ManagedTarget): string =>
  `${target.name} (${target.username ? `user: ${target.username}, ` : ''}port ${target.port}${target.group ? `, group: ${target.group}` : ''})`

/** Pick the single managed asset whose address is `host`. */
export function pickManagedTarget(host: string, targets: ManagedTarget[]): ManagedTarget {
  if (targets.length === 0) {
    throw new HostResolutionError(
      `Host "${host}" is not selected in this conversation and is not a host managed by Chaterm. Use list_hosts to find a managed host.`
    )
  }
  if (targets.length > 1) {
    throw new HostResolutionError(
      `Host "${host}" matches ${targets.length} managed hosts (${targets.map(describeTarget).join('; ')}). Pass user@host as ip when the users differ, otherwise ask the user to select the intended one with @host.`
    )
  }
  return targets[0]
}

export function targetToHost(target: ManagedTarget): Host {
  return { host: target.host, uuid: target.target_id, connection: target.connection_type, username: target.username }
}

/** Clamp a model-supplied numeric argument; non-numeric input falls back to `fallback`. */
export function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value = Number.parseInt(raw ?? '', 10)
  if (Number.isNaN(value)) return fallback
  return Math.min(Math.max(value, min), max)
}

/** Compact listing for the model. `host` is the value to pass as `ip` to other tools. */
export function formatManagedHosts(targets: ManagedTarget[], limit: number, offset: number): string {
  if (targets.length === 0) {
    return offset > 0 ? 'No more managed hosts.' : 'No managed hosts found.'
  }
  const lines = targets.map(
    (t) =>
      `- host: ${t.username ? `${t.username}@` : ''}${t.host} | name: ${t.name} | port: ${t.port} | type: ${t.connection_type}${t.group ? ` | group: ${t.group}` : ''}`
  )
  const more = targets.length === limit ? `\nResults may continue; call list_hosts again with offset ${offset + limit}.` : ''
  return `Managed hosts (use the host value as ip in other tools):\n${lines.join('\n')}${more}`
}
