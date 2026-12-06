import type { ContentPart, ContextRefs, Host } from '@shared/WebviewMessage'

export type { Host }

export interface MessageContent {
  title?: string
  question: string
  options?: string[]
  // The user may pick several options; the answer then holds one chosen option per line
  multiSelect?: boolean
  selected?: string
  type?: string
  content?: string
  partial?: boolean
}

export interface McpToolCallInfo {
  serverName: string
  toolName: string
  arguments: Record<string, unknown>
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string | MessageContent
  contentParts?: ContentPart[]
  contextRefs?: ContextRefs
  type?: string
  ask?: string
  say?: string
  action?: 'approved' | 'rejected'
  ts?: number
  selectedOption?: string
  skipped?: boolean
  partial?: boolean
  actioned?: boolean
  // Todo related properties
  hasTodoUpdate?: boolean
  relatedTodos?: any[]
  // Command execution tracking
  executedCommand?: string
  // MCP tool call info
  mcpToolCall?: McpToolCallInfo
  // Multi-host execution identification
  hostId?: string
  hostName?: string
  colorTag?: string
  hosts?: Host[]
  // Command execution time, set when a command_output message is finalized
  commandDurationMs?: number
  // AI explanation for command (inline, not in history)
  explanation?: string
}

export interface AssetInfo {
  uuid: string
  title: string
  ip: string
  organizationId: string
  type?: string
  outputContext?: string
  tabSessionId?: string
  connection?: string
  assetType?: string
}

export interface HistoryItem {
  id: string
  chatTitle: string
  chatContent: ChatMessage[]
  isEditing?: boolean
  editingTitle?: string
  isFavorite?: boolean
  ts?: number
  /**
   * DB-AI workspace metadata (optional). Populated for Tasks that were
   * started in the Database workspace so the history list can render a
   * badge (docs/db-ai-aitab-mount-decision.md Q6). Absent for classic
   * server-workspace Tasks — the badge is simply not rendered in that
   * case.
   */
  workspace?: 'server' | 'database'
  dbContext?: {
    assetId?: string
    dbType?: 'mysql' | 'postgresql' | 'sqlite' | 'oracle'
    databaseName?: string
    schemaName?: string
    assetName?: string
  }
  /** 'scheduled' when the chat was started by a scheduled task run. */
  source?: 'manual' | 'scheduled'
  scheduledTaskId?: string
  scheduledTaskName?: string
}

export interface TaskListItem {
  id: string
  title: string | null
  favorite: boolean
  createdAt: number
  updatedAt: number
  workspace?: 'server' | 'database'
  dbContext?: {
    assetId?: string
    dbType?: 'mysql' | 'postgresql' | 'sqlite' | 'oracle'
    databaseName?: string
    schemaName?: string
    assetName?: string
  }
  /** 'scheduled' when the chat was started by a scheduled task run. */
  source?: 'manual' | 'scheduled'
  scheduledTaskId?: string
  scheduledTaskName?: string
}

export interface ModelOption {
  label: string
  value: string
}

// Tree structure types for host list
// 'bastion' represents all bastion host types (JumpServer, Qizhi, etc.)
// 'group' holds its hosts as children: the favorites, a personal asset group (t_assets.group_name),
// a custom folder of bastion assets or a Qizhi asset category
export type HostItemType = 'personal' | 'bastion' | 'bastion_child' | 'group'

// Helper function to check if type is a bastion host parent node
export function isBastionHostType(type: string | undefined): boolean {
  return type === 'bastion'
}

// A parent row that holds hosts: a bastion host or a 'group'
export function isHostGroupType(type: string | undefined): boolean {
  return type === 'bastion' || type === 'group'
}

export interface TreeHostOption {
  key: string
  label: string
  title?: string
  type: HostItemType
  selectable: boolean
  uuid: string
  connection: string
  organizationUuid?: string
  assetType?: string
  // Asset group of a personal host; empty when it has none
  groupName?: string
  children?: TreeHostOption[]
  expanded?: boolean
}

export interface GetUserHostsResponse {
  data: {
    personal: TreeHostOption[]
    jumpservers: TreeHostOption[]
    // Favorite hosts of both workspaces
    favorites?: TreeHostOption[]
    // Custom folders and Qizhi asset categories of bastion assets, each with its hosts as children
    folders?: TreeHostOption[]
  }
  total: number
  hasMore: boolean
}

export interface HostOption {
  label: string
  value: string
  key: string
  uuid: string
  connect: string
  title?: string
  isLocalHost?: boolean
  type: HostItemType
  selectable: boolean
  organizationUuid?: string
  assetType?: string
  children?: TreeHostOption[]
  expanded?: boolean
  level: number
  childrenCount?: number
}

// Menu level for context popup
export type ContextMenuLevel = 'main' | 'hosts' | 'docs' | 'chats' | 'skills'

// Knowledge base document option
export interface DocOption {
  name: string
  absPath: string
  relPath?: string
  type: 'file' | 'dir'
}

// Past chat option
export interface ChatOption {
  id: string
  title: string
  ts: number
}

// Skill option for @ mention
export interface SkillOption {
  name: string
  description: string
  path: string
  enabled: boolean
}
