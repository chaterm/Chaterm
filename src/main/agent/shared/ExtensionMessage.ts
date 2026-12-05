//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

import { ApiConfiguration } from './api'
import { AutoApprovalSettings } from './AutoApprovalSettings'
import { ChatSettings } from './ChatSettings'
import type { Host } from './WebviewMessage'
export interface ExtensionMessage {
  type:
    | 'state'
    | 'partialMessage'
    | 'commandGenerationResponse'
    | 'explainCommandResponse'
    | 'todoUpdated'
    | 'taskTitleUpdated'
    | 'taskFavoriteUpdated'
    | 'taskDeleted'
    | 'mcpServersUpdate'
    | 'notification'
    | 'userMessageInjected'

  text?: string
  state?: ExtensionState
  partialMessage?: ChatermMessage
  error?: string
  // For command generation response
  command?: string
  tabId?: string
  // For userMessageInjected: id of the renderer queue item the main process has consumed
  queuedMessageId?: string
  // For explain command response
  explanation?: string
  commandMessageId?: string
  // For todo updates
  todos?: unknown[]
  sessionId?: string
  taskId?: string
  changeType?: 'created' | 'updated' | 'completed' | 'progress'
  triggerReason?: 'agent_update' | 'user_request' | 'auto_progress'
  // For task title/favorite updates
  title?: string
  favorite?: boolean
  // For MCP servers update
  mcpServers?: any[]
  // For notifications
  notification?: {
    type: 'info' | 'success' | 'warning' | 'error'
    title?: string
    description: string
    duration?: number
  }
}

export type Platform = 'aix' | 'darwin' | 'freebsd' | 'linux' | 'openbsd' | 'sunos' | 'win32' | 'unknown'

export const DEFAULT_PLATFORM = 'unknown'

export interface ExtensionState {
  isNewUser: boolean
  apiConfiguration?: ApiConfiguration
  autoApprovalSettings: AutoApprovalSettings
  chatSettings: ChatSettings
  checkpointTrackerErrorMessage?: string
  chatermMessages: ChatermMessage[]
  customInstructions?: string
  mcpMarketplaceEnabled?: boolean
  platform: Platform
  shouldShowAnnouncement: boolean
  shellIntegrationTimeout: number
  userInfo?: {
    displayName: string | null
    email: string | null
    photoURL: string | null
  }
  version: string
}

export interface ChatermMessage {
  ts: number
  type: 'ask' | 'say'
  ask?: ChatermAsk
  say?: ChatermSay
  text?: string
  contentParts?: import('./WebviewMessage').ContentPart[]
  reasoning?: string
  images?: string[]
  partial?: boolean
  lastCheckpointHash?: string
  isCheckpointCheckedOut?: boolean
  isOperationOutsideWorkspace?: boolean
  conversationHistoryIndex?: number
  conversationHistoryDeletedRange?: [number, number]
  mcpToolCall?: ChatermAskMcpToolCall
  // Multi-host execution identification
  hostId?: string
  hostName?: string
  colorTag?: string
  hosts?: Host[]
  // Command execution time, set when a command_output message is finalized
  commandDurationMs?: number
}

export interface ChatermMessagesPage {
  messages: ChatermMessage[]
  nextCursor: number | null
  hasMore: boolean
}

// Shared host info payload for multi-host display
export interface HostInfo {
  hostId?: string
  hostName?: string
  colorTag?: string
}

export interface KbSearchProgress {
  phase: 'embedding' | 'retrieving' | 'reranking' | 'completed' | 'failed'
  startedAt?: number
  elapsedMs: number
  candidateCount?: number
  resultCount?: number
  rerankerType?: 'dedicated' | 'llm'
  embeddingMs?: number
  retrievalMs?: number
  rerankMs?: number
  embeddingFallback?: boolean
  rerankFallback?: boolean
}

export type ChatermAsk =
  | 'followup'
  | 'command'
  | 'db_sql_approval'
  | 'command_output'
  | 'completion_result'
  | 'tool'
  | 'api_req_failed'
  | 'ssh_con_failed'
  | 'resume_task'
  | 'mistake_limit_reached'
  | 'auto_approval_max_req_reached'
  | 'condense'
  | 'report_bug'
  | 'mcp_tool_call'

export type ChatermSay =
  | 'task'
  | 'error'
  | 'api_req_started'
  | 'api_req_finished'
  | 'text'
  | 'reasoning'
  | 'completion_result'
  | 'user_feedback'
  | 'user_feedback_diff'
  | 'api_req_retried'
  | 'command'
  | 'command_output'
  | 'command_blocked'
  | 'tool'
  | 'mcp_tool_call'
  | 'shell_integration_warning'
  | 'diff_error'
  | 'deleted_api_reqs'
  | 'checkpoint_created'
  | 'sshInfo'
  | 'search_result'
  | 'knowledge_summary'
  | 'skill_summary'
  | 'skill_activated'
  | 'context_truncated'
  | 'file_changed'
  | 'db_query_result'
  | 'kb_search_progress'

export interface ChatermSayTool {
  tool: 'readFile' | 'listFilesTopLevel' | 'listFilesRecursive' | 'searchFiles'
  path?: string
  diff?: string
  content?: string
  regex?: string
  filePattern?: string
  operationIsLocatedInWorkspace?: boolean
}

export interface ChatermAskQuestion {
  title?: string
  question: string
  options?: string[]
  selected?: string
  skipped?: boolean
}

export interface ChatermAskMcpToolCall {
  serverName: string
  toolName: string
  arguments: Record<string, unknown>
}

export interface ChatermAskNewTask {
  context: string
}

export interface ChatermApiReqInfo {
  request?: string
  tokensIn?: number
  tokensOut?: number
  cacheWrites?: number
  cacheReads?: number
  cost?: number
  contextWindow?: number
  cancelReason?: ChatermApiReqCancelReason
  streamingFailedMessage?: string
  retryStatus?: {
    attempt: number
    maxAttempts: number
    delaySec: number
    errorSnippet?: string
  }
}

export type ChatermApiReqCancelReason = 'streaming_failed' | 'user_cancelled' | 'retries_exhausted'

export const COMPLETION_RESULT_CHANGES_FLAG = 'HAS_CHANGES'

// Payload of a `file_changed` say message: one write_to_file edit shown in the Changes view.
export interface FileChangeInfo {
  path: string
  host?: string // set for remote hosts
  isNew: boolean
  added?: number // omitted when the previous content is unknown or the file is too large
  removed?: number
  diff?: string // unified diff hunks
}
