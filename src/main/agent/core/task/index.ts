//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

import { Anthropic } from '@anthropic-ai/sdk'
import cloneDeep from 'clone-deep'
import os from 'os'
import { randomUUID } from 'crypto'
import { setTimeout as setTimeoutPromise } from 'timers/promises'
import path from 'path'
import { createReadStream } from 'fs'
import * as fs from 'fs/promises'
import * as readline from 'node:readline/promises'
import { telemetryService } from '@services/telemetry/TelemetryService'
import { mark } from '@perf'
import pWaitFor from 'p-wait-for'
import { serializeError } from 'serialize-error'
import { ApiHandler, buildApiHandler } from '@api/index'
import { ApiStream, ApiStreamUsageChunk, ApiStreamReasoningChunk, ApiStreamTextChunk, ApiStreamFinishReason } from '@api/transform/stream'
import { isAuthenticationError, isContextWindowExceededError, isTransientApiError } from '@api/retry'
import { decodeNativeParamsInText } from '@shared/native-tools'
import { formatContentBlockToMarkdown } from '@integrations/misc/export-markdown'
import { showSystemNotification } from '@integrations/notifications'
import { notifyChannels, toCodeBlock } from '@integrations/notifications/webhook'
import { ApiConfiguration, ApiProvider, chatRunOptionsKey } from '@shared/api'
import { findLast, findLastIndex, parsePartialArrayString } from '@shared/array'
import { AutoApprovalSettings } from '@shared/AutoApprovalSettings'
import { combineApiRequests } from '@shared/combineApiRequests'
import { combineCommandSequences } from '@shared/combineCommandSequences'
import {
  ChatermApiReqCancelReason,
  ChatermApiReqInfo,
  ChatermAsk,
  ChatermAskQuestion,
  ChatermMessage,
  ChatermSay,
  COMPLETION_RESULT_CHANGES_FLAG,
  ExtensionMessage,
  HostInfo
} from '@shared/ExtensionMessage'
import type { FileChangeBackup, FileChangeInfo, FileChangeRevertError, KbSearchProgress, SubagentInfo } from '@shared/ExtensionMessage'
import { DEFAULT_LANGUAGE_SETTINGS, getKbSearchEnabledLabel } from '@shared/Languages'
import { ChatermAskResponse } from '@shared/WebviewMessage'
import { calculateApiCostAnthropic } from '@utils/cost'
import { TodoWriteTool, TodoWriteParams } from './todo-tools/todo_write_tool'
import { TodoReadTool, TodoReadParams } from './todo-tools/todo_read_tool'
import { Todo } from '../../shared/todo/TodoSchemas'
import { SmartTaskDetector, TODO_SYSTEM_MESSAGES } from './todo-tools/todo-prompts'
import { TodoContextTracker } from '../services/todo_context_tracker'
import { TodoToolCallTracker } from '../services/todo_tool_call_tracker'
import { globSearch } from '../../services/glob/list-files'
import { regexSearchMatches as localGrepSearch } from '../../services/grep/index'
import { buildRemoteGlobCommand, parseRemoteGlobOutput, buildRemoteGrepCommand, parseRemoteGrepOutput } from '../../services/search/remote'
import {
  broadcastAlternateScreenEntered,
  broadcastCommandActivity,
  broadcastInteractionClosed,
  broadcastInteractionNeeded,
  broadcastInteractionSuppressed,
  broadcastTuiDetected,
  generateCommandId
} from '../../services/interaction-detector/ipc-handlers'
import { InteractionDetector } from '../../services/interaction-detector'
import { BackgroundCommandRegistry, type BackgroundCommand } from './background-commands'
import { buildOffloadPreview, getOffloadDir, shouldOffload, writeToolOutput } from '../offload'
import { getUserDataPath } from '../../../config/edition'
import { getKnowledgeBaseRoot, getKbSearchManager } from '../../../services/knowledgebase'
import type { KbSearchResult } from '../../../services/knowledgebase/search/types'
import { resolveKbRerankRuntime } from '../../../services/knowledgebase/rerank'
import { webFetch } from '../../services/web-fetch'
import { RtkOutputFilterService } from '../../services/rtk-output-filter'

interface StreamMetrics {
  didReceiveUsageChunk?: boolean
  inputTokens: number
  outputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
  totalCost?: number
}

interface MessageUpdater {
  updateApiReqMsg: (cancelReason?: ChatermApiReqCancelReason, streamingFailedMessage?: string) => void
}

import {
  AssistantMessageContent,
  hasUsableAssistantContent,
  parseAssistantMessageV2,
  ToolParamName,
  ToolUseName,
  TextContent,
  ToolUse
} from '@core/assistant-message'
import { isToolAllowed, type TaskWorkspace } from './tool-registry'
import { DEFAULT_WORKSPACE, hasValidDbContext, normaliseWorkspace, type DbTaskContext } from './workspace'
import {
  runCountRows,
  runDescribeTable,
  runExecuteReadonlyQuery,
  runExecuteWriteQuery,
  preflightWriteSql,
  runExplainPlan,
  runInspectIndexes,
  runListDatabases,
  runListSchemas,
  runListTables,
  runSampleRows,
  runSuggestIndexes,
  type DbToolResult
} from './db-tools'
import { closeSessionsOwnedBy, openDbAiSession } from '../../../services/database-ai/db-session'
import type { DbAiActiveSession } from '../../../services/database-ai/types'
import { RemoteTerminalManager, ConnectionInfo, RemoteTerminalInfo, RemoteTerminalProcessResultPromise } from '../../integrations/remote-terminal'
import { LocalTerminalManager, LocalCommandProcess } from '../../integrations/local-terminal'
import { getK8sAgentManager } from '../../integrations/k8s'
import { createExperienceManager } from '../../services/experience'
import { createLlmCaller } from '../../services/interaction-detector/llm-caller'
import type { InteractionResult, SendInputResult } from '../../services/interaction-detector/types'
import { getFormatResponse } from '@core/prompts/responses'
import { addUserInstructions, selectSystemPrompt } from '@core/prompts/system'
import { getSwitchPromptByAssetType } from '@core/prompts/switch-prompts'
import { SLASH_COMMANDS, getCompactPrompt, getSummaryToDocPrompt, getSummaryToSkillPrompt } from '@core/prompts/slash-commands'
import { CommandSecurityManager } from '../security/CommandSecurityManager'
import { getContextWindowInfo } from '@core/context/context-management/context-window-utils'
import {
  backupLocalFile,
  buildFileChange,
  buildRemoteBackupCommand,
  buildRemoteChecksumCommand,
  buildRemoteReadCommand,
  buildRemoteRevertCommand,
  isRemoteBackup,
  parseRemoteBackupOutput,
  parseRemoteChecksumOutput,
  parseRemoteReadOutput,
  parseRemoteRevertOutput,
  revertLocalFile,
  type FileRevertOutcome
} from './file-change'
import { formatSubagentResults, parseSubagentSpecs, runSubagents, type SubagentLauncher, type SubagentSpec } from './subagents'
import { getReadOnlyCommandRefusal, prepareReadOnlyExecution, readOnlyKubectlArgs } from '@core/security/read-only-command'
import { ModelContextTracker } from '@core/context/context-tracking/ModelContextTracker'
import { ContextManager } from '@core/context/context-management/ContextManager'
import {
  getSavedApiConversationHistory,
  getChatermMessages,
  getTaskMetadata,
  saveApiConversationHistory,
  saveChatermMessages,
  saveTaskMetadata,
  touchTaskUpdatedAt,
  setTaskWorkspace
} from '@core/storage/disk'

import { getGlobalState, getUserConfig } from '@core/storage/state'
import { connectAssetInfo } from '../../../storage/database'
import {
  HostResolutionError,
  LIST_HOSTS_DEFAULT_LIMIT,
  LIST_HOSTS_MAX_LIMIT,
  type ManagedTarget,
  formatManagedHosts,
  hostLabel,
  parseBoundedInt,
  pickManagedTarget,
  pickSelectedHost,
  sharesAddress,
  splitUserHost,
  targetToHost
} from './host-resolver'
import { DEFAULT_RUN_TIMEOUT_MINUTES } from '@shared/scheduled-task'
import { validateScheduledTaskInput } from '@services/scheduler'
import { findWakeupConnectionInfoByHost } from '../../../ssh/agentHandle'
import { getMessages, formatMessage, Messages } from './messages'
import { decodeHtmlEntities } from '@utils/decodeHtmlEntities'
import { redactUrlCredentials } from '@utils/string'
import { classifyAgentCommand, enterpriseUsageStatsService } from '../../../services/enterpriseUsageStatsService'
import { McpHub } from '@services/mcp/McpHub'
import { canAutoExecuteCommand } from '../security/command-policy'
import { SkillsManager } from '@services/skills'
import { ChatermDatabaseService } from '../../../storage/db/chaterm.service'
import { extractMcpImageParts, type McpTool } from '@shared/mcp'

import type { ContentPart, ContextDocRef, ContextPastChatRef, ContextRefs, Host, ToolResultPayload } from '@shared/WebviewMessage'
import type { ToolResult } from '@shared/ToolResult'
import { ExternalAssetCache } from '../../../plugin/pluginIpc'
import type { InteractionType } from '../../services/interaction-detector/types'
const logger = createLogger('agent')

/**
 * Set on a task started by the scheduler, where nobody is present to answer approval prompts.
 * The task then decides every prompt itself instead of waiting for the user.
 */
export interface UnattendedRunHandler {
  // False: only commands that pass the read-only check run; everything else is refused.
  allowWrites: boolean
  onBlockedCommand(command: string): void
  // `result` is the report the agent finished with; set on success only.
  onFinished(outcome: { status: 'success' | 'failed'; error?: string; result?: string }): void
}

// How many times a stream that failed part way is requested again.
const MAX_STREAM_RETRIES = 3
// How many turns in a row may be repeated with a "be concise" hint after hitting the output token limit.
const MAX_OUTPUT_LIMIT_RETRIES = 2
// How many identical tool calls in a row are allowed before the user is asked.
const MAX_IDENTICAL_TOOL_CALLS = 5
const MAX_EMPTY_RESPONSE_RETRIES = 2
// A completion result over this many bytes (about 500 CJK characters) is shortened by the model before it goes to the notification channels.
const COMPLETION_NOTIFICATION_MAX_BYTES = 1500
// A command to approve is cut off after this many bytes in the notification channels.
const APPROVAL_NOTIFICATION_MAX_BYTES = 1500
const FORCE_KILL_GRACE_MS = 1500

type ToolResponse = string | Array<Anthropic.TextBlockParam | Anthropic.ImageBlockParam>
type UserContent = Array<Anthropic.ContentBlockParam>

/**
 * Check if a tool allows partial block execution
 */
function isAllowPartialTool(toolName: string): boolean {
  return toolName === 'summarize_to_knowledge' || toolName === 'summarize_to_skill' || toolName === 'attempt_completion'
}
export interface CommandContext {
  /** Command identifier */
  commandId: string
  /** Task ID this command belongs to */
  taskId: string
  /** Function to send input to the command */
  sendInput: (input: string) => Promise<import('../../services/interaction-detector/types').SendInputResult>
  /** Function to cancel the command and report whether Ctrl+C was written */
  cancel?: () => Promise<SendInputResult> | SendInputResult
  /** Function to force terminate the process and resolve/reject its Promise */
  forceTerminate?: () => void
  /** Function to stop waiting for the command and let it keep running; absent when unsupported */
  background?: () => SendInputResult
  /** Function called when interaction is dismissed */
  onDismiss?: () => void
  /** Function called when interaction is suppressed */
  onSuppress?: () => void
  /** Function called when interaction detection is resumed */
  onUnsuppress?: () => void
  /** Function called to resume detection after user input */
  onResume?: () => void
  /** Function called after successful input to clear prompt buffers */
  onInteractionSubmitted?: (interactionType: InteractionType) => void
}

export class Task {
  // ============================================================================
  // Static members for active command context management
  // ============================================================================

  /**
   * Global registry of active command contexts, keyed by commandId
   * Used by IPC handlers to route interaction responses to the correct command
   */
  private static activeTasks = new Map<string, CommandContext>()

  /**
   * Register a command context for interaction handling
   */
  static registerCommandContext(context: CommandContext): void {
    Task.activeTasks.set(context.commandId, context)
    logger.debug('Registered command context', {
      event: 'agent.task.command_context.register',
      commandId: context.commandId,
      taskId: context.taskId
    })
  }

  /**
   * Unregister a command context
   */
  static unregisterCommandContext(commandId: string): void {
    Task.activeTasks.delete(commandId)
    logger.debug('Unregistered command context', {
      event: 'agent.task.command_context.unregister',
      commandId
    })
  }

  /**
   * Get a command context by ID
   */
  static getCommandContext(commandId: string): CommandContext | undefined {
    return Task.activeTasks.get(commandId)
  }

  /**
   * Clear all command contexts for a specific task
   */
  static clearCommandContextsForTask(taskId: string): void {
    logger.debug('Clearing command contexts for task', {
      event: 'agent.task.command_context.clear.start',
      taskId,
      activeCount: Task.activeTasks.size
    })
    let clearedCount = 0
    for (const [commandId, context] of Task.activeTasks.entries()) {
      if (context.taskId === taskId) {
        // Send Ctrl+C to cancel the command
        if (context.cancel) {
          const result = context.cancel()
          if (result instanceof Promise) {
            result.catch((e) => logger.warn('[Task] Cancel failed', { error: e }))
          }
        }
        // Force terminate the process to unblock awaiting code
        if (context.forceTerminate) {
          context.forceTerminate()
        }
        // Broadcast interaction closed event to notify renderer process to close UI
        broadcastInteractionClosed(commandId)
        // Remove from registry
        Task.activeTasks.delete(commandId)
        clearedCount++
      }
    }
    logger.debug('Cleared command contexts for task', {
      event: 'agent.task.command_context.clear.complete',
      taskId,
      clearedCount,
      remainingCount: Task.activeTasks.size
    })
  }

  // ============================================================================
  // Instance members
  // ============================================================================

  private postStateToWebview: () => Promise<void>
  private postMessageToWebview: (message: ExtensionMessage) => Promise<void>
  private reinitExistingTaskFromId: (taskId: string) => Promise<void>
  mcpHub: McpHub
  skillsManager?: SkillsManager

  readonly taskId: string
  hosts: Host[]
  /**
   * Workspace this task is executing in. Defaults to `'server'` for every
   * existing code path; only DB-AI ChatBot entrypoints set `'database'`.
   * Read by the tool dispatcher as the final workspace-visibility safety
   * boundary (see `handleToolUse()` below).
   */
  workspace: TaskWorkspace
  /**
   * DB-AI connection context bound to the task when `workspace === 'database'`.
   * Always `undefined` for server workspace; populated from metadata on
   * resume and from Controller.initTask input on new-task paths.
   */
  dbContext?: DbTaskContext
  /**
   * Lazily-created DB-AI independent session, owned by this task. Created on
   * first DB-tool invocation in `workspace === 'database'`; released in
   * `abortTask()` via `closeSessionsOwnedBy({ type: 'task', taskId })`.
   * Never touched in `workspace === 'server'` tasks.
   */
  private dbAiSession?: DbAiActiveSession
  chatTitle?: string // Store the LLM-generated chat title
  api: ApiHandler
  /** Chat run options (reasoning effort, fast mode) the current api handler was built with. */
  apiRunOptionsKey: string
  private apiProviderId?: ApiProvider | string
  contextManager: ContextManager
  private responseFormatter: ReturnType<typeof getFormatResponse>
  private remoteTerminalManager: RemoteTerminalManager
  private localTerminalManager: LocalTerminalManager
  private rtkOutputFilterService: RtkOutputFilterService
  customInstructions?: string
  autoApprovalSettings: AutoApprovalSettings
  // Set by the scheduler right after construction; undefined for interactive tasks.
  unattendedRun?: UnattendedRunHandler
  // Set by the controller. Lets spawn_agents run other tasks as subagents of this one.
  subagentLauncher?: SubagentLauncher
  private cancelSubagents?: () => void
  apiConversationHistory: Anthropic.MessageParam[] = []
  chatermMessages: ChatermMessage[] = []
  private commandSecurityManager: CommandSecurityManager
  private askResponsePayload?: {
    response: ChatermAskResponse
    text?: string
    contentParts?: ContentPart[]
    toolResult?: ToolResultPayload
  }
  private nextUserInputContentParts?: ContentPart[]
  // Messages the user chose to send immediately while the agent is running.
  // They are merged into the next LLM request, or answer a pending completion ask.
  private pendingInjectedMessages: { id: string; text: string; contentParts?: ContentPart[] }[] = []
  private isAwaitingCompletionAsk = false
  private lastMessageTs?: number
  private consecutiveMistakeCount: number = 0
  private abort: boolean = false
  didFinishAbortingStream = false
  abandoned = false
  private gracefulCancel: boolean = false
  checkpointTrackerErrorMessage?: string
  conversationHistoryDeletedRange?: [number, number]
  isInitialized = false
  /** Resolves once the DB rewrite (if any) in resumeTaskFromHistory is complete. */
  readonly dbReady: Promise<void>
  private resolveDbReady!: () => void
  summarizeUpToTs?: number // Limit conversation history for current API request only

  // Metadata tracking
  private modelContextTracker: ModelContextTracker

  // Add system information cache
  private hostSystemInfoCache: Map<
    string,
    {
      osVersion: string
      defaultShell: string
      homeDir: string
      hostName: string
      userName: string
    }
  > = new Map()

  // Host color cache for consistent multi-host display
  private hostColorMap: Map<string, string> = new Map()

  // SSH connection status tracking - tracks all connected hosts in this session
  private connectedHosts: Set<string> = new Set()

  // Session-level flag for auto-approving read-only commands after first user confirmation
  // Once user approves a read-only command (requires_approval=false), subsequent read-only commands
  // in this session will be auto-approved to reduce user interaction
  private readOnlyCommandsAutoApproved: boolean = false

  // Interactive command input handling
  private currentRunningProcess:
    | (LocalCommandProcess & { sendInput?: (input: string) => Promise<import('../../services/interaction-detector/types').SendInputResult> })
    | RemoteTerminalProcessResultPromise
    | null = null

  // Commands the user moved to the background; they end when the task is stopped or closed
  private backgroundCommands = new BackgroundCommandRegistry(() => {
    void this.postMessageToWebview({ type: 'backgroundCommandsUpdated', backgroundCommands: this.backgroundCommands.list() })
  })

  // streaming
  isWaitingForFirstChunk = false
  isStreaming = false

  private currentStreamingContentIndex = 0
  private assistantMessageContent: AssistantMessageContent[] = []
  private presentAssistantMessageLocked = false
  private presentAssistantMessageHasPendingUpdates = false
  private userMessageContent: (Anthropic.TextBlockParam | Anthropic.ImageBlockParam)[] = []
  private userMessageContentReady = false
  // Structured tool results produced during the last assistant turn.
  // These are flushed into apiConversationHistory as dedicated tool_result
  // messages before the next API request is prepared.
  private pendingToolResults: ToolResult[] = []
  // Chat mode of the previous API request, used to tell the model when the user switches mode mid-conversation.
  private lastRequestMode?: string
  private didRejectTool = false
  private didAlreadyUseTool = false
  // Set by the provider when the last stream ended early (output token limit or content filter).
  private streamFinishReason: ApiStreamFinishReason | undefined
  // The current turn hit the output token limit and is being repeated instead of presented as a final answer.
  private outputTruncated = false
  private consecutiveTruncatedTurns = 0
  private didRetryContextOverflow = false
  private lastToolCallSignature: string | undefined
  private identicalToolCallCount = 0
  private didCompleteReadingStream = false
  private experienceExtractionQueue: Promise<void> = Promise.resolve()
  // private didAutomaticallyRetryFailedApiRequest = false
  private messages: Messages = getMessages(DEFAULT_LANGUAGE_SETTINGS)

  private setNextUserInputContentParts(parts?: ContentPart[]): void {
    this.nextUserInputContentParts = parts && parts.length > 0 ? parts : undefined
  }

  private consumeNextUserInputContentParts(): ContentPart[] | undefined {
    const parts = this.nextUserInputContentParts
    this.nextUserInputContentParts = undefined
    return parts
  }

  private buildContextRefsFromContentParts(parts?: ContentPart[]): ContextRefs | undefined {
    if (!parts || parts.length === 0) return undefined

    const docs: ContextDocRef[] = []
    const pastChats: ContextPastChatRef[] = []

    for (const part of parts) {
      if (part.type !== 'chip') continue
      if (part.chipType === 'doc') {
        docs.push(part.ref)
      } else if (part.chipType === 'chat') {
        pastChats.push(part.ref)
      }
    }

    if (docs.length === 0 && pastChats.length === 0) return undefined
    return {
      ...(docs.length > 0 ? { docs } : {}),
      ...(pastChats.length > 0 ? { pastChats } : {})
    }
  }

  private async saveUserMessage(text: string, contentParts?: ContentPart[], say_type?: ChatermSay): Promise<void> {
    const sayTs = Date.now()
    this.lastMessageTs = sayTs
    await this.addToChatermMessages({
      ts: sayTs,
      type: 'say',
      say: say_type ?? 'user_feedback',
      text,
      contentParts,
      hosts: this.hosts
    })
    await touchTaskUpdatedAt(this.taskId) // user sent a message = real activity
  }

  /**
   * Process all content parts and build context blocks.
   * Handles: images, doc chips, chat chips, command chips .
   */
  private async processContentParts(userContent: UserContent, parts?: ContentPart[]): Promise<Anthropic.ContentBlockParam[]> {
    if (!parts || parts.length === 0) return []

    const blocks: Anthropic.ContentBlockParam[] = []

    // 1. Extract images from content parts
    const imageParts = parts.filter((p) => p.type === 'image')
    const MAX_IMAGES = 5
    for (const imgPart of imageParts.slice(0, MAX_IMAGES)) {
      if (imgPart.type === 'image') {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: imgPart.mediaType,
            data: imgPart.data
          }
        } as Anthropic.ImageBlockParam)
      }
    }

    // 2. Process command chips
    await this.processSlashCommands(userContent, parts)

    // 2.5. Process skill chips - activate skills and inject content
    const skillChips = parts.filter((p) => p.type === 'chip' && p.chipType === 'skill')
    const MAX_SKILLS = 5
    for (const chip of skillChips.slice(0, MAX_SKILLS)) {
      if (chip.type === 'chip' && chip.chipType === 'skill') {
        const skillName = chip.ref.skillName
        if (this.skillsManager) {
          const skill = this.skillsManager.getSkill(skillName)
          if (skill && skill.enabled) {
            let skillText = `# Skill Activated: ${skill.metadata.name}\n\n`
            skillText += `**Description:** ${skill.metadata.description}\n\n`
            skillText += `## Instructions\n\n`
            skillText += skill.content
            skillText += '\n\n'

            if (skill.resources && skill.resources.length > 0) {
              const resourcesWithContent = skill.resources.filter((r) => r.content)
              if (resourcesWithContent.length > 0) {
                skillText += `## Available Resources\n\n`
                for (const resource of resourcesWithContent) {
                  skillText += `### ${resource.name} (${resource.type})\n\n`
                  skillText += '```\n' + resource.content + '\n```\n\n'
                }
              }
            }

            blocks.push({ type: 'text', text: skillText })
            void enterpriseUsageStatsService.captureEvent({ eventType: 'skill_invoked', skillName: skill.metadata.name })
            await this.say('skill_activated', skill.metadata.name, false)
          }
        }
      }
    }

    // 3. Process chat context refs
    const refs = this.buildContextRefsFromContentParts(parts)
    const pastChats = refs?.pastChats ?? []

    const hasContextData = pastChats.length > 0
    if (!hasContextData) return blocks

    const MAX_PAST_CHATS = 2
    const MAX_PAST_CHAT_CHARS = 24000

    const chatLines: string[] = []
    const selectedChats = pastChats.slice(0, MAX_PAST_CHATS).sort((a, b) => a.taskId.localeCompare(b.taskId))
    for (const c of selectedChats) {
      try {
        const meta = await getTaskMetadata(c.taskId)
        const refWorkspace = normaliseWorkspace(meta.workspace)
        if (refWorkspace !== this.workspace) {
          logger.warn('Rejected past-chat reference across workspace boundary', {
            event: 'agent.context.workspace_mismatch',
            refTaskId: c.taskId,
            refWorkspace,
            currentWorkspace: this.workspace
          })
          continue
        }
        const history = await getSavedApiConversationHistory(c.taskId)
        const text = this.formatPastChatHistory(history, MAX_PAST_CHAT_CHARS)
        chatLines.push(`- PAST_CHAT: ${c.taskId}${c.title ? ` (${c.title})` : ''}`)
        chatLines.push(text)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        chatLines.push(`- PAST_CHAT_READ_ERROR: ${c.taskId}: ${msg}`)
      }
    }

    // 4. Build final context block (no <commands> tag - commands are expanded inline)
    const innerTags: string[] = []

    if (chatLines.length > 0) {
      innerTags.push(['<past-chats>', ...chatLines, '</past-chats>'].join('\n'))
    }

    if (innerTags.length > 0) {
      blocks.push({
        type: 'text',
        text: ['<context-prefetch>', ...innerTags, '</context-prefetch>'].join('\n')
      })
    }

    return blocks
  }

  private async readFile(
    absPath: string,
    maxBytes: number
  ): Promise<{ content: string; meta?: { mtimeMs: number; bytes: number; truncated: boolean } }> {
    if (!path.isAbsolute(absPath)) {
      throw new Error('Path must be absolute')
    }
    const stat = await fs.stat(absPath)
    if (!stat.isFile()) {
      throw new Error('Path is not a file')
    }

    if (stat.size > maxBytes) {
      // Read only the first maxBytes to avoid loading huge files into memory.
      const handle = await fs.open(absPath, 'r')
      let slice: Buffer
      try {
        const buf = Buffer.allocUnsafe(maxBytes)
        const { bytesRead } = await handle.read(buf, 0, maxBytes, 0)
        slice = buf.subarray(0, bytesRead)
      } finally {
        await handle.close()
      }
      return {
        content: slice.toString('utf-8'),
        meta: { mtimeMs: stat.mtimeMs, bytes: stat.size, truncated: true }
      }
    }

    const content = await fs.readFile(absPath, 'utf-8')
    return { content, meta: { mtimeMs: stat.mtimeMs, bytes: stat.size, truncated: false } }
  }

  private formatPastChatHistory(history: Anthropic.MessageParam[], maxChars: number): string {
    const tail = history.slice(-6)
    const lines = tail.map((m) => {
      const role = m.role
      const content =
        typeof m.content === 'string'
          ? m.content
          : Array.isArray(m.content)
            ? m.content.map((b) => (b.type === 'text' ? b.text : `[${b.type}]`)).join('\n')
            : ''
      return `${role}:\n${content}`.trim()
    })
    const joined = lines.join('\n\n')
    if (joined.length <= maxChars) return joined
    return `${joined.slice(0, maxChars)}\n\n[TRUNCATED: past chat exceeded char limit]`
  }

  constructor(
    postStateToWebview: () => Promise<void>,
    postMessageToWebview: (message: ExtensionMessage) => Promise<void>,
    reinitExistingTaskFromId: (taskId: string) => Promise<void>,
    apiConfiguration: ApiConfiguration,
    autoApprovalSettings: AutoApprovalSettings,
    hosts: Host[],
    mcpHub: McpHub,
    skillsManager?: SkillsManager,
    customInstructions?: string,
    task?: string,
    chatTitle?: string,
    taskId?: string,
    initialUserContentParts?: ContentPart[],
    workspace?: TaskWorkspace,
    dbContext?: DbTaskContext
  ) {
    this.postStateToWebview = postStateToWebview
    this.postMessageToWebview = postMessageToWebview
    this.reinitExistingTaskFromId = reinitExistingTaskFromId
    this.dbReady = new Promise<void>((resolve) => {
      this.resolveDbReady = resolve
    })
    this.mcpHub = mcpHub
    this.skillsManager = skillsManager
    this.remoteTerminalManager = new RemoteTerminalManager()
    this.localTerminalManager = LocalTerminalManager.getInstance()
    this.rtkOutputFilterService = new RtkOutputFilterService()
    this.contextManager = new ContextManager()
    this.responseFormatter = getFormatResponse(DEFAULT_LANGUAGE_SETTINGS)
    this.customInstructions = customInstructions
    this.autoApprovalSettings = {
      ...autoApprovalSettings,
      enableNotifications: autoApprovalSettings.enableNotifications !== false
    }
    logger.debug('AutoApprovalSettings initialized', {
      event: 'agent.task.auto_approval.init',
      enabled: autoApprovalSettings.enabled
    })
    this.hosts = hosts
    this.chatTitle = chatTitle
    // Workspace bootstrap:
    //   - For new tasks the caller may pass an explicit workspace; absence
    //     means "server".
    //   - For resume paths the real workspace lives in storage; we seed the
    //     field to the default synchronously so code that runs before
    //     `resumeTaskFromHistory()` (e.g. logging, tool registry gate on
    //     early partial blocks) sees a valid value. resumeTaskFromHistory
    //     reloads it from metadata asynchronously.
    this.workspace = workspace ?? DEFAULT_WORKSPACE
    this.dbContext = this.workspace === 'database' && hasValidDbContext(dbContext) ? dbContext : undefined
    this.updateMessagesLanguage()

    // Initialize taskId
    if (task && taskId) {
      // New task
      this.taskId = taskId
      logger.info('New task created', { event: 'agent.task.created', taskId: this.taskId })
      this.setNextUserInputContentParts(initialUserContentParts)

      // Note: ensureTaskMetadataExists is called by Controller.initTask()
      // before constructing Task, to guarantee the metadata row exists
      // before any message save path runs.
    } else if (taskId) {
      // Resume existing task (replaces old historyItem branch)
      this.taskId = taskId
    } else {
      throw new Error('Either task or taskId must be provided')
    }

    // Initialize file context tracker
    this.modelContextTracker = new ModelContextTracker(this.taskId)
    // Now that taskId is initialized, we can build the API handler
    this.api = buildApiHandler({
      ...apiConfiguration,
      taskId: this.taskId
    })
    this.apiProviderId = apiConfiguration.apiProvider
    this.apiRunOptionsKey = chatRunOptionsKey(apiConfiguration)

    // Initialize CommandSecurityManager for security
    this.commandSecurityManager = new CommandSecurityManager()
    this.commandSecurityManager.initialize()

    // Continue with task initialization
    if (task) {
      this.resolveDbReady() // new task, no DB rewrite needed
      this.startTask(task, initialUserContentParts)
    } else {
      // taskId-only = resume, same as the old historyItem path
      // resolveDbReady is called inside resumeTaskFromHistory after DB operations complete
      this.resumeTaskFromHistory()
    }

    // initialize telemetry
    if (task) {
      // New task started
      telemetryService.captureTaskCreated(this.taskId, apiConfiguration.apiProvider)
      this.captureAgentSessionStarted()
    } else {
      // Open task from history
      telemetryService.captureTaskRestarted(this.taskId, apiConfiguration.apiProvider)
    }
  }

  private captureAgentSessionStarted(): void {
    void (async () => {
      const chatSettings = await this.getChatSettings()
      if (chatSettings?.mode !== 'agent' && chatSettings?.mode !== 'cmd') {
        return
      }
      await enterpriseUsageStatsService.captureEvent({
        eventType: 'agent_session_started',
        eventAt: new Date().toISOString()
      })
    })().catch((error) => {
      logger.warn('Failed to capture agent session usage stats event', { error })
    })
  }

  private captureExecuteCommandUsage(command: string): void {
    const normalizedCommand = command.trim()
    if (!normalizedCommand) {
      return
    }

    void enterpriseUsageStatsService.captureEvent({
      eventType: 'agent_command_executed',
      eventId: `exec:${randomUUID()}`,
      eventAt: new Date().toISOString(),
      commandCategory: classifyAgentCommand(normalizedCommand),
      taskId: this.taskId
    })
  }

  private captureAgentTargetConnected(): void {
    void enterpriseUsageStatsService.captureEvent({
      eventType: 'agent_ssh_connected',
      eventAt: new Date().toISOString()
    })
  }

  private captureTargetConnectionUsageIfNeeded(targetHosts?: string): void {
    const hosts = (targetHosts || '')
      .split(',')
      .map((host) => host.trim())
      .filter((host) => host.length > 0)

    for (const host of hosts) {
      const isLocal = this.isLocalHost(host)
      const key = isLocal ? 'local:localhost' : `remote:${host}`
      if (this.connectedHosts.has(key)) {
        continue
      }
      this.connectedHosts.add(key)
      this.captureAgentTargetConnected()
    }
  }

  setApiProvider(providerId: ApiProvider | string | undefined): void {
    if (!providerId) return
    this.apiProviderId = providerId
  }

  private async updateMessagesLanguage(): Promise<void> {
    try {
      const userConfig = await getUserConfig()
      const userLanguage = userConfig?.language || DEFAULT_LANGUAGE_SETTINGS
      this.messages = getMessages(userLanguage)
      this.responseFormatter = getFormatResponse(userLanguage)
    } catch (error) {
      // If error, use default language
      this.messages = getMessages(DEFAULT_LANGUAGE_SETTINGS)
      this.responseFormatter = getFormatResponse(DEFAULT_LANGUAGE_SETTINGS)
    }
  }

  /**
   * Create an LLM caller for interaction detection
   * Uses the current API handler to send messages to the LLM
   */
  private createInteractionLlmCaller(): (command: string, output: string, locale: string) => Promise<InteractionResult> {
    return createLlmCaller(async (systemPrompt: string, userPrompt: string): Promise<string> => {
      if (process.env.CHATERM_INTERACTION_DEBUG === '1') {
        const provider = this.apiProviderId ?? ((await getGlobalState('apiProvider')) as string)
        const modelId = this.api.getModel().id
        logger.debug('LLM request meta', {
          provider,
          modelId,
          systemLength: systemPrompt.length,
          userLength: userPrompt.length
        })
      }
      const messages: Anthropic.MessageParam[] = [{ role: 'user', content: redactUrlCredentials(userPrompt) }]
      const stream = this.api.createMessage(systemPrompt, messages)
      let responseText = ''
      for await (const chunk of stream) {
        if (chunk.type === 'text') {
          responseText += chunk.text
        }
      }
      return responseText
    })
  }

  /**
   * Get user locale for interaction detection
   */
  private async getUserLocale(): Promise<string> {
    try {
      const userConfig = await getUserConfig()
      return userConfig?.language || 'en-US'
    } catch {
      return 'en-US'
    }
  }

  private async filterCommandOutputForModel(command: string, output: string, cwd?: string): Promise<string> {
    try {
      if (!(await this.isCommandOutputFilteringEnabled())) {
        return output
      }

      const result = await this.rtkOutputFilterService.filterOutput({
        command,
        output,
        cwd
      })

      if (result.applied) {
        logger.debug('RTK filtered command output for model context', {
          event: 'agent.task.command_output.rtk_filtered',
          commandLength: command.length,
          originalLength: output.length,
          filteredLength: result.output.length
        })
      }

      return result.output
    } catch (error) {
      logger.warn('RTK command output filtering failed at task layer; using original output', {
        event: 'agent.task.command_output.rtk_failed_open',
        error: error instanceof Error ? error.message : String(error)
      })
      return output
    }
  }

  private async isCommandOutputFilteringEnabled(): Promise<boolean> {
    try {
      const enabled = await getGlobalState('commandOutputFilteringEnabled')
      return enabled !== false
    } catch (error) {
      logger.warn('Failed to read command output filtering setting; defaulting to enabled', {
        event: 'agent.task.command_output_filtering.setting_read_failed',
        error: error instanceof Error ? error.message : String(error)
      })
      return true
    }
  }

  private createSingleTurnLlmCaller(): (systemPrompt: string, userPrompt: string) => Promise<string> {
    return async (systemPrompt: string, userPrompt: string): Promise<string> => {
      const stream = this.api.createMessage(systemPrompt, [{ role: 'user', content: userPrompt }])
      let responseText = ''
      for await (const chunk of stream) {
        if (chunk.type === 'text') {
          responseText += chunk.text
        }
      }
      return responseText
    }
  }

  private normalizeBooleanToolParam(value: string | undefined): boolean | null {
    if (value === undefined || value === null) return null
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') return true
    if (normalized === 'false' || normalized === '') return false
    return false
  }

  private enqueueExperienceExtraction(): void {
    const queue = this.experienceExtractionQueue ?? Promise.resolve()
    this.experienceExtractionQueue = queue
      .catch(() => undefined)
      .then(async () => {
        await this.triggerExperienceExtraction()
      })
  }

  private async triggerExperienceExtraction(): Promise<void> {
    const experienceExtractionEnabled = await getGlobalState('experienceExtractionEnabled')
    if (experienceExtractionEnabled === false) {
      logger.info('experience.extract.skipped', {
        event: 'experience.extract.skipped',
        taskId: this.taskId,
        reason: 'disabled_by_user'
      })
      return
    }

    const manager = createExperienceManager({
      completeWithLlm: this.createSingleTurnLlmCaller()
    })

    const metadata = await getTaskMetadata(this.taskId)
    const outcome = await manager.extractFromCompletedTask({
      taskId: this.taskId,
      conversationHistory: cloneDeep(this.apiConversationHistory),
      locale: await this.getUserLocale(),
      taskExperienceLedger: cloneDeep(metadata.experience_ledger || []),
      timestamp: new Date().toISOString()
    })

    if (JSON.stringify(outcome.taskExperienceLedger) !== JSON.stringify(metadata.experience_ledger || [])) {
      metadata.experience_ledger = outcome.taskExperienceLedger
      await saveTaskMetadata(this.taskId, metadata)
    }
  }

  /**
   * Flush all pending structured tool results into the API conversation history
   * as dedicated tool_result messages. This keeps tool outputs separate from
   * the natural-language user content while still making them available for
   * context management and provider transforms.
   */
  private async flushPendingToolResults(): Promise<void> {
    if (this.pendingToolResults.length === 0) return

    for (const result of this.pendingToolResults) {
      const isError = result.isError ?? false

      const toolResultBlock: Anthropic.ToolResultBlockParam = {
        type: 'tool_result',
        tool_use_id: `${result.taskId}`,
        // Directly store the structured ToolResult payload in content.
        // Downstream provider adapters will see only text because
        // normalizeToolResultsForApi() flattens these blocks before sending.
        content: JSON.stringify(result),
        is_error: isError
      }

      await this.addToApiConversationHistory({
        role: 'user',
        content: [toolResultBlock]
      })
    }

    this.pendingToolResults = []
  }

  /**
   * Parse a tool_result.content payload (JSON string or plain object)
   * into a single ToolResult object.
   */
  private parseToolResultContent(raw: string): ToolResult | null {
    if (raw === undefined || raw === null) {
      return null
    }
    let value: ToolResult
    try {
      value = JSON.parse(raw)
    } catch (error) {
      logger.warn('[parseToolResultContent] Failed to parse tool_result content as JSON', { error })
      return null
    }

    return value
  }

  /**
   * Remove assistant turns that contain no actionable text or tool use.
   *
   * Older tasks may already have a malformed DSML closer (for example
   * `</execute_command>`) persisted as an assistant message. Sending it back to
   * the model reinforces the same malformed output on the next retry, so drop
   * those turns before building the API request.
   */
  private dropNonActionableAssistantMessages(conversationHistory: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
    const hasUsableHistoryText = (text: string): boolean => {
      // Fast path: without markup there is nothing to classify.
      if (!/[<｜|]/.test(text)) return true
      return hasUsableAssistantContent(parseAssistantMessageV2(text))
    }

    return conversationHistory.filter((message) => {
      if (message.role !== 'assistant') return true
      if (typeof message.content === 'string') return hasUsableHistoryText(message.content)
      return message.content.some((block) => block.type === 'tool_use' || (block.type === 'text' && hasUsableHistoryText(block.text)))
    })
  }

  private normalizeToolResultsForApi(conversationHistory: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
    return conversationHistory.map((message) => {
      if (!Array.isArray(message.content)) {
        return message
      }

      const transformedContent = message.content.map((block) => {
        // New V2: tool_result blocks contain structured ToolResult payloads.
        // Before sending to the provider, we flatten these into plain text so
        // that downstream adapters only see supported block types.
        if (block.type === 'tool_result') {
          const lines: string[] = []

          const addFromToolResult = (tr: ToolResult) => {
            const segments: string[] = []
            const header = tr.toolDescription || tr.toolName

            if (header) {
              segments.push(`Tool ${header}`)
            }
            if (tr.ip) {
              segments.push(`on ${tr.ip}`)
            }
            if (typeof tr.size === 'number') {
              segments.push(`(~${tr.size} bytes)`)
            }
            if (typeof tr.lineCount === 'number') {
              segments.push(`(~${tr.lineCount} lines)`)
            }
            if (typeof tr.isError === 'boolean') {
              segments.push(tr.isError ? 'ended with error' : 'completed successfully')
            }
            if (typeof tr.errorMessage === 'string' && tr.errorMessage.length > 0) {
              segments.push(`error: ${tr.errorMessage}`)
            }
            if (typeof tr.result === 'string' && tr.result.length > 0) {
              segments.push(`result: ${tr.result}`)
            }

            if (segments.length > 0) {
              lines.push(segments.join(', '))
            }
          }

          if (typeof block.content === 'string') {
            const toolResult = this.parseToolResultContent(block.content)
            if (toolResult) {
              addFromToolResult(toolResult)
            }
          }

          return {
            type: 'text',
            text: lines.join('\n')
          } as Anthropic.TextBlockParam
        }

        return block
      })

      return {
        ...message,
        content: transformedContent
      }
    })
  }

  /**
   * Merge adjacent messages that share a role so the request strictly alternates
   * user/assistant. Tool results, todo reminders and environment details are stored
   * as separate user messages; some Anthropic-compatible gateways pad such runs with
   * a synthetic assistant turn (e.g. "OK") instead of merging them like the official API.
   */
  private mergeConsecutiveSameRoleMessages(conversationHistory: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
    const toBlocks = (content: Anthropic.MessageParam['content']): Anthropic.ContentBlockParam[] =>
      typeof content === 'string' ? [{ type: 'text', text: content }] : content

    const merged: Anthropic.MessageParam[] = []
    for (const message of conversationHistory) {
      const last = merged.at(-1)
      if (last && last.role === message.role) {
        merged[merged.length - 1] = { ...last, content: [...toBlocks(last.content), ...toBlocks(message.content)] }
      } else {
        merged.push(message)
      }
    }
    return merged
  }

  /**
   * Check if the given IP is a local host
   */
  private isLocalHost(ip?: string): boolean {
    if (!ip) return false
    return ip === '127.0.0.1' || ip === 'localhost' || ip === '::1'
  }

  /**
   * Check if the given IP belongs to a K8S cluster host
   * K8S hosts are identified by assetType 'k8s' or uuid starting with 'k8s-'
   * Also checks if the IP matches the current K8S Agent cluster server URL
   */
  private isK8sHost(ip?: string): boolean {
    if (!ip) return false

    // First check if it's in the hosts list with K8S type
    if (this.hosts) {
      const targetHost = this.hosts.find((host) => host.host === ip)
      if (targetHost) {
        // Check if assetType is 'k8s' or uuid starts with 'k8s-'
        if (targetHost.assetType === 'k8s' || targetHost.uuid?.startsWith('k8s-')) {
          return true
        }
      }
    }

    // user@host names an SSH account; the URL patterns below must not match its username
    if (ip.includes('@')) return false

    // Also check if IP matches the current K8S Agent cluster server URL
    const k8sAgentManager = getK8sAgentManager()
    const currentCluster = k8sAgentManager.getCurrentCluster()
    if (currentCluster.contextName) {
      // IP might be a full URL like "https://cls-xxx.ccs.tencent-cloud.com"
      // or just a hostname/IP
      try {
        // Validate URL format
        const urlToCheck = ip.startsWith('http') ? ip : `https://${ip}`
        new URL(urlToCheck) // Just validate, don't need the result

        // Check if this hostname looks like a K8S API server URL
        // Common patterns: .ccs.tencent-cloud.com, .eks.amazonaws.com, .azmk8s.io, etc.
        const k8sApiPatterns = [
          '.ccs.tencent-cloud.com',
          '.eks.amazonaws.com',
          '.azmk8s.io',
          '.gke.io',
          'kubernetes',
          'k8s',
          ':6443' // Common K8S API port
        ]

        for (const pattern of k8sApiPatterns) {
          if (ip.includes(pattern)) {
            return true
          }
        }
      } catch {
        // Not a valid URL, continue with other checks
      }
    }

    return false
  }

  /**
   * Get K8S host info for a given IP
   * Returns a pseudo Host object if the IP matches the current K8S Agent cluster
   */
  private getK8sHostInfo(ip?: string): Host | undefined {
    if (!ip) return undefined

    // First check if it's in the hosts list with K8S type
    if (this.hosts) {
      const targetHost = this.hosts.find((host) => host.host === ip && (host.assetType === 'k8s' || host.uuid?.startsWith('k8s-')))
      if (targetHost) {
        return targetHost
      }
    }

    // If isK8sHost returns true but no host found, create a pseudo host
    if (this.isK8sHost(ip)) {
      const k8sAgentManager = getK8sAgentManager()
      const currentCluster = k8sAgentManager.getCurrentCluster()
      // Return a minimal object that executeK8sCommandTool can use
      // Using 'as unknown as Host' to bypass strict type checking since we only need a few fields
      return {
        host: ip,
        uuid: `k8s-${currentCluster.clusterId || 'unknown'}`,
        label: currentCluster.contextName || ip,
        assetType: 'k8s',
        connection: {} // Placeholder to satisfy Host type
      } as unknown as Host
    }

    return undefined
  }

  /**
   * Execute command in K8S cluster using K8sAgentManager
   */
  private async executeK8sCommandTool(command: string, ip: string): Promise<ToolResponse> {
    const k8sHost = this.getK8sHostInfo(ip)
    if (!k8sHost) {
      return `Error: K8S host not found for ${ip}`
    }

    const k8sAgentManager = getK8sAgentManager()
    const currentCluster = k8sAgentManager.getCurrentCluster()

    // Check if agent is configured with a cluster
    if (!currentCluster.clusterId || !currentCluster.contextName) {
      return `Error: No K8S cluster configured for Agent. Please connect to a cluster first.`
    }

    try {
      // Execute the kubectl command
      const readOnly = this.unattendedRun && this.unattendedRun.allowWrites !== true
      const result = readOnly ? await k8sAgentManager.executeKubectl(command, undefined, k8sHost.uuid) : await k8sAgentManager.executeKubectl(command)

      const output = result.success
        ? result.output || 'Command executed successfully (no output)'
        : `Error: ${result.error || 'K8S command execution failed'}\n\nOutput:\n${result.output || '(no output)'}`

      // Push output to frontend (mirrors SSH executeCommandTool behavior:
      // first partial=true to create the message, then partial=false to finalize)
      await this.say('command_output', output, true)
      await this.say('command_output', output, false)

      return this.filterCommandOutputForModel(command, output)
    } catch (error) {
      logger.error('K8S command execution error', { error })
      return `Error: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  /**
   * Execute command in local host
   */
  private async executeCommandInLocalHost(command: string, cwd?: string): Promise<string> {
    try {
      const chatSettings = await this.getChatSettings()
      const localConnectionId = 'local:localhost'
      if ((chatSettings?.mode === 'agent' || chatSettings?.mode === 'cmd') && !this.connectedHosts.has(localConnectionId)) {
        this.captureAgentTargetConnected()
        this.connectedHosts.add(localConnectionId)
      }

      const result = await this.localTerminalManager.executeCommand(command, cwd)
      if (result.success) {
        return result.output || ''
      } else {
        throw new Error(result.error || 'Local command execution failed')
      }
    } catch (err) {
      // Check if we're in chat or cmd mode, if so return empty string
      const chatSettings = await this.getChatSettings()
      if (chatSettings?.mode === 'chat' || chatSettings?.mode === 'cmd') {
        return ''
      }
      await this.ask('ssh_con_failed', err instanceof Error ? err.message : String(err), false)
      await this.abortTask()
      throw err
    }
  }

  private async executeCommandInRemoteServer(command: string, ip?: string, cwd?: string): Promise<string> {
    // If it's local host, use local execution
    if (this.isLocalHost(ip)) {
      return this.executeCommandInLocalHost(command, cwd)
    }
    try {
      const terminalInfo = await this.connectTerminal(ip)
      if (!terminalInfo) {
        const hostLabel = ip || 'unknown'
        const failedMsg = this.messages.sshConnectionFailed
          ? formatMessage(this.messages.sshConnectionFailed, { host: hostLabel })
          : `服务器连接失败(${hostLabel})`
        await this.ask('ssh_con_failed', failedMsg, false)
        await this.abortTask()
        throw new Error('Failed to connect to terminal')
      }
      const userLocale = await this.getUserLocale()
      return new Promise<string>((resolve, reject) => {
        const outputLines: string[] = []
        let isCompleted = false
        const process = this.remoteTerminalManager.runCommand(terminalInfo, command, cwd, {
          taskId: this.taskId,
          enableInteraction: true,
          llmCaller: this.createInteractionLlmCaller(),
          userLocale
        })
        const timeout = setTimeout(() => {
          if (!isCompleted) {
            isCompleted = true
            const result = outputLines.join('\n')
            resolve(result)
          }
        }, 10000)
        process.on('line', (line) => {
          outputLines.push(line)
        })

        process.on('error', (error) => {
          logger.error('executeCommandInRemoteServer error', {
            event: 'agent.task.exec_remote.error',
            ip,
            error: error.message
          })
          reject(new Error(`Command execution failed: ${error.message}`))
          clearTimeout(timeout)
          if (!isCompleted) {
            isCompleted = true
            resolve('')
          }
        })

        process.once('completed', () => {
          clearTimeout(timeout)
          setTimeout(() => {
            if (!isCompleted) {
              isCompleted = true
              const result = outputLines.join('\n')
              resolve(result)
            }
          }, 100)
        })
      })
    } catch (err) {
      // The named host is unknown or ambiguous: let the calling tool report it to the model.
      if (err instanceof HostResolutionError) throw err
      // Check if we're in chat or cmd mode, if so return empty string
      const chatSettings = await this.getChatSettings()
      if (chatSettings?.mode === 'chat' || chatSettings?.mode === 'cmd') {
        return ''
      }
      await this.ask('ssh_con_failed', err instanceof Error ? err.message : String(err), false)
      await this.abortTask()
      throw err
    }
  }

  /**
   * Get a stable color (hex) for a host. Different hostId -> different palette slot.
   */
  private getHostColor(hostId: string): string {
    const existing = this.hostColorMap.get(hostId)
    if (existing) return existing

    const palette = ['#3B82F6', '#10B981', '#F97316', '#EF4444', '#8B5CF6', '#14B8A6', '#EAB308', '#06B6D4', '#F59E0B', '#6366F1']

    // djb2 hash for stable distribution
    let hash = 5381
    for (let i = 0; i < hostId.length; i++) {
      hash = (hash * 33) ^ hostId.charCodeAt(i)
    }
    const color = palette[Math.abs(hash) % palette.length]
    this.hostColorMap.set(hostId, color)
    return color
  }

  private buildHostInfo(hostId: string): HostInfo {
    return {
      hostId,
      hostName: hostId,
      colorTag: this.getHostColor(hostId)
    }
  }

  private isSameHost(message: ChatermMessage | undefined, hostInfo?: HostInfo): boolean {
    if (!hostInfo) return true
    return message?.hostId === hostInfo.hostId
  }

  /**
   * Resolve the host a tool call targets. Hosts the user @-selected win; any other address must
   * map to exactly one asset Chaterm manages, otherwise a HostResolutionError is thrown.
   */
  private async resolveTargetHost(ip?: string): Promise<Host | undefined> {
    const hosts = await this.selectedHosts()
    if (!ip) return hosts[0]
    const name = ip.trim()
    const selected = pickSelectedHost(name, hosts)
    if (selected) return selected
    const { username, address } = splitUserHost(name)
    const dbService = await ChatermDatabaseService.getInstance()
    let targets: ManagedTarget[] = dbService.findMcpTargetsByHost(address)
    if (username || targets.length > 1) {
      targets = await Promise.all(targets.map(async (target) => ({ ...target, username: await this.lookupUsername(target.target_id) })))
    }
    if (username) {
      targets = targets.filter((target) => target.username === username)
    }
    return targetToHost(pickManagedTarget(name, targets))
  }

  /** The SSH account a personal asset logs in with. */
  private async lookupUsername(uuid: string): Promise<string | undefined> {
    const info = (await connectAssetInfo(uuid)) ?? ExternalAssetCache.get(uuid)
    // A bastion child logs in with the bastion account, which does not identify the account on the target.
    return info && !info.organization_uuid ? info.username || undefined : undefined
  }

  /** The @-selected hosts, with the SSH account filled in for those that share an address. */
  private async selectedHosts(): Promise<Host[]> {
    const hosts = this.hosts ?? []
    for (const host of hosts) {
      if (!host.username && sharesAddress(host, hosts)) {
        host.username = await this.lookupUsername(host.uuid)
      }
    }
    return hosts
  }

  private async connectTerminal(ip?: string) {
    let terminalInfo: RemoteTerminalInfo | null = null
    const targetHost = await this.resolveTargetHost(ip)
    if (!targetHost || !targetHost.uuid) {
      logger.debug('Terminal UUID is not set', { event: 'agent.task.terminal.uuid.missing' })
      return
    }
    const terminalUuid = targetHost.uuid
    try {
      let connectionInfo = await connectAssetInfo(terminalUuid)
      if (!connectionInfo) {
        connectionInfo = ExternalAssetCache.get(terminalUuid)
      }
      // Wakeup fallback: wakeup-created tabs have temporary UUIDs (xshell-xxx)
      // that don't exist in the asset database or ExternalAssetCache.
      // The underlying SSH connection is already in sshConnectionPool (saved by
      // sshHandle.ts when wakeupSource is detected on conn.ready).
      // We build a minimal ConnectionInfo from the pool entry so remoteSshConnect()
      // can match it via getReusableSshConnection(host, port, username).
      // See sshHandle.ts and agentHandle.ts for the full wakeup technical route.
      if (!connectionInfo && targetHost.host) {
        const wakeupTabId = targetHost.uuid?.startsWith('xshell-') ? targetHost.uuid : undefined
        const wakeupInfo = findWakeupConnectionInfoByHost(targetHost.host, { wakeupTabId })
        if (wakeupInfo) {
          connectionInfo = {
            host: wakeupInfo.host,
            port: wakeupInfo.port,
            username: wakeupInfo.username,
            wakeupTabId: wakeupInfo.wakeupTabId || wakeupTabId,
            password: 'WAKEUP_REUSE',
            needProxy: false
          } as any
          logger.info('Using wakeup connection info from MFA pool', {
            event: 'agent.task.wakeup.fallback',
            host: wakeupInfo.host,
            username: wakeupInfo.username,
            hasWakeupTabId: !!(wakeupInfo.wakeupTabId || wakeupTabId)
          })
        }
      }
      this.remoteTerminalManager.setConnectionInfo(connectionInfo)

      const hostLabel = connectionInfo?.host || targetHost.host || ip || 'unknown'
      // Create a unique connection identifier
      const currentConnectionId = `${connectionInfo?.host || targetHost.host}:${connectionInfo?.port || 22}:${connectionInfo?.username || ''}`
      const isNewConnection = !this.connectedHosts.has(currentConnectionId)

      // Check if this is an agent mode + local connection scenario that will fail
      const chatSettings = await this.getChatSettings()
      const isLocalConnection =
        targetHost.connection?.toLowerCase?.() === 'localhost' || targetHost.uuid === 'localhost' || this.isLocalHost(targetHost.host)
      const shouldSkipConnectionMessages = chatSettings?.mode === 'agent' && isLocalConnection

      if (isNewConnection && !shouldSkipConnectionMessages) {
        // Send connection start message only for new connections
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: {
            ts: Date.now(),
            type: 'say',
            say: 'sshInfo',
            text: this.messages.sshConnectionStarting
              ? formatMessage(this.messages.sshConnectionStarting, { host: hostLabel })
              : ` Connecting to server (${hostLabel})...`,
            partial: false
          }
        })
      }

      terminalInfo = await this.remoteTerminalManager.createTerminal()

      if (terminalInfo && isNewConnection) {
        if (!shouldSkipConnectionMessages) {
          // Send connection success message only for new connections
          await this.postMessageToWebview({
            type: 'partialMessage',
            partialMessage: {
              ts: Date.now(),
              type: 'say',
              say: 'sshInfo',
              text: this.messages.sshConnectionSuccess
                ? formatMessage(this.messages.sshConnectionSuccess, { host: hostLabel })
                : `Server connected successfully (${hostLabel})`,
              partial: false
            }
          })
        }

        if (chatSettings?.mode === 'agent' || chatSettings?.mode === 'cmd') {
          this.captureAgentTargetConnected()
        }

        // Mark this host as connected
        this.connectedHosts.add(currentConnectionId)
      }

      return terminalInfo
    } catch (error) {
      // Send connection failed message
      const hostLabel = ip || targetHost?.host || 'unknown'
      await this.postMessageToWebview({
        type: 'partialMessage',
        partialMessage: {
          ts: Date.now(),
          type: 'say',
          say: 'sshInfo',
          text: this.messages.sshConnectionFailed
            ? formatMessage(this.messages.sshConnectionFailed, { host: hostLabel })
            : `Server connection failed (${hostLabel}): ${error instanceof Error ? error.message : String(error)}`,
          partial: false
        }
      })
      throw error
    }
  }

  // Set remote connection information
  setRemoteConnectionInfo(connectionInfo: ConnectionInfo): void {
    this.remoteTerminalManager.setConnectionInfo(connectionInfo)
  }

  // Get terminal manager (public method)
  /**
   * Reload security configuration (for immediate effect after config file update)
   */
  async reloadSecurityConfig(): Promise<void> {
    if (this.commandSecurityManager) {
      await this.commandSecurityManager.reloadConfig()
    }
  }

  getTerminalManager() {
    return this.remoteTerminalManager
  }

  // Storing task to disk for history
  private async addToApiConversationHistory(message: Anthropic.MessageParam) {
    this.apiConversationHistory.push(message)
    await saveApiConversationHistory(this.taskId, this.apiConversationHistory)
  }

  private async addToChatermMessages(message: ChatermMessage) {
    message.conversationHistoryIndex = this.apiConversationHistory.length
    message.conversationHistoryDeletedRange = this.conversationHistoryDeletedRange
    this.chatermMessages.push(message)
    await this.saveChatermMessagesAndUpdateHistory()
  }

  private async overwriteChatermMessages(newMessages: ChatermMessage[]) {
    this.chatermMessages = newMessages
    await this.saveChatermMessagesAndUpdateHistory()
  }

  /**
   * Truncate chatermMessages and apiConversationHistory at the given timestamp.
   * Messages with ts >= the given timestamp will be removed.
   */
  private async truncateHistoryAtTimestamp(ts: number): Promise<void> {
    // logger.info('Truncating history at timestamp', { value: ts })
    const msgIndex = this.chatermMessages.findIndex((m) => m.ts >= ts)
    if (msgIndex <= 0) return

    const targetMsg = this.chatermMessages[msgIndex]
    const apiIndex = targetMsg.conversationHistoryIndex

    this.chatermMessages = this.chatermMessages.slice(0, msgIndex)

    if (apiIndex !== undefined && apiIndex >= 0) {
      this.apiConversationHistory = this.apiConversationHistory.slice(0, apiIndex)
      await saveApiConversationHistory(this.taskId, this.apiConversationHistory)
    }

    await this.saveChatermMessagesAndUpdateHistory()
    await touchTaskUpdatedAt(this.taskId) // truncation = user-initiated change
    await this.postStateToWebview()
  }

  private async saveChatermMessagesAndUpdateHistory() {
    try {
      await saveChatermMessages(this.taskId, this.chatermMessages)
    } catch (error) {
      logger.error('Failed to save chaterm messages', { error: error })
    }
  }

  async doesLatestTaskCompletionHaveNewChanges() {
    const messageIndex = findLastIndex(this.chatermMessages, (m) => m.say === 'completion_result')
    const message = this.chatermMessages[messageIndex]
    if (!message) {
      logger.error('Completion message not found')
      return false
    }
    const hash = message.lastCheckpointHash
    if (!hash) {
      logger.error('No checkpoint hash found')
      return false
    }

    // Get last task completed
    const lastTaskCompletedMessage = findLast(this.chatermMessages.slice(0, messageIndex), (m) => m.say === 'completion_result')

    try {
      // Get last task completed
      const lastTaskCompletedMessageCheckpointHash = lastTaskCompletedMessage?.lastCheckpointHash // ask is only used to relinquish control, its the last say we care about
      // if undefined, then we get diff from beginning of git
      // if (!lastTaskCompletedMessage) {
      // 	logger.error("No previous task completion message found")
      // 	return
      // }
      // This value *should* always exist
      const firstCheckpointMessageCheckpointHash = this.chatermMessages.find((m) => m.say === 'checkpoint_created')?.lastCheckpointHash

      const previousCheckpointHash = lastTaskCompletedMessageCheckpointHash || firstCheckpointMessageCheckpointHash // either use the diff between the first checkpoint and the task completion, or the diff between the latest two task completions

      if (!previousCheckpointHash) {
        return false
      }
    } catch (error) {
      logger.error('Failed to get diff set', { error: error })
      return false
    }

    return false
  }

  // Communicate with webview
  // partial has three valid states true (partial message), false (completion of partial message), undefined (individual complete message)
  async ask(
    type: ChatermAsk,
    text?: string,
    partial?: boolean,
    mcpToolCall?: { serverName: string; toolName: string; arguments: Record<string, unknown> },
    hostInfo?: HostInfo
  ): Promise<{
    response: ChatermAskResponse
    text?: string
    contentParts?: ContentPart[]
    toolResult?: ToolResultPayload
  }> {
    if (this.abort) {
      throw new Error('Chaterm instance aborted')
    }

    if (this.askResponsePayload) {
      return this.consumeAskResponse(this.askResponsePayload)
    }

    let askTsRef = { value: Date.now() }
    this.lastMessageTs = askTsRef.value

    if (partial !== undefined) {
      await this.handleAskPartialMessage(type, askTsRef, text, partial, mcpToolCall, hostInfo)
      if (partial) {
        throw new Error('Current ask promise was ignored')
      }
    } else {
      this.resetAskState()
      await this.addToChatermMessages({
        ts: askTsRef.value,
        type: 'ask',
        ask: type,
        text,
        mcpToolCall,
        ...(hostInfo ?? {})
      })
      await this.postStateToWebview()
    }

    if (this.unattendedRun) {
      return this.answerAskUnattended(this.unattendedRun, type, text)
    }

    if (type === 'completion_result') {
      this.isAwaitingCompletionAsk = true
      await this.deliverNextInjectedMessageAsReply()
    }
    try {
      await pWaitFor(() => this.askResponsePayload !== undefined || this.lastMessageTs !== askTsRef.value, {
        interval: 100
      })
    } finally {
      this.isAwaitingCompletionAsk = false
    }

    if (this.lastMessageTs !== askTsRef.value) {
      throw new Error('Current ask promise was ignored')
    }

    const payload = this.askResponsePayload
    if (!payload) {
      throw new Error('Unexpected: ask response payload is missing')
    }
    return this.consumeAskResponse(payload)
  }

  private consumeAskResponse(payload: NonNullable<Task['askResponsePayload']>) {
    this.resetAskState()
    return payload
  }

  private resetAskState(): void {
    this.askResponsePayload = undefined
  }

  // Scheduled tasks always run as an autonomous agent, whatever mode the chat UI is currently in.
  private async getChatSettings() {
    const chatSettings = await getGlobalState('chatSettings')
    return this.unattendedRun ? { ...chatSettings, mode: 'agent' as const } : chatSettings
  }

  /** Answer a prompt on behalf of the absent user. Called only for unattended runs. */
  private async answerAskUnattended(unattendedRun: UnattendedRunHandler, type: ChatermAsk, text?: string): Promise<{ response: ChatermAskResponse }> {
    switch (type) {
      case 'completion_result':
        unattendedRun.onFinished({ status: 'success', result: findLast(this.chatermMessages, (m) => m.say === 'completion_result')?.text })
        // Nobody will send a follow-up message, so stop the loop here.
        await this.abortTask()
        return { response: 'yesButtonClicked' }
      case 'followup':
        // Skipped questions tell the model to continue with its best judgment.
        return { response: 'noButtonClicked' }
      case 'condense':
        return { response: 'yesButtonClicked' }
      case 'command':
      case 'mcp_tool_call':
        if (unattendedRun.allowWrites === true) {
          return { response: 'yesButtonClicked' }
        }
        unattendedRun.onBlockedCommand(text || type)
        return { response: 'noButtonClicked' }
      default:
        // Connection failures, API failures and anything else that needs a person end the run.
        unattendedRun.onFinished({ status: 'failed', error: text ? `${type}: ${text}` : type })
        await this.abortTask()
        throw new Error(`Unattended run stopped at prompt: ${type}`)
    }
  }

  private supportsReadOnlyCommands(ip: string, command: string): boolean {
    if (!ip || ip !== ip.trim()) return false
    if (this.isLocalHost(ip)) return process.platform !== 'win32'
    if (!this.isK8sHost(ip)) return true
    // Never infer an unattended target from the currently selected cluster or its URL alone.
    const host = this.hosts?.find((item) => item.host === ip && (item.assetType === 'k8s' || item.uuid?.startsWith('k8s-')))
    return !!host?.uuid && !!readOnlyKubectlArgs(command) && getK8sAgentManager().supportsReadOnlyCluster(host.uuid)
  }

  private allowsNestedQuery(nested: string): boolean {
    // The general command parser treats quoted text as data. Check nested queries separately.
    const result = this.commandSecurityManager.validateCommandSecurity(nested)
    return result.isAllowed && !result.requiresApproval
  }

  /** Reason an unattended run refuses a command, or null when it may run. */
  private getUnattendedCommandRefusal(
    unattendedRun: UnattendedRunHandler,
    command: string,
    needsSecurityApproval: boolean,
    requiresApprovalPerLLM: boolean,
    targets: string[]
  ): string | null {
    if (needsSecurityApproval) {
      return `Refused: this task runs unattended, and the security policy requires a person to confirm this command: ${command}`
    }
    if (unattendedRun.allowWrites === true) return null
    if (requiresApprovalPerLLM) {
      return `Refused: this command requires approval and the task runs unattended in read-only mode: ${command}`
    }
    const refusal = getReadOnlyCommandRefusal(command, (nested) => this.allowsNestedQuery(nested))
    if (refusal) {
      const { reason, offset } = refusal
      const guidance = {
        syntax: 'Unsupported shell syntax. Submit independent checks separately using simple commands with literal arguments.',
        program: 'Unsupported program. Use a supported native read-only query for the same information.',
        arguments: 'Unsupported arguments. Use basic query options and analyze the returned data in the report.',
        redirect:
          command[offset] === '<'
            ? 'Unverified input redirection. For a known regular file, use a direct file query such as wc -l /path/to/file.'
            : 'Unsupported redirection. Return the query result on standard output without writing a file.',
        limit: 'Command too large. Split the check into smaller, bounded queries.'
      }
      let hint = refusal.hint ?? guidance[reason]
      if ((reason === 'syntax' || reason === 'arguments') && /\bfind +[^;|&]*? +-exec(?:dir)?(?: |$)/.test(command)) {
        hint =
          "External find actions are disabled. For size and path on GNU find, use -printf '%s %p\\n' | sort -nr | head -10 after the file filters."
      }
      const location = reason === 'limit' ? '' : ` near character ${offset + 1}`
      return `Refused: read-only mode (${reason}${location}). ${hint} Do not repeat the command or bypass the policy. If unresolved, mark this check unverified.`
    }
    if (!targets.length || !targets.every((target) => this.supportsReadOnlyCommands(target, command))) {
      return 'Refused: this task runs in read-only mode and cannot validate commands for the selected targets.'
    }
    return null
  }

  private async handleAskPartialMessage(
    type: ChatermAsk,
    askTsRef: {
      value: number
    },
    text?: string,
    isPartial?: boolean,
    mcpToolCall?: { serverName: string; toolName: string; arguments: Record<string, unknown> },
    hostInfo?: HostInfo
  ): Promise<void> {
    const lastMessage = this.chatermMessages.at(-1)
    const isUpdatingPreviousPartial = lastMessage && lastMessage.partial && lastMessage.type === 'ask' && lastMessage.ask === type

    if (isPartial) {
      if (isUpdatingPreviousPartial) {
        askTsRef.value = lastMessage.ts
        this.lastMessageTs = lastMessage.ts
        lastMessage.text = text
        lastMessage.partial = isPartial
        if (mcpToolCall) {
          lastMessage.mcpToolCall = mcpToolCall
        }
        Object.assign(lastMessage, hostInfo)
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: lastMessage
        })
      } else {
        // Add new partial message
        askTsRef.value = Date.now()
        this.lastMessageTs = askTsRef.value
        await this.addToChatermMessages({
          ts: askTsRef.value,
          type: 'ask',
          ask: type,
          text,
          partial: isPartial,
          mcpToolCall,
          ...(hostInfo ?? {})
        })
        await this.postStateToWebview()
      }
    } else {
      // Complete partial message
      this.resetAskState()

      if (isUpdatingPreviousPartial) {
        // Update to complete version
        askTsRef.value = lastMessage.ts
        this.lastMessageTs = lastMessage.ts
        lastMessage.text = text
        lastMessage.partial = false
        if (mcpToolCall) {
          lastMessage.mcpToolCall = mcpToolCall
        }
        Object.assign(lastMessage, hostInfo)
        await this.saveChatermMessagesAndUpdateHistory()
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: lastMessage
        })
      } else {
        // Add new complete message
        askTsRef.value = Date.now()
        this.lastMessageTs = askTsRef.value
        const newMessage: ChatermMessage = {
          ts: askTsRef.value,
          type: 'ask',
          ask: type,
          text,
          mcpToolCall,
          ...(hostInfo ?? {})
        }
        await this.addToChatermMessages(newMessage)
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: newMessage
        })
      }
    }
  }

  /**
   * Queue a user message to be sent with the next LLM request without interrupting the run.
   * When the agent is already waiting on a completion ask, the message answers it directly.
   */
  async injectUserMessage(id: string, text: string, contentParts?: ContentPart[]): Promise<void> {
    this.pendingInjectedMessages.push({ id, text, contentParts })
    if (this.isAwaitingCompletionAsk) {
      await this.deliverNextInjectedMessageAsReply()
    }
  }

  private async deliverNextInjectedMessageAsReply(): Promise<void> {
    if (this.askResponsePayload) return
    const next = this.pendingInjectedMessages.shift()
    if (!next) return
    this.setNextUserInputContentParts(next.contentParts)
    this.askResponsePayload = {
      response: 'messageResponse',
      text: next.text,
      contentParts: next.contentParts
    }
    Task.clearCommandContextsForTask(this.taskId)
    await this.clearTodos('new_user_input')
    await this.postMessageToWebview({ type: 'userMessageInjected', queuedMessageId: next.id })
  }

  /**
   * Fold pending injected messages into the user content of the upcoming LLM request.
   */
  private async drainInjectedMessages(userContent: UserContent): Promise<void> {
    const drained = this.pendingInjectedMessages
    this.pendingInjectedMessages = []

    if (drained.length === 0) {
      return
    }

    const mergedParts: ContentPart[] = [...(this.consumeNextUserInputContentParts() ?? [])]
    for (const message of drained) {
      await this.saveUserMessage(message.text, message.contentParts)
      userContent.push({
        type: 'text',
        text: formatMessage(this.messages.userInjectedMessage, { message: message.text })
      })
      if (message.contentParts) {
        mergedParts.push(...message.contentParts)
      }
      await this.postMessageToWebview({ type: 'userMessageInjected', queuedMessageId: message.id })
    }
    this.setNextUserInputContentParts(mergedParts)
  }

  async handleWebviewAskResponse(
    askResponse: ChatermAskResponse,
    text?: string,
    truncateAtMessageTs?: number,
    contentParts?: ContentPart[],
    toolResult?: ToolResultPayload
  ) {
    logger.debug('Handling webview ask response', {
      event: 'agent.task.ask_response.received',
      askResponse,
      taskId: this.taskId
    })
    if (truncateAtMessageTs !== undefined) {
      await this.truncateHistoryAtTimestamp(truncateAtMessageTs)
    }

    // Consume by the next API request only (prevents repeated doc/chat reads within the same round).
    this.setNextUserInputContentParts(contentParts)
    this.askResponsePayload = {
      response: askResponse,
      text,
      contentParts,
      toolResult
    }
  }

  async say(type: ChatermSay, text?: string, partial?: boolean, hostInfo?: HostInfo, contentParts?: ContentPart[]): Promise<undefined> {
    if (this.abort) {
      throw new Error('Chaterm instance aborted')
    }
    const hasContentParts = (contentParts?.length ?? 0) > 0
    // An empty command_output still opens and finalizes the OUTPUT block that shows the run time
    if ((text === undefined || text === '') && !hasContentParts && type !== 'command_output') {
      // logger.warn('Chaterm say called with empty text, ignoring')
      return
    }

    if (partial !== undefined) {
      await this.handleSayPartialMessage(type, text, partial, hostInfo, contentParts)
    } else {
      // this is a new non-partial message, so add it like normal
      const sayTs = Date.now()
      this.lastMessageTs = sayTs
      await this.addToChatermMessages({
        ts: sayTs,
        type: 'say',
        say: type,
        text,
        contentParts,
        ...(hostInfo ?? {})
      })
      await this.postStateToWebview()
    }
  }

  private async handleSayPartialMessage(
    type: ChatermSay,
    text?: string,
    partial?: boolean,
    hostInfo?: HostInfo,
    contentParts?: ContentPart[]
  ): Promise<void> {
    const lastMessage = this.chatermMessages.at(-1)
    // Check if updating previous partial message with same type AND same host
    const isUpdatingPreviousPartial =
      lastMessage &&
      lastMessage.partial &&
      lastMessage.type === 'say' &&
      (lastMessage.say === type || (type === 'completion_result' && lastMessage.say === 'text')) &&
      this.isSameHost(lastMessage, hostInfo)
    if (partial) {
      if (isUpdatingPreviousPartial) {
        lastMessage.text = text
        lastMessage.partial = partial
        lastMessage.contentParts = contentParts ?? lastMessage.contentParts
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: lastMessage
        })
      } else {
        // this is a new partial message, so add it with partial state
        const sayTs = Date.now()
        this.lastMessageTs = sayTs
        await this.addToChatermMessages({
          ts: sayTs,
          type: 'say',
          say: type,
          text,
          contentParts,
          partial,
          ...(hostInfo ?? {})
        })
        await this.postStateToWebview()
        if (type === 'command_output' || type === 'context_truncated' || type === 'subagents') {
          const newMsg = this.chatermMessages.at(-1)!
          await this.postMessageToWebview({
            type: 'partialMessage',
            partialMessage: newMsg
          })
        }
      }
    } else {
      // partial=false means its a complete version of a previously partial message
      if (isUpdatingPreviousPartial) {
        // this is the complete version of a previously partial message, so replace the partial with the complete version
        this.lastMessageTs = lastMessage.ts
        lastMessage.text = text
        lastMessage.partial = false
        lastMessage.contentParts = contentParts ?? lastMessage.contentParts

        // instead of streaming partialMessage events, we do a save and post like normal to persist to disk
        await this.saveChatermMessagesAndUpdateHistory()
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: lastMessage
        }) // more performant than an entire postStateToWebview
      } else {
        // this is a new partial=false message, so add it like normal
        const sayTs = Date.now()
        this.lastMessageTs = sayTs
        const newMessage: ChatermMessage = {
          ts: sayTs,
          type: 'say',
          say: type,
          text,
          contentParts,
          ...(hostInfo ?? {})
        }
        await this.addToChatermMessages(newMessage)
        await this.postMessageToWebview({
          type: 'partialMessage',
          partialMessage: newMessage
        })
      }
    }
  }

  async sayAndCreateMissingParamError(toolName: ToolUseName, paramName: string, relPath?: string) {
    await this.say(
      'error',
      `Chaterm tried to use ${toolName}${
        relPath ? ` for '${relPath.toPosix()}'` : ''
      } without value for required parameter '${paramName}'. Retrying...`
    )
    return this.responseFormatter.toolError(this.responseFormatter.missingToolParameterError(paramName))
  }

  async removeLastPartialMessageIfExistsWithType(type: 'ask' | 'say', askOrSay: ChatermAsk | ChatermSay) {
    const lastMessage = this.chatermMessages.at(-1)
    if (lastMessage?.partial && lastMessage.type === type && (lastMessage.ask === askOrSay || lastMessage.say === askOrSay)) {
      this.chatermMessages.pop()
      await this.saveChatermMessagesAndUpdateHistory()
      await this.postStateToWebview()
    }
  }

  // Task lifecycle

  private async startTask(task: string, initialUserContentParts?: ContentPart[]): Promise<void> {
    this.chatermMessages = []
    this.apiConversationHistory = []
    this.connectedHosts.clear()

    await this.postStateToWebview()

    // await this.say('text', task, undefined, undefined, initialUserContentParts)
    await this.saveUserMessage(task, initialUserContentParts, 'text')

    this.isInitialized = true

    // Build initial user content
    let initialUserContent: UserContent = [
      {
        type: 'text',
        text: `<task>\n${task}\n</task>`
      }
    ]
    // Smart detection: check if todo needs to be created
    if (task) {
      await this.checkAndCreateTodoIfNeeded(task)
      // Include system messages added by smart detection into initial user content
      if (this.userMessageContent.length > 0) {
        initialUserContent.push(...this.userMessageContent)
      }
    }

    // Check if there are system reminders that need to be included in initial request
    if (this.apiConversationHistory.length > 0) {
      const lastMessage = this.apiConversationHistory[this.apiConversationHistory.length - 1]
      if (lastMessage.role === 'user') {
        const lastContent: Anthropic.ContentBlockParam[] = Array.isArray(lastMessage.content)
          ? lastMessage.content
          : [{ type: 'text' as const, text: lastMessage.content }]
        const hasSystemCommand = lastContent.some(
          (content) => content.type === 'text' && (content.text.includes('<system-command>') || content.text.includes('<system-reminder>'))
        )

        if (hasSystemCommand) {
          // Add system reminder to initial user content
          initialUserContent.push(...lastContent)
          // Remove from conversation history to avoid duplication
          this.apiConversationHistory.pop()
        }
      }
    }

    // let imageBlocks: Anthropic.ImageBlockParam[] = this.responseFormatter.imageBlocks(images)
    await this.initiateTaskLoop(initialUserContent)
  }

  private async resumeTaskFromHistory() {
    const modifiedChatermMessages = await getChatermMessages(this.taskId)

    // Restore workspace assignment from persisted metadata. Constructor seeded
    // `this.workspace` to DEFAULT_WORKSPACE so any log/dispatch path running
    // before this point is safe; once metadata arrives we promote the value
    // to the persisted workspace (falling back to 'server' for legacy rows).
    try {
      const persisted = await getTaskMetadata(this.taskId)
      this.workspace = normaliseWorkspace(persisted.workspace)
      this.dbContext = this.workspace === 'database' && hasValidDbContext(persisted.db_context) ? (persisted.db_context as DbTaskContext) : undefined
    } catch (error) {
      logger.warn('Failed to restore workspace from metadata, defaulting to server', {
        event: 'agent.task.workspace_restore_failed',
        taskId: this.taskId,
        error
      })
      this.workspace = DEFAULT_WORKSPACE
      this.dbContext = undefined
    }

    // Remove incomplete api_req_started (no cost and no cancel reason indicates interrupted request)
    const lastApiReqStartedIndex = findLastIndex(modifiedChatermMessages, (m) => m.type === 'say' && m.say === 'api_req_started')
    let needsRewrite = false
    if (lastApiReqStartedIndex !== -1) {
      const lastApiReqStarted = modifiedChatermMessages[lastApiReqStartedIndex]
      const { cost, cancelReason }: ChatermApiReqInfo = JSON.parse(lastApiReqStarted.text || '{}')
      if (cost === undefined && cancelReason === undefined) {
        modifiedChatermMessages.splice(lastApiReqStartedIndex, 1)
        needsRewrite = true
      }
    }

    if (needsRewrite) {
      await this.overwriteChatermMessages(modifiedChatermMessages)
      this.chatermMessages = await getChatermMessages(this.taskId)
    } else {
      this.chatermMessages = modifiedChatermMessages
    }
    this.apiConversationHistory = await getSavedApiConversationHistory(this.taskId)
    await this.clearEphemeralToolResults()
    await this.contextManager.initializeContextHistory(this.taskId)

    // Restore conversationHistoryDeletedRange from the latest message that carries it.
    // Previously injected via historyItem; now recovered from persisted UI messages.
    for (let i = this.chatermMessages.length - 1; i >= 0; i--) {
      if (this.chatermMessages[i].conversationHistoryDeletedRange) {
        this.conversationHistoryDeletedRange = this.chatermMessages[i].conversationHistoryDeletedRange
        break
      }
    }

    this.isInitialized = true
    this.resolveDbReady()

    // Wait for user to send a message to continue
    const { text, contentParts } = await this.ask('resume_task', '', false)

    // TODO:support only chip or image input
    if (text) {
      await this.saveUserMessage(text, contentParts)

      // If last API message is user, remove it (API requires user/assistant alternation)
      let userContent: UserContent = [{ type: 'text', text }]

      await this.initiateTaskLoop(userContent)
    }
  }

  private async initiateTaskLoop(userContent: UserContent): Promise<void> {
    let nextUserContent = userContent
    while (!this.abort) {
      const didEndLoop = await this.recursivelyMakeChatermRequests(nextUserContent)

      //const totalCost = this.calculateApiCost(totalInputTokens, totalOutputTokens)
      if (didEndLoop) {
        // For now a task never 'completes'. This will only happen if the user hits max requests and denies resetting the count.
        //this.say("task_completed", `Task completed. Total API usage cost: ${totalCost}`)
        break
      } else {
        nextUserContent = [
          {
            type: 'text',
            text: this.responseFormatter.noToolsUsed()
          }
        ]
        this.consecutiveMistakeCount++
      }
    }
  }

  /**
   * Update the DB connection context for an active database-workspace task.
   * Discards the cached DB session so the next tool invocation opens a fresh
   * connection against the new asset/database/schema.
   */
  updateDbContext(newContext: DbTaskContext): void {
    if (this.workspace !== 'database') return
    this.dbContext = newContext
    if (this.dbAiSession) {
      void closeSessionsOwnedBy({ type: 'task', taskId: this.taskId }).catch(() => undefined)
      this.dbAiSession = undefined
    }
    void setTaskWorkspace(this.taskId, 'database', newContext).catch(() => undefined)
  }

  async abortTask() {
    this.abort = true // will stop any autonomously running promises
    this.pendingInjectedMessages = []
    this.cancelSubagents?.()
    this.backgroundCommands.stopAll()
    this.remoteTerminalManager.disposeAll()
    // Clean up command contexts to prevent stale IPC references
    Task.clearCommandContextsForTask(this.taskId)
    // Release any DB-AI independent sessions owned by this task. Fire and
    // forget: the cleanup is best-effort and must not block abort.
    if (this.workspace === 'database') {
      void closeSessionsOwnedBy({ type: 'task', taskId: this.taskId }).catch(() => undefined)
      this.dbAiSession = undefined
    }
  }

  /** Stop one command the user picked in the background command list */
  stopBackgroundCommand(id: string): void {
    this.backgroundCommands.stop(id)
  }

  async gracefulAbortTask() {
    this.gracefulCancel = true
    this.pendingInjectedMessages = []
    this.cancelSubagents?.()
    // Don't set abort = true, so the main loop continues
    // Just stop the current process and the commands running in the background
    if (this.currentRunningProcess || this.backgroundCommands.size > 0) {
      this.backgroundCommands.stopAll()
      // Stop the current process but don't terminate the entire task
      this.remoteTerminalManager.disposeAll()
      // Clean up command contexts for this task
      Task.clearCommandContextsForTask(this.taskId)
    }
  }

  // Checkpoints

  async saveCheckpoint(isAttemptCompletionMessage: boolean = false) {
    // Set isCheckpointCheckedOut to false for all checkpoint_created messages
    this.chatermMessages.forEach((message) => {
      if (message.say === 'checkpoint_created') {
        message.isCheckpointCheckedOut = false
      }
    })

    if (!isAttemptCompletionMessage) {
      // ensure we aren't creating a duplicate checkpoint
      const lastMessage = this.chatermMessages.at(-1)
      if (lastMessage?.say === 'checkpoint_created') {
        return
      }
    } else {
      // attempt completion requires checkpoint to be sync so that we can present button after attempt_completion
      // For attempt_completion, find the last completion_result message and set its checkpoint hash. This will be used to present the 'see new changes' button
      const lastCompletionResultMessage = findLast(this.chatermMessages, (m) => m.say === 'completion_result' || m.ask === 'completion_result')
      if (lastCompletionResultMessage) {
        // lastCompletionResultMessage.lastCheckpointHash = commitHash
        await this.saveChatermMessagesAndUpdateHistory()
      }
    }
  }

  private truncateCommandOutput(output: string): string {
    const MAX_OUTPUT_LENGTH = 8000
    const HEAD_LENGTH = 2000
    const TAIL_LENGTH = 6000
    const headLines = 50
    const tailLines = 150

    if (output.length <= MAX_OUTPUT_LENGTH) {
      return output
    }

    const lines = output.split('\n')
    const totalLines = lines.length

    if (totalLines <= headLines + tailLines) {
      const headPart = output.substring(0, HEAD_LENGTH)
      const tailPart = output.substring(output.length - TAIL_LENGTH)
      const truncatedBytes = output.length - HEAD_LENGTH - TAIL_LENGTH
      return `${headPart}\n\n${formatMessage(this.messages.outputTruncatedChars, { count: truncatedBytes })}\n\n${tailPart}`
    }

    const headPart = lines.slice(0, headLines).join('\n')
    const tailPart = lines.slice(-tailLines).join('\n')
    const truncatedLines = totalLines - headLines - tailLines

    return `${headPart}\n\n${formatMessage(this.messages.outputTruncatedLines, { count: truncatedLines })}\n\n${tailPart}`
  }

  private summarizeNotification(text: string, maxLength = 140): string {
    const normalized = text.replace(/\s+/g, ' ').trim()
    if (normalized.length <= maxLength) return normalized
    return `${normalized.slice(0, maxLength - 1)}…`
  }

  /**
   * Execute command tool on local host
   */
  /**
   * Open the OUTPUT block before the command runs so its run time is visible even without output.
   * Returns the start time used for the duration recorded by finalizeCommandOutput.
   */
  private async openCommandOutput(hostInfo?: HostInfo): Promise<number> {
    try {
      await this.say('command_output', '', true, hostInfo)
    } catch (error) {
      // A cancelled task must not go on to start the command; only display failures are tolerated
      if (this.abort) throw error
      logger.error('Error while opening command output', { error: error })
    }
    return Date.now()
  }

  /**
   * Finalize the OUTPUT block of the command that just finished, recording its run time
   */
  private async finalizeCommandOutput(startedAt: number, endedAt: number, hostInfo?: HostInfo): Promise<void> {
    const lastMessage = this.chatermMessages.at(-1)
    if (lastMessage?.say === 'command_output') {
      lastMessage.commandDurationMs = endedAt - startedAt
      await this.say('command_output', lastMessage.text, false, hostInfo)
    }
  }

  /**
   * Show a local command as running, so the user can send it input, interrupt it or move it to the background.
   * Returns the function that ends the tracking once the command is finished or in the background.
   */
  private trackLocalCommand(
    process: LocalCommandProcess,
    command: string,
    startedAt: number,
    onBackground: () => void,
    options?: {
      llmCaller?: (command: string, output: string, locale: string) => Promise<InteractionResult>
      userLocale?: string
      onForceTerminate?: () => void
    }
  ): () => void {
    const commandId = generateCommandId(this.taskId)
    const activity = { commandId, taskId: this.taskId, startedAt, lastOutputAt: null, canBackground: true }
    let tracking = true

    // Same prompt detection as remote commands: a sudo password prompt in the output
    // pauses detection and shows the masked input in the dialog instead of hanging.
    const detector = new InteractionDetector(command, commandId, options?.userLocale ? { userLocale: options.userLocale } : undefined, this.taskId)
    if (options?.llmCaller) {
      detector.setLlmCaller(options.llmCaller)
    }
    detector.on('interaction-needed', (request) => {
      broadcastInteractionNeeded(request)
    })
    detector.on('interaction-suppressed', (data: { commandId: string }) => {
      broadcastInteractionSuppressed(data.commandId)
    })
    const interruptProcess = () => {
      if (process.interrupt) {
        process.interrupt()
      } else if (process.stdin) {
        process.stdin.write('\x03')
      } else {
        process.kill()
      }
    }
    detector.on('tui-detected', (data: { commandId: string; taskId?: string; message: string; isShellSpawning?: boolean }) => {
      broadcastTuiDetected(data.commandId, data.message, data.taskId)
      if (data.isShellSpawning) {
        process.stdin?.write('exit\n')
      }
      interruptProcess()
      setTimeout(() => {
        if (tracking) process.kill()
      }, 1500)
    })
    detector.on('alternate-screen-entered', (data: { commandId: string; taskId?: string; autoCancel: boolean }) => {
      const message = data.autoCancel
        ? 'TUI program detected. Please interact directly in the terminal.'
        : 'Full-screen program detected. Please interact directly in the terminal.'
      broadcastAlternateScreenEntered(data.commandId, message, data.taskId)
    })
    process.on('line', (chunk: string) => {
      if (tracking) detector.onOutput(chunk)
    })

    const stopTracking = () => {
      if (!tracking) return
      tracking = false
      detector.dispose()
      Task.unregisterCommandContext(commandId)
      broadcastInteractionClosed(commandId)
      broadcastCommandActivity({ ...activity, running: false })
    }

    Task.registerCommandContext({
      commandId,
      taskId: this.taskId,
      sendInput: async (input: string) => {
        if (!process.stdin) {
          return { success: false, error: 'Command input is not writable', code: 'not-writable' }
        }
        process.stdin.write(input)
        return { success: true }
      },
      cancel: () => {
        // On a pty, Ctrl+C interrupts the foreground command like a user pressing it;
        // a pipe-backed process has no terminal, so it is killed instead
        interruptProcess()
        return { success: true }
      },
      forceTerminate: () => {
        process.kill()
        const forceKillTimer = setTimeout(() => {
          process.kill('SIGKILL')
        }, FORCE_KILL_GRACE_MS)
        const clearForceKillTimer = () => clearTimeout(forceKillTimer)
        process.once('completed', clearForceKillTimer)
        process.once('error', clearForceKillTimer)
        options?.onForceTerminate?.()
        stopTracking()
      },
      background: () => {
        stopTracking()
        onBackground()
        return { success: true }
      },
      onDismiss: () => detector.onDismiss(),
      onSuppress: () => detector.suppress(),
      onUnsuppress: () => detector.unsuppress(),
      onResume: () => detector.resume(),
      onInteractionSubmitted: () => detector.onInteractionSubmitted()
    })
    broadcastCommandActivity({ ...activity, running: true })
    return stopTracking
  }

  async executeLocalCommandTool(command: string, bashCommand = command): Promise<ToolResponse> {
    let result = ''
    let chunkTimer: NodeJS.Timeout | null = null

    // Get host info for local host (127.0.0.1) for multi-host identification
    const hostInfo = this.buildHostInfo('127.0.0.1')

    try {
      const terminal = await this.localTerminalManager.createTerminal()
      const startedAt = await this.openCommandOutput(hostInfo)
      const useBash = bashCommand !== command && path.basename(terminal.shell) === 'bash'
      const executedCommand = useBash ? bashCommand : command
      const userLocale = await this.getUserLocale()
      if (this.abort) throw new Error('Chaterm instance aborted')
      // A pty lets sudo and other programs that read from /dev/tty receive the
      // password typed into the interaction dialog, instead of hanging with no tty
      const process = this.localTerminalManager.runCommand(terminal, executedCommand, undefined, { allocatePty: true })

      // Store the current running process so it can receive interactive input
      this.currentRunningProcess = process

      // Chunked terminal output buffering
      const CHUNK_LINE_COUNT = 20
      const CHUNK_BYTE_SIZE = 2048 // 2KB
      const CHUNK_DEBOUNCE_MS = 100

      let outputBuffer: string[] = []
      let outputBufferSize: number = 0
      let chunkEnroute = false

      // Set once the user moves the command to the background; its later output goes there instead of the chat
      let background: BackgroundCommand | undefined
      let backgroundRequested = false
      let forceTerminated = false
      const stopTracking = this.trackLocalCommand(
        process,
        executedCommand,
        startedAt,
        () => {
          backgroundRequested = true
        },
        {
          llmCaller: this.createInteractionLlmCaller(),
          userLocale,
          onForceTerminate: () => {
            forceTerminated = true
          }
        }
      )

      const flushBuffer = async (force = false) => {
        if (forceTerminated) return
        if (!force && (background || chunkEnroute || outputBuffer.length === 0)) {
          return
        }
        outputBuffer = []
        outputBufferSize = 0
        chunkEnroute = true
        try {
          // Send the complete output up to now, for the frontend to replace entirely
          // Include host info for multi-host identification
          await this.say('command_output', result, true, hostInfo)
        } catch (error) {
          logger.error('Error while saying for command output', { error: error }) // Log error
        } finally {
          chunkEnroute = false
          // If more output accumulated while chunkEnroute, flush again
          if (outputBuffer.length > 0) {
            await flushBuffer()
          }
        }
      }

      const scheduleFlush = () => {
        if (chunkTimer) {
          clearTimeout(chunkTimer)
        }
        chunkTimer = setTimeout(async () => await flushBuffer(), CHUNK_DEBOUNCE_MS)
      }

      process.on('line', async (line) => {
        if (forceTerminated) return
        if (background) {
          this.backgroundCommands.append(background, line)
          return
        }
        result += line
        outputBuffer.push(line)
        outputBufferSize += Buffer.byteLength(line, 'utf8')

        // Flush if buffer is large enough
        if (outputBuffer.length >= CHUNK_LINE_COUNT || outputBufferSize >= CHUNK_BYTE_SIZE) {
          await flushBuffer()
        } else {
          scheduleFlush()
        }
      })

      let completed = false
      process.once('completed', async () => {
        completed = true
        stopTracking()
        if (background) {
          this.backgroundCommands.finish(background)
          return
        }
        if (this.currentRunningProcess === process) {
          this.currentRunningProcess = null
        }

        // Clear the timer and flush any remaining buffer
        if (chunkTimer) {
          clearTimeout(chunkTimer)
          chunkTimer = null
        }
        if (forceTerminated) return
        await flushBuffer(true)
      })

      process.on('error', async (error) => {
        completed = true
        stopTracking()
        if (background) {
          this.backgroundCommands.finish(background)
          return
        }
        if (this.currentRunningProcess === process) {
          this.currentRunningProcess = null
        }

        // Clear the timer and flush any remaining buffer
        if (chunkTimer) {
          clearTimeout(chunkTimer)
          chunkTimer = null
        }
        if (forceTerminated) return
        result += `\nError: ${error.message}`
        await flushBuffer(true)
      })

      // Wait for completion
      await new Promise<void>((resolve) => {
        const checkCompletion = () => {
          if (completed || backgroundRequested || forceTerminated) {
            resolve()
          } else {
            setTimeout(checkCompletion, 100)
          }
        }
        checkCompletion()
      })
      const endedAt = Date.now()
      if (forceTerminated) {
        this.currentRunningProcess = null
        if (chunkTimer) {
          clearTimeout(chunkTimer)
          chunkTimer = null
        }
        throw new Error('Chaterm instance aborted')
      }
      if (!completed) {
        background = this.backgroundCommands.add(command, '127.0.0.1', () => process.kill())
        this.currentRunningProcess = null
        // A flush still scheduled does nothing once the command is in the background, so show the latest output now
        await flushBuffer(true)
      }

      // Wait for a short delay to ensure all messages are sent to the webview
      // This delay allows time for non-awaited promises to be created and
      // for their associated messages to be sent to the webview, maintaining
      // the correct order of messages
      await new Promise((resolve) => setTimeout(resolve, 100))

      await this.finalizeCommandOutput(startedAt, endedAt, hostInfo)

      if (!background) {
        const modelOutput = await this.filterCommandOutputForModel(command, result)
        return `${this.messages.commandExecutedOutput}${modelOutput.length > 0 ? `\nOutput:\n${modelOutput}` : ''}`
      } else {
        return `${this.messages.commandMovedToBackground}${result.length > 0 ? `${this.messages.commandHereIsOutput}${result}` : ''}`
      }
    } catch (error) {
      logger.error('Error executing local command', { error: error })
      this.currentRunningProcess = null
      return `Local command execution failed: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  async executeCommandTool(command: string, ip: string): Promise<ToolResponse> {
    const response = await this.runCommandTool(command, ip)
    // Git prints remote URLs, which may carry a token; keep it away from the model.
    return typeof response === 'string' && /\bgit\b/.test(command) ? redactUrlCredentials(response) : response
  }

  private async runCommandTool(command: string, ip: string): Promise<ToolResponse> {
    let bashCommand = command
    if (this.unattendedRun && this.unattendedRun.allowWrites !== true) {
      const checked = prepareReadOnlyExecution(command, (nested) => this.allowsNestedQuery(nested))
      if (!checked || !this.supportsReadOnlyCommands(ip, command)) {
        this.unattendedRun.onBlockedCommand(command)
        return this.responseFormatter.toolError('Refused: command or target is not supported in read-only mode.')
      }
      bashCommand = checked
    }
    // If it's local host, use local execution
    if (this.isLocalHost(ip)) {
      return this.executeLocalCommandTool(command, bashCommand)
    }

    // If it's K8S host, use K8S agent execution
    if (this.isK8sHost(ip)) {
      return this.executeK8sCommandTool(command, ip)
    }

    let result = ''
    let chunkTimer: NodeJS.Timeout | null = null

    // Get host info for multi-host identification (assign stable color per host)
    const hostInfo = this.buildHostInfo(ip)

    try {
      const terminalInfo = await this.connectTerminal(ip)
      if (!terminalInfo) {
        const hostLabel = ip || 'unknown'
        const failedMsg = this.messages.sshConnectionFailed
          ? formatMessage(this.messages.sshConnectionFailed, { host: hostLabel })
          : `服务器连接失败(${hostLabel})`
        await this.ask('ssh_con_failed', failedMsg, false)
        await this.abortTask()
        return 'Failed to connect to terminal'
      }
      terminalInfo.terminal.show()
      const userLocale = await this.getUserLocale()
      const startedAt = await this.openCommandOutput(hostInfo)
      const process = this.remoteTerminalManager.runCommand(terminalInfo, bashCommand, undefined, {
        taskId: this.taskId,
        enableInteraction: true,
        llmCaller: this.createInteractionLlmCaller(),
        userLocale
      })

      // Store the current running process so it can receive interactive input
      this.currentRunningProcess = process

      // Chunked terminal output buffering
      const CHUNK_LINE_COUNT = 20
      const CHUNK_BYTE_SIZE = 2048 // 2KB
      const CHUNK_DEBOUNCE_MS = 100

      let outputBuffer: string[] = []
      let outputBufferSize: number = 0
      let chunkEnroute = false

      // Set once the user moves the command to the background; its later output goes there instead of the chat
      let background: BackgroundCommand | undefined

      const flushBuffer = async (force = false) => {
        if (!force && (background || chunkEnroute || outputBuffer.length === 0)) {
          return
        }
        // const chunk = outputBuffer.join('\n')
        outputBuffer = []
        outputBufferSize = 0
        chunkEnroute = true
        try {
          // Send the complete output up to now, for the frontend to replace entirely
          // Include host info for multi-host identification
          await this.say('command_output', result, true, hostInfo)
        } catch (error) {
          logger.error('Error while saying for command output', { error: error }) // Log error
        } finally {
          chunkEnroute = false
          // If more output accumulated while chunkEnroute, flush again
          if (outputBuffer.length > 0) {
            await flushBuffer()
          }
        }
      }

      const scheduleFlush = () => {
        if (chunkTimer) {
          clearTimeout(chunkTimer)
        }
        chunkTimer = setTimeout(async () => await flushBuffer(), CHUNK_DEBOUNCE_MS)
      }

      process.on('line', async (line) => {
        if (background) {
          this.backgroundCommands.append(background, line + '\n')
          return
        }
        result += line + '\n'
        outputBuffer.push(line)
        outputBufferSize += Buffer.byteLength(line, 'utf8')

        // Flush if buffer is large enough
        if (outputBuffer.length >= CHUNK_LINE_COUNT || outputBufferSize >= CHUNK_BYTE_SIZE) {
          await flushBuffer()
        } else {
          scheduleFlush()
        }
      })

      let completed = false
      process.once('completed', async () => {
        completed = true
        if (background) {
          this.backgroundCommands.finish(background)
          return
        }

        // Clear the current running process reference
        this.currentRunningProcess = null

        // Flush any remaining buffered output
        if (outputBuffer.length > 0) {
          if (chunkTimer) {
            clearTimeout(chunkTimer)
            chunkTimer = null
          }
          await flushBuffer(true)
        }
      })

      process.once('no_shell_integration', async () => {
        await this.say('shell_integration_warning')
      })

      logger.debug('Waiting for command process completion', {
        event: 'agent.task.execute_command.wait',
        taskId: this.taskId
      })
      const backgrounded = new Promise<void>((resolve) => process.once('backgrounded', resolve))
      await Promise.race([process, backgrounded])
      const endedAt = Date.now()
      if (!completed) {
        background = this.backgroundCommands.add(command, ip, () => process.stopBackground())
        this.currentRunningProcess = null
        // Nobody awaits the command any more, so its failure only ends the background entry
        const entry = background
        process.catch(() => {
          this.backgroundCommands.finish(entry)
        })
        // A flush still scheduled does nothing once the command is in the background, so show the latest output now
        await flushBuffer(true)
      }
      logger.debug('Command process completed', {
        event: 'agent.task.execute_command.complete',
        taskId: this.taskId
      })

      // Wait for a short delay to ensure all messages are sent to the webview
      // This delay allows time for non-awaited promises to be created and
      // for their associated messages to be sent to the webview, maintaining
      // the correct order of messages
      await new Promise((resolve) => setTimeout(resolve, 100))

      await this.finalizeCommandOutput(startedAt, endedAt, hostInfo)
      result = result.trim()

      if (!background) {
        const modelOutput = await this.filterCommandOutputForModel(command, result)
        return `${this.messages.commandExecutedOutput}${modelOutput.length > 0 ? `\nOutput:\n${modelOutput}` : ''}`
      } else {
        return `${this.messages.commandMovedToBackground}${result.length > 0 ? `${this.messages.commandHereIsOutput}${result}` : ''}`
      }
    } catch (err) {
      // The named host is unknown or ambiguous: report it to the model and keep the task running.
      if (err instanceof HostResolutionError) {
        return this.responseFormatter.toolError(err.message)
      }
      // Clear the current running process reference on error
      this.currentRunningProcess = null

      // Clear any pending timer to prevent additional command_output messages
      if (chunkTimer) {
        clearTimeout(chunkTimer)
        chunkTimer = null
      }

      // Check if this is a graceful cancel with partial output
      if (this.gracefulCancel && result && result.trim()) {
        return `Command was gracefully cancelled with partial output.${result.length > 0 ? `\nPartial Output:\n${result}` : ''}`
      }

      // Original error handling logic
      await this.ask('ssh_con_failed', err instanceof Error ? err.message : String(err), false)
      await this.abortTask()
      return `SSH connection failed: ${err instanceof Error ? err.message : String(err)}`
    }
  }

  // Check if the tool should be auto-approved based on the settings
  // Returns bool for most tools, and tuple for tools with nested settings
  shouldAutoApproveTool(toolName: ToolUseName): boolean | [boolean, boolean] {
    // DB-AI workspace hard rule (docs/database_ai.md §9.5.1):
    //   - DB tools never go through command approval.
    //   - AutoApprovalSettings is intentionally NOT consulted here; the
    //     only safety mechanisms for DB tools are the read-only guard,
    //     row caps, query timeouts, and workspace gate — all enforced
    //     unconditionally in the dispatch handlers below.
    //   - Returning `false` here also prevents any accidental "auto-approve
    //     command" path from being reached in the database workspace.
    if (this.workspace === 'database') {
      return false
    }
    if (this.autoApprovalSettings.enabled) {
      switch (toolName) {
        case 'execute_command':
          return [this.autoApprovalSettings.actions.executeSafeCommands ?? false, this.autoApprovalSettings.actions.executeAllCommands ?? false]
        default:
          logger.debug(`[AutoApproval] Tool ${toolName} not in auto-approval list, returning false`)
          break
      }
    } else {
      logger.debug(`[AutoApproval] Auto-approval disabled, returning false`)
    }
    return false
  }

  private formatErrorWithStatusCode(error: unknown): string {
    const errorObj = error as { status?: number; statusCode?: number; response?: { status?: number }; message?: string }
    const statusCode = errorObj?.status || errorObj?.statusCode || (errorObj?.response && errorObj.response.status)
    let message = errorObj?.message ?? JSON.stringify(serializeError(error), null, 2)

    // Sanitize credentials that may appear in API error messages (e.g. "apikey: xxx")
    message = message.replace(
      /\b(api[-_]?key|token|password|secret|authorization|bearer)(?::?\s+)([^\s"',]{8,})/gi,
      (_m, label: string, value: string) => `${label}: ${value.slice(0, 4)}***${value.slice(-4)}`
    )

    // Only prepend the statusCode if it's not already part of the message
    const detail = statusCode && !message.includes(statusCode.toString()) ? `${statusCode} - ${message}` : message
    return isAuthenticationError(error) ? `${this.messages.authErrorGuidance}\n\n${detail}` : detail
  }

  async *attemptApiRequest(previousApiReqIndex: number): ApiStream {
    // Build system prompt
    let systemPrompt = await this.buildSystemPrompt()
    const userLocale = await this.getUserLocale()
    this.contextManager.setLanguage(userLocale)

    // Notify the user before the potentially slow truncation + summarization process.
    const needsContextTruncation = this.contextManager.needsTruncation(this.chatermMessages, this.api, previousApiReqIndex)
    if (needsContextTruncation) {
      await this.say('context_truncated', JSON.stringify({ status: 'compressing', contextWindow: this.api.getModel().info.contextWindow }), true)
    }

    const contextManagementMetadata = await this.contextManager.getNewContextMessagesAndMetadata(
      this.apiConversationHistory,
      this.chatermMessages,
      this.api,
      this.conversationHistoryDeletedRange,
      previousApiReqIndex,
      this.taskId,
      () => this.abort
    )

    // The user stopped the task while the history was being summarized: send nothing.
    if (this.abort) {
      return
    }

    if (contextManagementMetadata.updatedConversationHistoryDeletedRange) {
      this.conversationHistoryDeletedRange = contextManagementMetadata.conversationHistoryDeletedRange
      await this.saveChatermMessagesAndUpdateHistory() // saves task history item which we use to keep track of conversation history deleted range
      logger.info('Context window truncated', {
        event: 'context.truncated',
        taskId: this.taskId,
        deletedRange: contextManagementMetadata.conversationHistoryDeletedRange
      })
    }

    if (needsContextTruncation) {
      await this.say('context_truncated', JSON.stringify({ status: 'completed', contextWindow: this.api.getModel().info.contextWindow }), false)
    }

    // Apply summarizeUpToTs filter if specified
    let conversationHistory = contextManagementMetadata.truncatedConversationHistory
    if (this.summarizeUpToTs !== undefined) {
      conversationHistory = this.contextManager.filterConversationHistoryByTimestamp(conversationHistory, this.chatermMessages, this.summarizeUpToTs)
      this.summarizeUpToTs = undefined
    }

    // Drop assistant turns that only contain malformed markup so the model does
    // not keep imitating its own broken output.
    conversationHistory = this.dropNonActionableAssistantMessages(conversationHistory)

    // Normalize tool_result and legacy file_ref blocks into text-only content
    // so that downstream provider adapters see only supported block types.
    conversationHistory = this.normalizeToolResultsForApi(conversationHistory)
    conversationHistory = this.mergeConsecutiveSameRoleMessages(conversationHistory)

    mark('chaterm/agent/willCallAPI')
    let stream = this.api.createMessage(systemPrompt, conversationHistory)

    const iterator = stream[Symbol.asyncIterator]()

    try {
      // awaiting first chunk to see if it will throw an error
      this.isWaitingForFirstChunk = true
      const firstChunk = await iterator.next()
      mark('chaterm/agent/firstToken')
      yield firstChunk.value
      this.isWaitingForFirstChunk = false
      this.didRetryContextOverflow = false
    } catch (error) {
      // The conversation no longer fits the model: compact it and send the request once more before involving the user.
      if (!this.didRetryContextOverflow && !this.abort && isContextWindowExceededError(error)) {
        this.didRetryContextOverflow = true
        logger.warn('Context window exceeded, compacting and retrying', { event: 'agent.task.context_overflow.retry', taskId: this.taskId })
        this.contextManager.requestTruncation()
        yield* this.attemptApiRequest(previousApiReqIndex)
        return
      }

      const errorMessage = this.formatErrorWithStatusCode(error)

      const { response } = await this.ask('api_req_failed', errorMessage, false)

      if (response !== 'yesButtonClicked') {
        // this will never happen since if noButtonClicked, we will clear current task, aborting this instance
        throw new Error('API request failed')
      }

      await this.say('api_req_retried')
      // delegate generator output from the recursive call
      yield* this.attemptApiRequest(previousApiReqIndex)
      return
    }

    // no error, so we can continue to yield all remaining chunks
    // (needs to be placed outside of try/catch since it we want caller to handle errors not with api_req_failed as that is reserved for first chunk failures only)
    // this delegates to another generator or iterable object. In this case, it's saying "yield all remaining values from this iterator". This effectively passes along all subsequent chunks from the original stream.
    yield* iterator
  }

  async presentAssistantMessage() {
    if (this.abort) {
      throw new Error('Chaterm instance aborted')
    }

    if (this.presentAssistantMessageLocked) {
      this.presentAssistantMessageHasPendingUpdates = true
      return
    }
    this.presentAssistantMessageLocked = true
    this.presentAssistantMessageHasPendingUpdates = false

    if (this.currentStreamingContentIndex >= this.assistantMessageContent.length) {
      // this may happen if the last content block was completed before streaming could finish. if streaming is finished, and we're out of bounds then this means we already presented/executed the last content block and are ready to continue to next request
      if (this.didCompleteReadingStream) {
        this.userMessageContentReady = true
      }
      this.presentAssistantMessageLocked = false
      return
    }

    const block = cloneDeep(this.assistantMessageContent[this.currentStreamingContentIndex]) // need to create copy bc while stream is updating the array, it could be updating the reference block properties too
    switch (block.type) {
      case 'text': {
        await this.handleTextBlock(block)
        break
      }
      case 'tool_use':
        await this.handleToolUse(block)
        break
    }

    this.presentAssistantMessageLocked = false // this needs to be placed here, if not then calling this.presentAssistantMessage below would fail (sometimes) since it's locked
    if (!block.partial || this.didRejectTool || this.didAlreadyUseTool) {
      if (this.currentStreamingContentIndex === this.assistantMessageContent.length - 1) {
        this.userMessageContentReady = true // will allow pwaitfor to continue
      }

      this.currentStreamingContentIndex++

      if (this.currentStreamingContentIndex < this.assistantMessageContent.length) {
        this.presentAssistantMessage()
        return
      }
    }
    // block is partial, but the read stream may have finished
    if (this.presentAssistantMessageHasPendingUpdates) {
      this.presentAssistantMessage()
    }
  }

  async recursivelyMakeChatermRequests(userContent: UserContent): Promise<boolean> {
    if (this.abort) {
      throw new Error('Chaterm instance aborted')
    }

    // Before starting a new API request, flush any structured tool results
    // that were accumulated during the previous assistant turn into the
    // API conversation history as dedicated tool_result messages.
    await this.flushPendingToolResults()

    await this.drainInjectedMessages(userContent)

    // Check if user input needs todo creation (for subsequent conversations)
    await this.checkUserContentForTodo(userContent)

    await this.recordModelUsage()
    await this.handleConsecutiveMistakes(userContent)

    // Capture the index of the PREVIOUS (completed) api_req_started message
    // BEFORE prepareApiRequest creates a new one. The previous request carries
    // token usage data needed by ContextManager to decide whether to truncate.
    const previousApiReqIndex = findLastIndex(this.chatermMessages, (m) => m.say === 'api_req_started')

    await this.prepareApiRequest(userContent)

    try {
      return await this.processApiStreamAndResponse(previousApiReqIndex)
    } catch (error) {
      // this should never happen since the only thing that can throw an error is the attemptApiRequest,
      // which is wrapped in a try catch that sends an ask where if noButtonClicked, will clear current task and destroy this instance.
      //  However to avoid unhandled promise rejection, we will end this loop which will end execution of this instance (see startTask)
      return true // needs to be true so parent loop knows to end task
    }
  }

  private async recordModelUsage(): Promise<void> {
    const currentProviderId = this.apiProviderId ?? ((await getGlobalState('apiProvider')) as string)
    if (currentProviderId && this.api.getModel().id) {
      try {
        const chatSettings = await this.getChatSettings()
        // A resumed task has no in-memory mode yet. Read the persisted one before this request overwrites it,
        // so a switch made while the task was closed is still reported to the model.
        this.lastRequestMode ??= await this.modelContextTracker.getLastRecordedMode()
        this.modelContextTracker.recordModelUsage(currentProviderId, this.api.getModel().id, chatSettings?.mode)
      } catch {}
    }
  }

  private async handleConsecutiveMistakes(userContent: UserContent): Promise<void> {
    const isRepeatingToolCall = this.identicalToolCallCount >= MAX_IDENTICAL_TOOL_CALLS
    if (this.consecutiveMistakeCount < 3 && !isRepeatingToolCall) return

    if (this.autoApprovalSettings.enableNotifications) {
      showSystemNotification({
        subtitle: (texts) => texts.error,
        message: (texts) => texts.errorDetails
      })
    }

    const errorMessage = isRepeatingToolCall
      ? this.messages.repeatedToolCallError
      : this.api.getModel().id.includes('claude')
        ? this.messages.consecutiveMistakesErrorClaude
        : this.messages.consecutiveMistakesErrorOther

    const { response, text, contentParts } = await this.ask('mistake_limit_reached', errorMessage)

    if (response === 'messageResponse') {
      await this.saveUserMessage(text ?? '', contentParts)
      userContent.push({
        type: 'text',
        text: this.responseFormatter.tooManyMistakes(text)
      } as Anthropic.Messages.TextBlockParam)
    }

    this.consecutiveMistakeCount = 0
    this.identicalToolCallCount = 0
    this.lastToolCallSignature = undefined
  }

  /**
   * Count how many times in a row the model asked for exactly the same tool call.
   * Returns true once the limit is reached: the call is not run and the user is asked before the next request.
   */
  private isRepeatedToolCall(block: ToolUse): boolean {
    if (block.name === 'todo_write' || block.name === 'todo_read') return false
    const signature = `${block.name}:${JSON.stringify(block.params)}`
    if (signature === this.lastToolCallSignature) {
      this.identicalToolCallCount++
    } else {
      this.lastToolCallSignature = signature
      this.identicalToolCallCount = 1
    }
    return this.identicalToolCallCount >= MAX_IDENTICAL_TOOL_CALLS
  }

  private async prepareApiRequest(userContent: UserContent): Promise<void> {
    const userInputParts = this.consumeNextUserInputContentParts()

    // Process all content parts: images, docs, chats, and command chips
    const ephemeralBlocks = await this.processContentParts(userContent, userInputParts)
    if (ephemeralBlocks.length > 0) {
      userContent.push(...ephemeralBlocks)
    }

    await this.say(
      'api_req_started',
      JSON.stringify({
        request: userContent.map((block) => formatContentBlockToMarkdown(block)).join('\n\n') + '\n\nLoading...',
        contextWindow: this.api.getModel().info.contextWindow
      })
    )

    await this.handleFirstRequestCheckpoint()

    if (this.apiConversationHistory.length === 0) {
      const kbContext = await this.performKbSearch(userContent)
      if (kbContext) {
        userContent.push({ type: 'text', text: kbContext })
      }
    }

    const chatSettings = await this.getChatSettings()
    const mode = chatSettings?.mode
    if (mode) {
      if (this.lastRequestMode && this.lastRequestMode !== mode) {
        userContent.push({ type: 'text', text: this.responseFormatter.modeSwitched(this.lastRequestMode, mode) })
      }
      this.lastRequestMode = mode
    }

    const environmentDetails = await this.loadContext()
    userContent.push({ type: 'text', text: environmentDetails })

    await this.addToApiConversationHistory({
      role: 'user',
      content: userContent
    })
    telemetryService.captureApiRequestEvent(
      this.taskId,
      this.apiProviderId ?? (await getGlobalState('apiProvider')),
      this.api.getModel().id,
      'user',
      chatSettings?.mode
    )
    // Update API request message
    await this.updateApiRequestMessage(userContent)
  }

  /**
   * Process slash commands in user content and content parts.
   * Handles both built-in commands (e.g., /summary-to-doc) and knowledge base commands.
   * Returns cmdLines for knowledge base command content.
   */
  private async processSlashCommands(userContent: UserContent, contentParts?: ContentPart[]): Promise<void> {
    const MAX_COMMANDS = 5
    if (!contentParts) return

    this.summarizeUpToTs = undefined

    const commandChips = contentParts.filter((p) => p.type === 'chip' && p.chipType === 'command').slice(0, MAX_COMMANDS)
    if (commandChips.length === 0) return

    try {
      const userConfig = await getUserConfig()
      const isChinese = userConfig?.language === 'zh-CN'

      const MAX_DOC_BYTES = 256 * 1024

      for (const chip of commandChips) {
        const { command, path, summarizeUpToTs } = chip.ref
        let expandedContent = ''

        if (path) {
          try {
            const { content } = await this.readFile(path, MAX_DOC_BYTES)
            expandedContent = content
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e)
            logger.error(`[Task] Failed to read command file for "${command}"`, { error: msg })
            expandedContent = `[Error: Failed to load command file ${path}]`
          }
        } else {
          // Built-in command: get prompt content
          if (command === SLASH_COMMANDS.SUMMARY_TO_DOC) {
            if (summarizeUpToTs) {
              this.summarizeUpToTs = summarizeUpToTs
            }
            expandedContent = getSummaryToDocPrompt(isChinese)
          } else if (command === SLASH_COMMANDS.SUMMARY_TO_SKILL) {
            if (summarizeUpToTs) {
              this.summarizeUpToTs = summarizeUpToTs
            }
            expandedContent = getSummaryToSkillPrompt(isChinese)
          } else if (command === SLASH_COMMANDS.COMPACT) {
            // The next API request summarizes and truncates the history before it is sent.
            this.contextManager.requestTruncation()
            expandedContent = getCompactPrompt(isChinese)
          }
        }

        // Replace command text in all text blocks
        for (const block of userContent) {
          if (block.type === 'text' && block.text.includes(command)) {
            block.text = block.text.replaceAll(command, expandedContent)
            logger.debug('[DEBUG] after replacing command in block.text', { text: block.text })
          }
        }
      }
    } catch (error) {
      logger.error('[Task] Failed to process slash commands', { error: error })
    }
  }

  private async handleFirstRequestCheckpoint(): Promise<void> {
    const isFirstRequest = this.chatermMessages.filter((m) => m.say === 'api_req_started').length === 0
    if (!isFirstRequest) return

    await this.say('checkpoint_created')

    const lastCheckpointMessage = findLast(this.chatermMessages, (m) => m.say === 'checkpoint_created')
    if (lastCheckpointMessage) {
      await this.saveChatermMessagesAndUpdateHistory()
    }
  }

  private async updateApiRequestMessage(userContent: UserContent): Promise<void> {
    const lastApiReqIndex = findLastIndex(this.chatermMessages, (m) => m.say === 'api_req_started')
    this.chatermMessages[lastApiReqIndex].text = JSON.stringify({
      request: userContent.map((block) => formatContentBlockToMarkdown(block)).join('\n\n')
    } satisfies ChatermApiReqInfo)

    await this.saveChatermMessagesAndUpdateHistory()
    await this.postStateToWebview()
  }

  private async processApiStreamAndResponse(previousApiReqIndex: number): Promise<boolean> {
    for (let attempt = 0; ; attempt++) {
      const streamMetrics = this.createStreamMetrics()
      const messageUpdater = this.createMessageUpdater(streamMetrics)

      this.resetStreamingState()

      const stream = this.attemptApiRequest(previousApiReqIndex)

      const assistantMessage = await this.processStream(stream, streamMetrics, messageUpdater, () => this.attemptApiRequest(previousApiReqIndex))

      const isTruncated = this.shouldRetryTruncatedTurn()
      if (isTruncated) {
        await this.discardTruncatedToolUse()
      }

      await this.handleStreamUsageUpdate(streamMetrics, messageUpdater)

      if (isTruncated) {
        return await this.continueAfterTruncatedTurn(assistantMessage)
      }
      this.consecutiveTruncatedTurns = 0

      // A turn that came back with nothing usable changed nothing, so it is safe to ask again before giving up.
      const isEmpty = assistantMessage.length === 0 || !hasUsableAssistantContent(this.assistantMessageContent)
      // Asking again with the same input would be filtered again, so the user is told instead.
      if (isEmpty && this.streamFinishReason === 'content_filter') {
        return await this.handleContentFilteredResponse()
      }
      if (!isEmpty || attempt >= MAX_EMPTY_RESPONSE_RETRIES) {
        return await this.processAssistantResponse(assistantMessage)
      }
      logger.warn('Model returned no usable response, retrying', { event: 'agent.task.empty_response.retry', attempt })
      await this.dropPartialReasoningMessage()
      await this.waitBeforeRetry(attempt)
      if (this.abort) {
        throw new Error('Chaterm instance aborted')
      }
    }
  }

  /** True once the current turn contains a tool call that has run, is running, or is shown to the user as it streams. */
  private hasStartedToolUse(): boolean {
    return (
      this.didAlreadyUseTool ||
      this.didRejectTool ||
      this.assistantMessageContent.some((block) => block.type === 'tool_use' && (!block.partial || isAllowPartialTool(block.name)))
    )
  }

  /** A turn cut off by the output token limit before any tool call was complete is repeated with a hint to be concise. */
  private shouldRetryTruncatedTurn(): boolean {
    return (
      !this.abort && this.streamFinishReason === 'length' && this.consecutiveTruncatedTurns < MAX_OUTPUT_LIMIT_RETRIES && !this.hasStartedToolUse()
    )
  }

  /** Drop a tool call that was cut off part way, so it is never run with incomplete parameters. */
  private async discardTruncatedToolUse(): Promise<void> {
    this.consecutiveTruncatedTurns++
    await pWaitFor(() => !this.presentAssistantMessageLocked)
    this.outputTruncated = true
    if (this.assistantMessageContent.at(-1)?.type !== 'tool_use') return
    this.assistantMessageContent.pop()
    const lastMessage = this.chatermMessages.at(-1)
    if (lastMessage?.partial && lastMessage.type === 'ask') {
      this.chatermMessages.pop()
      await this.postStateToWebview()
    }
  }

  private async continueAfterTruncatedTurn(assistantMessage: string): Promise<boolean> {
    logger.warn('Response hit the output token limit before a tool call, retrying', {
      event: 'agent.task.output_limit.retry',
      attempt: this.consecutiveTruncatedTurns
    })
    // Let the cut-off text finish rendering before the next request starts.
    await pWaitFor(() => !this.presentAssistantMessageLocked)
    if (assistantMessage.length > 0) {
      await this.addToApiConversationHistory({ role: 'assistant', content: [{ type: 'text', text: assistantMessage }] })
    }
    return await this.recursivelyMakeChatermRequests([{ type: 'text', text: this.responseFormatter.outputTruncated() }])
  }

  /** The provider's safety filter blocked the response: say so and wait for the user to rephrase. */
  private async handleContentFilteredResponse(): Promise<boolean> {
    logger.warn('Response blocked by the provider content filter', { event: 'agent.task.content_filter' })
    await this.dropPartialReasoningMessage()
    const { response, text, contentParts } = await this.ask('mistake_limit_reached', this.messages.contentFilteredError)
    if (response !== 'messageResponse') {
      return false
    }
    await this.saveUserMessage(text ?? '', contentParts)
    return await this.recursivelyMakeChatermRequests([
      { type: 'text', text: formatMessage(this.messages.userProvidedFeedback, { feedback: text ?? '' }) }
    ])
  }

  /** Remove everything the current turn has shown so far, so a repeated request starts from a clean turn. */
  private async discardStreamedTurn(turnStartMessageCount: number): Promise<void> {
    await pWaitFor(() => !this.presentAssistantMessageLocked)
    this.chatermMessages.splice(turnStartMessageCount)
    this.resetStreamingState()
    await this.saveChatermMessagesAndUpdateHistory()
    await this.postStateToWebview()
  }

  /** Back off before repeating a model request: 1s, 2s, 4s. */
  private async waitBeforeRetry(attempt: number): Promise<void> {
    await setTimeoutPromise(1_000 * 2 ** attempt)
  }

  /** Remove the reasoning of a turn that is about to be requested again, so it does not prefix the retried turn. */
  private async dropPartialReasoningMessage(): Promise<void> {
    const lastMessage = this.chatermMessages.at(-1)
    if (lastMessage?.partial && lastMessage.say === 'reasoning') {
      this.chatermMessages.pop()
      await this.postStateToWebview()
    }
  }

  private createStreamMetrics() {
    return {
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalCost: undefined as number | undefined,
      didReceiveUsageChunk: false
    }
  }

  private createMessageUpdater(streamMetrics: StreamMetrics): MessageUpdater {
    const lastApiReqIndex = findLastIndex(this.chatermMessages, (m) => m.say === 'api_req_started')

    return {
      updateApiReqMsg: (cancelReason?: ChatermApiReqCancelReason, streamingFailedMessage?: string) => {
        this.chatermMessages[lastApiReqIndex].text = JSON.stringify({
          ...JSON.parse(this.chatermMessages[lastApiReqIndex].text || '{}'),
          tokensIn: streamMetrics.inputTokens,
          tokensOut: streamMetrics.outputTokens,
          cacheWrites: streamMetrics.cacheWriteTokens,
          cacheReads: streamMetrics.cacheReadTokens,
          cost:
            streamMetrics.totalCost ??
            calculateApiCostAnthropic(
              this.api.getModel().info,
              streamMetrics.inputTokens,
              streamMetrics.outputTokens,
              streamMetrics.cacheWriteTokens,
              streamMetrics.cacheReadTokens
            ),
          contextWindow: this.api.getModel().info.contextWindow,
          cancelReason,
          streamingFailedMessage
        } satisfies ChatermApiReqInfo)
      }
    }
  }

  private resetStreamingState(): void {
    this.currentStreamingContentIndex = 0
    this.assistantMessageContent = []
    this.didCompleteReadingStream = false
    this.userMessageContent = []
    this.userMessageContentReady = false
    this.didRejectTool = false
    this.didAlreadyUseTool = false
    this.outputTruncated = false
    this.presentAssistantMessageLocked = false
    this.presentAssistantMessageHasPendingUpdates = false
    // this.didAutomaticallyRetryFailedApiRequest = false
  }

  private async processStream(
    stream: ApiStream,
    streamMetrics: StreamMetrics,
    messageUpdater: MessageUpdater,
    retryStream?: () => ApiStream
  ): Promise<string> {
    let assistantMessage = ''
    let reasoningMessage = ''
    let nativeToolCall = false
    let retriesLeft = retryStream ? MAX_STREAM_RETRIES : 0
    const turnStartMessageCount = this.chatermMessages?.length ?? 0
    this.streamFinishReason = undefined
    this.isStreaming = true

    const abortStream = async (cancelReason: ChatermApiReqCancelReason, streamingFailedMessage?: string) => {
      await this.handleStreamAbort(assistantMessage, cancelReason, streamingFailedMessage, messageUpdater)
    }

    try {
      while (true) {
        try {
          for await (const chunk of stream) {
            if (!chunk) continue

            switch (chunk.type) {
              case 'usage':
                this.handleUsageChunk(chunk, streamMetrics)
                break
              case 'reasoning':
                reasoningMessage = await this.handleReasoningChunk(chunk, reasoningMessage)
                break
              case 'text':
                nativeToolCall ||= chunk.nativeToolCall === true
                assistantMessage = await this.handleTextChunk(chunk, assistantMessage, reasoningMessage, nativeToolCall)
                break
              case 'finish':
                this.streamFinishReason = chunk.reason
                break
            }

            if (await this.shouldInterruptStream(assistantMessage, abortStream)) {
              break
            }
          }
          break
        } catch (error) {
          // A stream that dropped before any text or tool call has produced nothing the
          // user acted on, so it is safe to request it again instead of failing the task.
          // Once text has streamed, only a transient error (rate limit, outage, dropped
          // connection) is retried, and only while no tool call has started.
          const hadText = assistantMessage.length > 0
          const canRetry = !hadText || (isTransientApiError(error) && !this.hasStartedToolUse())
          if (!retryStream || retriesLeft <= 0 || !canRetry || this.abort) {
            throw error
          }
          retriesLeft--
          logger.warn('Stream failed part way, retrying', {
            event: 'agent.task.stream.retry',
            retriesLeft,
            hadText,
            hadReasoning: reasoningMessage.length > 0
          })
          // Discard what the failed attempt showed so it does not prefix the retried turn.
          reasoningMessage = ''
          this.streamFinishReason = undefined
          if (hadText) {
            assistantMessage = ''
            nativeToolCall = false
            await this.discardStreamedTurn(turnStartMessageCount)
          } else {
            await this.dropPartialReasoningMessage()
          }
          await this.waitBeforeRetry(MAX_STREAM_RETRIES - retriesLeft - 1)
          if (this.abort) {
            throw error
          }
          stream = retryStream()
        }
      }
    } catch (error) {
      if (!this.abandoned) {
        await this.handleStreamError(error, abortStream)
      }
    } finally {
      this.isStreaming = false
    }

    return assistantMessage
  }

  private handleUsageChunk(chunk: ApiStreamUsageChunk, streamMetrics: StreamMetrics): void {
    streamMetrics.didReceiveUsageChunk = true
    streamMetrics.inputTokens += chunk.inputTokens
    streamMetrics.outputTokens += chunk.outputTokens
    streamMetrics.cacheWriteTokens += chunk.cacheWriteTokens ?? 0
    streamMetrics.cacheReadTokens += chunk.cacheReadTokens ?? 0
    streamMetrics.totalCost = chunk.totalCost
  }

  private async handleReasoningChunk(chunk: ApiStreamReasoningChunk, reasoningMessage: string): Promise<string> {
    reasoningMessage += chunk.reasoning
    if (!this.abort) {
      await this.say('reasoning', reasoningMessage, true)
    }
    return reasoningMessage
  }

  private async handleTextChunk(
    chunk: ApiStreamTextChunk,
    assistantMessage: string,
    reasoningMessage: string,
    nativeToolCall: boolean
  ): Promise<string> {
    if (reasoningMessage && assistantMessage.length === 0) {
      await this.say('reasoning', reasoningMessage, false)
    }

    assistantMessage += chunk.text
    const prevLength = this.assistantMessageContent.length

    this.assistantMessageContent = parseAssistantMessageV2(assistantMessage, { nativeToolCall })

    if (this.assistantMessageContent.length > prevLength) {
      this.userMessageContentReady = false
    }

    this.presentAssistantMessage()
    return assistantMessage
  }

  private async shouldInterruptStream(
    assistantMessage: string,
    abortStream: (cancelReason: ChatermApiReqCancelReason, streamingFailedMessage?: string) => Promise<void>
  ): Promise<boolean> {
    if (this.abort) {
      logger.debug('Aborting stream...', { event: 'agent.task.stream.abort' })
      if (!this.abandoned) {
        await abortStream('user_cancelled')
      }
      return true
    }

    if (this.didRejectTool) {
      assistantMessage += this.messages.responseInterruptedUserFeedback
      return true
    }

    if (this.didAlreadyUseTool) {
      assistantMessage += this.messages.responseInterruptedToolUse
      return true
    }

    return false
  }

  private async handleStreamAbort(
    assistantMessage: string,
    cancelReason: ChatermApiReqCancelReason,
    streamingFailedMessage: string | undefined,
    messageUpdater: MessageUpdater
  ): Promise<void> {
    const lastMessage = this.chatermMessages.at(-1)
    if (lastMessage && lastMessage.partial) {
      lastMessage.partial = false
      logger.debug('Updating partial message state', {
        event: 'agent.task.partial_message.finalize',
        messageType: lastMessage.type
      })
    }

    await this.addToApiConversationHistory({
      role: 'assistant',
      content: [
        {
          type: 'text',
          text:
            assistantMessage +
            `\n\n[${cancelReason === 'streaming_failed' ? this.messages.responseInterruptedApiError : this.messages.responseInterruptedUser}]`
        }
      ]
    })

    messageUpdater.updateApiReqMsg(cancelReason, streamingFailedMessage)
    await this.saveChatermMessagesAndUpdateHistory()

    // telemetryService.captureConversationTurnEvent(this.taskId, await getGlobalState('apiProvider'), this.api.getModel().id, 'assistant')

    this.didFinishAbortingStream = true
  }

  private async handleStreamError(
    error: unknown,
    abortStream: (cancelReason: ChatermApiReqCancelReason, streamingFailedMessage?: string) => Promise<void>
  ): Promise<void> {
    this.abortTask()
    const errorMessage = this.formatErrorWithStatusCode(error)
    await abortStream('streaming_failed', errorMessage)
    await this.reinitExistingTaskFromId(this.taskId)
  }

  private async handleStreamUsageUpdate(streamMetrics: StreamMetrics, messageUpdater: MessageUpdater): Promise<void> {
    if (!streamMetrics.didReceiveUsageChunk) {
      // Asynchronously get usage statistics
      this.api.getApiStreamUsage?.().then(async (apiStreamUsage) => {
        if (apiStreamUsage) {
          streamMetrics.inputTokens += apiStreamUsage.inputTokens
          streamMetrics.outputTokens += apiStreamUsage.outputTokens
          streamMetrics.cacheWriteTokens += apiStreamUsage.cacheWriteTokens ?? 0
          streamMetrics.cacheReadTokens += apiStreamUsage.cacheReadTokens ?? 0
          streamMetrics.totalCost = apiStreamUsage.totalCost
        }
        messageUpdater.updateApiReqMsg()
        await this.saveChatermMessagesAndUpdateHistory()
        await this.postStateToWebview()
      })
    }

    if (this.abort) {
      throw new Error('Chaterm instance aborted')
    }

    this.didCompleteReadingStream = true
    this.finalizePartialBlocks()

    messageUpdater.updateApiReqMsg()
    await this.saveChatermMessagesAndUpdateHistory()
    await this.postStateToWebview()
  }

  private finalizePartialBlocks(): void {
    const partialBlocks = this.assistantMessageContent.filter((block) => block.partial)
    partialBlocks.forEach((block) => {
      block.partial = false
    })

    if (partialBlocks.length > 0 && hasUsableAssistantContent(this.assistantMessageContent)) {
      this.presentAssistantMessage()
    }
  }

  private async processAssistantResponse(assistantMessage: string): Promise<boolean> {
    if (assistantMessage.length === 0 || !hasUsableAssistantContent(this.assistantMessageContent)) {
      return await this.handleEmptyAssistantResponse()
    }
    // telemetryService.captureConversationTurnEvent(this.taskId, await getGlobalState('apiProvider'), this.api.getModel().id, 'assistant')

    await this.addToApiConversationHistory({
      role: 'assistant',
      // Native tool calls are bridged as base64; the history keeps them readable for the model.
      content: [{ type: 'text', text: decodeNativeParamsInText(assistantMessage) }]
    })

    await pWaitFor(() => this.userMessageContentReady)

    return await this.recursivelyMakeChatermRequests(this.userMessageContent)
  }

  private async handleEmptyAssistantResponse(): Promise<boolean> {
    await this.say('error', this.messages.unexpectedApiResponse)

    await this.addToApiConversationHistory({
      role: 'assistant',
      content: [
        {
          type: 'text',
          text: this.messages.failureNoResponse
        }
      ]
    })

    return false
  }

  async loadContext(): Promise<string> {
    const environmentDetails = await this.getEnvironmentDetails()
    return environmentDetails
  }

  async getEnvironmentDetails() {
    let details = ''
    // Add current time information with timezone
    const now = new Date()
    const formatter = new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: true
    })
    const timeZone = formatter.resolvedOptions().timeZone
    const timeZoneOffset = -now.getTimezoneOffset() / 60 // Convert to hours and invert sign to match conventional notation
    const timeZoneOffsetStr = `${timeZoneOffset >= 0 ? '+' : ''}${timeZoneOffset}:00`
    details += `\n\n# ${this.messages.currentTimeTitle}:\n${formatter.format(now)} (${timeZone}, UTC${timeZoneOffsetStr})`

    const selectedHosts = await this.selectedHosts()
    const hosts = selectedHosts.map((h) => hostLabel(h, selectedHosts)).join(', ')
    details += `\n\n# ${this.messages.currentHostsTitle}:[${hosts}]\n\n`

    const backgroundReport = this.backgroundCommands.report({
      running: this.messages.backgroundCommandRunning,
      finished: this.messages.backgroundCommandFinished,
      stopped: this.messages.backgroundCommandStopped,
      omitted: this.messages.backgroundCommandOmitted,
      noNewOutput: this.messages.backgroundCommandNoNewOutput
    })
    if (backgroundReport) {
      details += `\n\n# ${this.messages.backgroundCommandsTitle}:\n${backgroundReport}`
    }

    // Files informations are not used for now because we can't get the current working directory of the hosts
    // for (const host of this.hosts) {
    //   if (host.assetType?.startsWith('person-switch-')) {
    //     continue
    //   }
    //   details += `\n\n# ${formatMessage(this.messages.hostWorkingDirectory, { host: host.host })}:\n`
    //   const res = await this.executeCommandInRemoteServer('ls -al', host.host)
    //   const processLsOutput = (output: string): string => {
    //     const lines = output.split('\n')
    //     const totalLine = lines[0]
    //     const fileLines = lines.slice(1).filter((line) => line.trim() !== '')
    //     const limitedLines = fileLines.slice(0, 200)
    //     let result = totalLine + '\n'
    //     result += limitedLines.join('\n')
    //     if (fileLines.length > 200) {
    //       result += formatMessage(this.messages.moreFilesNotShown, { count: fileLines.length - 200 })
    //     }
    //     return result
    //   }
    //   const processedOutput = processLsOutput(res)
    //   details += processedOutput
    // }

    // Add context window usage information
    const { contextWindow } = getContextWindowInfo(this.api)

    // Get the token count from the most recent API request to accurately reflect context management
    const getTotalTokensFromApiReqMessage = (msg: ChatermMessage) => {
      if (!msg.text) {
        return 0
      }
      try {
        const { tokensIn, tokensOut, cacheWrites, cacheReads } = JSON.parse(msg.text)
        return (tokensIn || 0) + (tokensOut || 0) + (cacheWrites || 0) + (cacheReads || 0)
      } catch (e) {
        return 0
      }
    }

    const modifiedMessages = combineApiRequests(combineCommandSequences(this.chatermMessages.slice(1)))
    const lastApiReqMessage = findLast(modifiedMessages, (msg) => {
      if (msg.say !== 'api_req_started') {
        return false
      }
      return getTotalTokensFromApiReqMessage(msg) > 0
    })

    const lastApiReqTotalTokens = lastApiReqMessage ? getTotalTokensFromApiReqMessage(lastApiReqMessage) : 0
    const usagePercentage = Math.round((lastApiReqTotalTokens / contextWindow) * 100)

    details += `\n\n# ${this.messages.contextWindowUsageTitle}:`
    details += `\n${formatMessage(this.messages.tokensUsed, {
      used: lastApiReqTotalTokens.toLocaleString(),
      total: (contextWindow / 1000).toLocaleString(),
      percentage: usagePercentage
    })}`

    return `<environment_details>\n${details.trim()}\n</environment_details>`
  }

  private async handleExecuteCommandToolUse(block: ToolUse) {
    let command: string | undefined = block.params.command
    let ip: string | undefined = block.params.ip
    const toolDescription = this.getToolDescription(block)
    const requiresApprovalRaw: string | undefined = block.params.requires_approval
    const requiresApprovalPerLLM = requiresApprovalRaw?.toLowerCase() === 'true'
    // Note: interactive parameter parsed but reserved for future use
    void block.params.interactive

    try {
      if (block.partial) {
        const shouldAutoApprove = this.shouldAutoApproveTool(block.name)
        logger.debug(`[Command Execution] Partial command, shouldAutoApprove: ${shouldAutoApprove}`)
        if (!shouldAutoApprove) {
          logger.debug(`[Command Execution] Asking for partial command approval`)
          await this.ask('command', this.removeClosingTag(block.partial, 'command', command), block.partial).catch(() => {})
        } else {
          logger.debug(`[Command Execution] Auto-approving partial command`)
        }
        return
      } else {
        if (!command) return this.handleMissingParam('command', toolDescription, 'execute_command')
        if (!ip) return this.handleMissingParam('ip', toolDescription, 'execute_command')
        if (!requiresApprovalRaw) return this.handleMissingParam('requires_approval', toolDescription, 'execute_command')
        command = decodeHtmlEntities(command)
        // Perform security check
        const securityCheck = await this.performCommandSecurityCheck(command, toolDescription)
        if (securityCheck.shouldReturn) {
          this.unattendedRun?.onBlockedCommand(command)
          return
        }
        const { needsSecurityApproval, securityMessage } = securityCheck

        this.consecutiveMistakeCount = 0
        let didAutoApprove = false
        const chatSettings = await this.getChatSettings()
        // The command card names the target host so the user knows where an approved command will run.
        const hostInfo = chatSettings?.mode === 'agent' ? this.buildHostInfo(ip) : undefined

        const ipList = ip.split(',')
        if (this.unattendedRun) {
          const needsApproval = requiresApprovalRaw.trim().toLowerCase() !== 'false'
          const refusal = this.getUnattendedCommandRefusal(this.unattendedRun, command, needsSecurityApproval, needsApproval, ipList)
          this.removeLastPartialMessageIfExistsWithType('ask', 'command')
          if (refusal) {
            await this.say('command_blocked', refusal, false)
            await this.pushToolResult(toolDescription, this.responseFormatter.toolError(refusal))
            this.unattendedRun.onBlockedCommand(command)
            await this.saveCheckpoint()
            return
          }
          await this.say('command', command, false, hostInfo)
          didAutoApprove = true
        } else if (chatSettings?.mode === 'cmd' || needsSecurityApproval) {
          // If security confirmation needed, show security warning first
          if (needsSecurityApproval) {
            this.removeLastPartialMessageIfExistsWithType('ask', 'command')
            await this.say('error', securityMessage, false)
          }

          // Unified user confirmation (including security confirmation and command execution confirmation)
          const didApprove = await this.askApproval(
            toolDescription,
            'command',
            command,
            { command, targetHosts: ip, toolName: 'execute_command' },
            hostInfo
          )
          if (!didApprove) {
            if (needsSecurityApproval) {
              await this.say('error', formatMessage(this.messages.userRejectedCommand, { command }), false)
            }
            await this.saveCheckpoint()
            return
          }

          // Only cmd mode returns directly, wait for frontend to execute command
          if (chatSettings?.mode === 'cmd') {
            // Wait for frontend to execute command and return result
            return
          }
          // In agent mode, continue executing subsequent logic
        }

        // Refresh before each command so changing approval preferences also affects active tasks.
        const latestAutoApprovalSettings: AutoApprovalSettings | undefined = await getGlobalState('autoApprovalSettings')
        if (latestAutoApprovalSettings) {
          this.autoApprovalSettings = {
            ...this.autoApprovalSettings,
            ...latestAutoApprovalSettings,
            actions: { ...this.autoApprovalSettings.actions, ...latestAutoApprovalSettings.actions }
          }
        }
        const autoApproveResult = this.shouldAutoApproveTool(block.name)
        let [autoApproveSafe, autoApproveAll] = Array.isArray(autoApproveResult) ? autoApproveResult : [autoApproveResult, false]

        // If security confirmation already passed, skip auto-approval logic
        if (this.unattendedRun) {
          // Already decided above.
        } else if (
          !needsSecurityApproval &&
          ((!requiresApprovalPerLLM && autoApproveSafe) || (requiresApprovalPerLLM && autoApproveSafe && autoApproveAll))
        ) {
          // In auto-approval mode, commands without security risks execute directly
          this.removeLastPartialMessageIfExistsWithType('ask', 'command')
          await this.say('command', command, false, hostInfo)
          didAutoApprove = true
        } else if (!needsSecurityApproval) {
          // Check if read-only commands can be auto-approved:
          // 1. Global setting: autoExecuteReadOnlyCommands enabled in preferences (read latest from global state)
          // 2. Session setting: user clicked "auto-approve read-only" button in this session
          const globalAutoExecuteReadOnly = latestAutoApprovalSettings?.actions?.autoExecuteReadOnlyCommands ?? true
          if (
            canAutoExecuteCommand(
              {
                ...this.autoApprovalSettings,
                enabled: false,
                actions: {
                  ...this.autoApprovalSettings.actions,
                  autoExecuteReadOnlyCommands: globalAutoExecuteReadOnly
                }
              },
              requiresApprovalPerLLM,
              this.readOnlyCommandsAutoApproved
            )
          ) {
            // Auto-approve read-only command
            const reason = globalAutoExecuteReadOnly ? 'global setting' : 'session auto-approval'
            logger.info(`[Command Execution] Auto-approving read-only command (${reason} enabled)`)
            this.removeLastPartialMessageIfExistsWithType('ask', 'command')
            await this.say('command', command, false, hostInfo)
            didAutoApprove = true
          } else {
            const didApprove = await this.askApproval(
              toolDescription,
              'command',
              command,
              { command, targetHosts: ip, toolName: 'execute_command' },
              hostInfo
            )
            logger.debug(`[Command Execution] User approval result: ${didApprove}`)
            if (!didApprove) {
              await this.saveCheckpoint()
              return
            }
            // Note: Session auto-approval is now triggered by the "autoApproveReadOnlyClicked" response
            // which is handled in askApproval method
          }
        }

        let timeoutId: NodeJS.Timeout | undefined
        if (didAutoApprove && this.autoApprovalSettings.enableNotifications) {
          timeoutId = setTimeout(() => {
            showSystemNotification({
              subtitle: (texts) => texts.commandRunning,
              message: (texts) => texts.commandRunningDetails
            })
          }, 30_000)
        }

        for (const singleIp of ipList) {
          const output = await this.executeCommandTool(command!, singleIp)
          await this.pushToolResult(toolDescription, output, {
            toolName: block.name,
            ip: singleIp
          })
        }
        if (timeoutId) {
          clearTimeout(timeoutId)
        }

        if (chatSettings?.mode === 'agent') {
          this.captureExecuteCommandUsage(command!)
        }

        // Record tool call to active todo
        try {
          await TodoToolCallTracker.recordToolCall(this.taskId, 'execute_command', {
            command: command!,
            ip: ip!
          })
        } catch (error) {
          logger.error('Failed to track tool call', { error: error })
          // Don't affect main functionality, only log error
        }

        await this.saveCheckpoint()
      }
    } catch (error) {
      await this.handleToolError(toolDescription, 'executing command', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleMissingParam(paramName: string, toolDescription: string, toolName: ToolUseName): Promise<void> {
    this.consecutiveMistakeCount++
    await this.pushToolResult(toolDescription, await this.sayAndCreateMissingParamError(toolName, paramName))
    return this.saveCheckpoint()
  }
  /**
   * Perform command security check
   * @param command Command to check
   * @param toolDescription Tool description, used for error reporting
   * @returns Security check result
   */
  private async performCommandSecurityCheck(
    command: string,
    toolDescription: string
  ): Promise<{
    needsSecurityApproval: boolean
    securityMessage: string
    shouldReturn: boolean
  }> {
    // Security check: verify if command is in blacklist
    const securityResult = this.commandSecurityManager.validateCommandSecurity(command)
    logger.debug('Command security validation completed', {
      event: 'agent.task.command_security.result',
      isAllowed: securityResult.isAllowed,
      requiresApproval: securityResult.requiresApproval,
      severity: securityResult.severity
    })

    // Identify if security confirmation is needed
    let needsSecurityApproval = false
    let securityMessage = ''

    if (!securityResult.isAllowed) {
      if (securityResult.requiresApproval) {
        // Dangerous command requiring user confirmation
        needsSecurityApproval = true
        securityMessage = `${this.messages.dangerousCommandDetected}\n${formatMessage(this.messages.securityReason, { reason: securityResult.reason })}\n${formatMessage(this.messages.securityDegree, { severity: securityResult.severity })}\n${this.messages.securityConfirmationRequired}\n\n${this.messages.securitySettingsLink}`
      } else {
        // Command that is directly blocked
        const blockedMessage = formatMessage(this.messages.commandBlocked, {
          command: command,
          reason: securityResult.reason
        })
        const fullBlockedMessage = `${blockedMessage}\n\n${this.messages.securitySettingsLink}`
        await this.say('command_blocked', fullBlockedMessage, false)
        // Return tool execution blocked result to LLM, use keyword to trigger security stop mechanism
        await this.pushToolResult(toolDescription, `command_blocked! ${blockedMessage}`)
        await this.saveCheckpoint()
        return { needsSecurityApproval: false, securityMessage: '', shouldReturn: true }
      }
    } else if (securityResult.requiresApproval) {
      // Command is allowed but requires user confirmation
      needsSecurityApproval = true
      securityMessage = `${this.messages.dangerousCommandDetected}\n${formatMessage(this.messages.securityReason, { reason: securityResult.reason })}\n${formatMessage(this.messages.securityDegree, { severity: securityResult.severity })}\n${this.messages.securityConfirmationRequired}\n\n${this.messages.securitySettingsLink}`
    }

    return { needsSecurityApproval, securityMessage, shouldReturn: false }
  }
  private getToolDescription(block: any): string {
    switch (block.name) {
      case 'execute_command':
        // Keep description concise; avoid embedding verbose "for" phrasing.
        return `[${block.name} '${block.params.command}']`
      case 'ask_followup_question':
        return `[${block.name} for '${block.params.question}']`
      case 'attempt_completion':
        return `[${block.name}]`
      case 'new_task':
        return `[${block.name} for creating a new task]`
      case 'condense':
        return `[${block.name}]`
      case 'report_bug':
        return `[${block.name}]`
      case 'use_mcp_tool':
        return `[${block.name} - ${block.params.server_name}/${block.params.tool_name}]`
      case 'access_mcp_resource':
        return `[${block.name} - ${block.params.server_name}:${block.params.uri}]`
      case 'kb_search':
        return `[${block.name} for '${block.params.query}']`
      case 'web_fetch':
        return `[${block.name} '${block.params.url}']`
      // DB-AI tools: surface the scoped identifiers so task-trace shows which
      // database/schema/table the call targets. Never include `sql` — that
      // may contain user-sensitive fragments.
      case 'list_databases':
        return `[${block.name}]`
      case 'list_schemas':
        return `[${block.name}${block.params.database ? ` ${block.params.database}` : ''}]`
      case 'list_tables':
      case 'describe_table':
      case 'inspect_indexes':
      case 'sample_rows':
      case 'count_rows':
      case 'suggest_indexes': {
        const db = block.params.database
        const schema = block.params.schema
        const table = block.params.table
        const parts: string[] = []
        if (db) parts.push(db)
        if (schema) parts.push(schema)
        if (table) parts.push(table)
        return parts.length > 0 ? `[${block.name} ${parts.join('.')}]` : `[${block.name}]`
      }
      case 'explain_plan':
        return `[${block.name}]`
      case 'execute_readonly_query':
      case 'execute_write_query':
        return `[${block.name}]`
      default:
        return `[${block.name}]`
    }
  }

  private async pushToolResult(
    toolDescription: string,
    content: ToolResponse,
    options?: {
      dontLock?: boolean
      toolName?: string
      ip?: string
      hosts?: Host[]
      isError?: boolean
      ephemeral?: boolean
      skipOffload?: boolean
    }
  ): Promise<void> {
    let docPath: string | undefined
    let size: number | undefined
    let resultText: string | undefined
    let lineCount: number | undefined

    if (typeof content === 'string') {
      const text = content || '(tool did not return anything)'
      lineCount = text.split(/\r\n|\r|\n/).length
      if (!options?.skipOffload && shouldOffload(text)) {
        try {
          const offloadResult = await writeToolOutput(this.taskId, toolDescription, text)
          docPath = `@offload/${offloadResult.relativePath}`
          size = offloadResult.size
          // Avoid duplicating large content in context; keep a preview and a pointer to the full output.
          resultText = buildOffloadPreview(text, docPath)
        } catch (error) {
          logger.error('[pushToolResult] Failed to offload tool output, falling back to inline', {
            error
          })
          resultText = text
        }
      } else {
        resultText = text
      }
    } else {
      const textParts = content
        .filter((block) => block.type === 'text')
        .map((block) => (block as Anthropic.TextBlockParam).text)
        .join('\n')
      resultText = textParts || '(tool did not return anything)'
      lineCount = resultText.split(/\r\n|\r|\n/).length
    }

    const toolResult: ToolResult = {
      toolName: options?.toolName ?? toolDescription,
      toolDescription,
      taskId: this.taskId,
      timestamp: Date.now(),
      ip: options?.ip,
      hosts: options?.hosts,
      docPath,
      size,
      lineCount,
      isError: options?.isError,
      ephemeral: options?.ephemeral,
      result: resultText
    }

    this.pendingToolResults.push(toolResult)

    // For todo tools, we allow combining with one additional tool in the same message.
    // When options.dontLock is true, do not mark that a tool has been used yet.
    if (!options?.dontLock) {
      this.didAlreadyUseTool = true
    }
  }

  private async clearEphemeralToolResults(): Promise<void> {
    let didChange = false

    for (const message of this.apiConversationHistory) {
      if (!Array.isArray(message?.content)) continue
      for (const block of message.content) {
        if (!block || block.type !== 'tool_result' || typeof block.content !== 'string') continue

        const toolResult = this.parseToolResultContent(block.content)
        const hasEphemeral = toolResult && toolResult.ephemeral === true

        if (!hasEphemeral) continue

        const updated: ToolResult = {
          ...toolResult,
          result: '(expired)'
        }

        block.content = JSON.stringify(updated)
        didChange = true
      }
    }

    if (didChange) {
      await saveApiConversationHistory(this.taskId, this.apiConversationHistory)
    }
  }

  private async pushAdditionalToolFeedback(feedback?: string): Promise<void> {
    if (!feedback) return
    const normalizedFeedback = this.truncateCommandOutput(feedback)
    const content = this.responseFormatter.toolResult(formatMessage(this.messages.userProvidedFeedback, { feedback: normalizedFeedback }))

    // For V2, only keep a short note in userMessageContent; the full feedback
    // is handled via structured tool_result metadata and content.
    if (typeof content === 'string') {
      this.userMessageContent.push({
        type: 'text',
        text: content
      })
    } else {
      this.userMessageContent.push(...content)
    }
  }

  private async askApproval(
    toolDescription: string,
    type: ChatermAsk,
    partialMessage?: string,
    usageMeta?: { command?: string; targetHosts?: string; toolName?: string },
    hostInfo?: HostInfo
  ): Promise<boolean> {
    const isAgentCommand = Boolean(usageMeta?.command) && (await this.getChatSettings())?.mode === 'agent'
    this.showNotificationIfNeeded(`Chaterm needs your approval: ${partialMessage || toolDescription}`)
    const { response, text, contentParts, toolResult } = await this.ask(type, partialMessage, false, undefined, hostInfo)
    const approved = response === 'yesButtonClicked' || response === 'autoApproveReadOnlyClicked'

    // If user clicked "auto-approve read-only" button, enable session-level auto-approval for subsequent read-only commands
    if (response === 'autoApproveReadOnlyClicked') {
      this.readOnlyCommandsAutoApproved = true
      logger.info(`[Command Execution] User enabled session auto-approval for read-only commands`)
    }

    if (!approved) {
      await this.pushToolResult(toolDescription, this.responseFormatter.toolDenied(usageMeta?.toolName))
      if (text) {
        await this.pushAdditionalToolFeedback(text)
        await this.saveUserMessage(text, contentParts)
        await this.saveCheckpoint()
      }
      this.didRejectTool = true
    } else if (toolResult) {
      await this.pushToolResult(toolDescription, toolResult.output, {
        toolName: toolResult.toolName ?? 'execute_command',
        hosts: this.hosts,
        isError: toolResult.isError
      })
      if ((usageMeta?.toolName ?? toolResult.toolName) === 'execute_command' && usageMeta?.command) {
        this.captureTargetConnectionUsageIfNeeded(usageMeta.targetHosts)
        if (isAgentCommand) {
          this.captureExecuteCommandUsage(usageMeta.command)
        }
      }
      await this.saveUserMessage(toolResult.output, undefined, 'command_output')
      await this.saveCheckpoint()
    } else if (text) {
      await this.pushAdditionalToolFeedback(text)
      await this.saveUserMessage(text, contentParts)
      await this.saveCheckpoint()
    }
    return approved
  }

  private showNotificationIfNeeded(message: string): void {
    // Treat a missing field as enabled for settings persisted before desktop
    // notifications were introduced. An explicit false still disables them.
    if (this.autoApprovalSettings?.enableNotifications !== false) {
      showSystemNotification({
        subtitle: (texts) => texts.approvalRequired,
        message: this.summarizeNotification(message.replace(/^Chaterm needs your approval:\s*/i, '')),
        taskId: this.taskId
      })
    }
    // Nobody is asked during an unattended run, so there is no approval to announce.
    if (!this.unattendedRun) {
      // What is to be approved is sent as written, not reworded by a model: the user decides on the exact command.
      void notifyChannels('aiApprovalRequired', {
        title: (texts) => texts.approvalRequired,
        message: toCodeBlock(message.replace(/^Chaterm needs your approval:\s*/i, ''), APPROVAL_NOTIFICATION_MAX_BYTES)
      })
    }
  }

  private removeClosingTag(isPartial: boolean, tag: ToolParamName, text?: string): string {
    if (!isPartial) return text || ''
    if (!text) return ''
    const tagRegex = new RegExp(
      `\\s?<\\/?${tag
        .split('')
        .map((c) => `(?:${c})?`)
        .join('')}$`,
      'g'
    )
    return text.replace(tagRegex, '')
  }

  private async handleToolError(toolDescription: string, action: string, error: Error): Promise<void> {
    if (this.abandoned) {
      logger.debug('Ignoring error since task was abandoned')
      return
    }
    const errorString = `Error ${action}: ${JSON.stringify(serializeError(error))}`
    await this.say('error', `Error ${action}:\n${error.message ?? JSON.stringify(serializeError(error), null, 2)}`)
    await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorString))
  }

  /** Persist the user's answer on the question record so it stays visible in the conversation. */
  private async recordFollowupAnswer(question: ChatermAskQuestion, answer: Pick<ChatermAskQuestion, 'selected' | 'skipped'>): Promise<void> {
    const lastFollowupMessage = findLast(this.chatermMessages, (m) => m.ask === 'followup')
    if (!lastFollowupMessage) return

    lastFollowupMessage.text = JSON.stringify({ ...question, ...answer } as ChatermAskQuestion)
    await this.saveChatermMessagesAndUpdateHistory()
  }

  private async handleAskFollowupQuestionToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const title: string | undefined = block.params.title
    const question: string | undefined = block.params.question
    const optionsRaw: string | undefined = block.params.options

    const sharedMessage: ChatermAskQuestion = {
      title: this.removeClosingTag(block.partial, 'title', title),
      question: this.removeClosingTag(block.partial, 'question', question),
      options: parsePartialArrayString(this.removeClosingTag(block.partial, 'options', optionsRaw)),
      ...(block.params.multi_select?.trim().toLowerCase() === 'true' ? { multiSelect: true } : {})
    }

    try {
      if (block.partial) {
        await this.ask('followup', JSON.stringify(sharedMessage), block.partial).catch(() => {})
        return
      }

      if (!question) {
        this.consecutiveMistakeCount++
        await this.pushToolResult(toolDescription, await this.sayAndCreateMissingParamError('ask_followup_question', 'question'))
        await this.saveCheckpoint()
        return
      }
      this.consecutiveMistakeCount = 0

      if (this.autoApprovalSettings?.enableNotifications !== false) {
        showSystemNotification({
          subtitle: (texts) => texts.question,
          message: this.summarizeNotification(question)
        })
      }
      // Store the number of options for telemetry
      const options = parsePartialArrayString(optionsRaw || '[]')

      const { response, text, contentParts } = await this.ask('followup', JSON.stringify(sharedMessage), false)

      // An answer with neither text nor attachments carries nothing for the model, so treat it as skipped.
      const isEmptyAnswer = !text?.trim() && !contentParts?.length
      if (response === 'noButtonClicked' || isEmptyAnswer) {
        await this.recordFollowupAnswer(sharedMessage, { skipped: true })
        telemetryService.captureOptionsIgnored(this.taskId, options.length, 'act')
        await this.pushToolResult(
          toolDescription,
          this.responseFormatter.toolResult(`<answer>\n${this.responseFormatter.questionSkipped()}\n</answer>`)
        )
        await this.saveCheckpoint()
        return
      }

      // A multi-select answer carries one chosen option per line.
      const answers = sharedMessage.multiSelect ? (text ?? '').split('\n') : [text ?? '']
      const isPresetOption = !!optionsRaw && !!text && answers.every((answer) => options.includes(answer))
      if (response === 'optionResponse' || isPresetOption) {
        await this.recordFollowupAnswer(sharedMessage, { selected: text })
      } else {
        await this.saveUserMessage(text ?? '', contentParts)
      }
      if (isPresetOption) {
        telemetryService.captureOptionSelected(this.taskId, options.length, 'act')
      } else {
        telemetryService.captureOptionsIgnored(this.taskId, options.length, 'act')
      }

      await this.pushToolResult(toolDescription, this.responseFormatter.toolResult(`<answer>\n${text ?? ''}\n</answer>`))
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'asking question', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleAttemptCompletionToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const result: string | undefined = block.params.result
    const command: string | undefined = block.params.command
    const ip: string | undefined = block.params.ip
    const depositExperienceRaw: string | undefined = block.params.depositExperience

    const addNewChangesFlagToLastCompletionResultMessage = async () => {
      const hasNewChanges = await this.doesLatestTaskCompletionHaveNewChanges()
      const lastCompletionResultMessage = findLast(this.chatermMessages, (m) => m.say === 'completion_result')
      if (lastCompletionResultMessage && hasNewChanges && !lastCompletionResultMessage.text?.endsWith(COMPLETION_RESULT_CHANGES_FLAG)) {
        lastCompletionResultMessage.text += COMPLETION_RESULT_CHANGES_FLAG
      }
      await this.saveChatermMessagesAndUpdateHistory()
    }

    try {
      const lastMessage = this.chatermMessages.at(-1)

      if (block.partial) {
        if (command) {
          if (lastMessage && lastMessage.ask === 'command') {
            await this.ask('command', this.removeClosingTag(block.partial, 'command', command), block.partial).catch(() => {})
          } else {
            await this.say('completion_result', this.removeClosingTag(block.partial, 'result', result), false)
            await this.saveCheckpoint(true)
            await addNewChangesFlagToLastCompletionResultMessage()
            await this.ask('command', this.removeClosingTag(block.partial, 'command', command), block.partial).catch(() => {})
          }
        } else {
          await this.say('completion_result', this.removeClosingTag(block.partial, 'result', result), block.partial)
        }
        return
      }

      if (!result) {
        this.consecutiveMistakeCount++
        await this.pushToolResult(toolDescription, await this.sayAndCreateMissingParamError('attempt_completion', 'result'))
        return
      }
      this.consecutiveMistakeCount = 0

      let commandResult: ToolResponse | undefined
      if (command) {
        if (lastMessage && lastMessage.ask !== 'command') {
          await this.say('completion_result', result, false)
          await this.saveCheckpoint(true)
          await addNewChangesFlagToLastCompletionResultMessage()
        } else {
          await this.saveCheckpoint(true)
        }

        const didApprove = await this.askApproval(toolDescription, 'command', command, { command, targetHosts: ip, toolName: 'execute_command' })
        if (!didApprove) {
          await this.saveCheckpoint()
          return
        }
        const execCommandResult = await this.executeCommandTool(command!, ip!)
        commandResult = execCommandResult
      } else {
        await this.say('completion_result', result, false)
        await this.saveCheckpoint(true)
        await addNewChangesFlagToLastCompletionResultMessage()
      }

      if (!command && this.autoApprovalSettings?.enableNotifications !== false) {
        showSystemNotification({
          subtitle: (texts) => texts.taskCompleted,
          message: this.summarizeNotification(result),
          taskId: this.taskId
        })
      }
      // A scheduled run reports its own result through the scheduler.
      if (!command && !this.unattendedRun) {
        // The result goes out as the markdown it is written in; a long one is shortened by the model first.
        void notifyChannels(
          'aiTaskCompleted',
          { title: (texts) => texts.taskCompleted, message: result },
          undefined,
          COMPLETION_NOTIFICATION_MAX_BYTES
        )
      }

      telemetryService.captureTaskCompleted(this.taskId)
      const depositExperience = this.normalizeBooleanToolParam(depositExperienceRaw)
      if (depositExperience === true) {
        this.enqueueExperienceExtraction()
      } else {
        logger.info('experience.extract.skipped', {
          event: 'experience.extract.skipped',
          taskId: this.taskId,
          reason: depositExperienceRaw === undefined ? 'deposit_experience_missing' : 'deposit_experience_false'
        })
      }

      // Auto-complete all in_progress todos when task is completed (intranet feature)
      await this.completeAllInProgressTodos()
      // Clear ephemeral tool results (upstream feature)
      await this.clearEphemeralToolResults()

      // Trigger chat sync upload after the agent emits a completion result
      try {
        const { ChatSyncScheduler } = await import('../../../storage/chat_sync/index')
        ChatSyncScheduler.getInstance()?.triggerUploadSync()
      } catch {
        // Chat sync module may not be available, ignore silently
      }

      const { response, text, contentParts } = await this.ask('completion_result', '', false)
      if (response === 'yesButtonClicked') {
        await this.pushToolResult(toolDescription, '')
        return
      }
      await this.saveUserMessage(text ?? '', contentParts)
      await this.saveCheckpoint()

      const toolResults: (Anthropic.TextBlockParam | Anthropic.ImageBlockParam)[] = []
      if (commandResult) {
        if (typeof commandResult === 'string') {
          toolResults.push({ type: 'text', text: commandResult })
        } else if (Array.isArray(commandResult)) {
          toolResults.push(...commandResult)
        }
      }
      toolResults.push({
        type: 'text',
        text: formatMessage(this.messages.userProvidedFeedback, { feedback: text })
      })
      this.userMessageContent.push({ type: 'text', text: `${toolDescription} Result:` })
      this.userMessageContent.push(...toolResults)
    } catch (error) {
      await this.handleToolError(toolDescription, 'attempting completion', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleCondenseToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const context: string | undefined = block.params.context
    try {
      if (block.partial) {
        await this.ask('condense', this.removeClosingTag(block.partial, 'context', context), block.partial).catch(() => {})
        return
      }
      if (!context) {
        this.consecutiveMistakeCount++
        await this.pushToolResult(toolDescription, await this.sayAndCreateMissingParamError('condense', 'context'))
        await this.saveCheckpoint()
        return
      }
      this.consecutiveMistakeCount = 0

      if (this.autoApprovalSettings.enableNotifications) {
        showSystemNotification({
          subtitle: (texts) => texts.condense,
          message: this.summarizeNotification(context)
        })
      }

      const { text, contentParts } = await this.ask('condense', context, false)

      if (text) {
        await this.saveUserMessage(text ?? '', contentParts)
        await this.pushToolResult(
          toolDescription,
          this.responseFormatter.toolResult(`The user provided feedback on the condensed conversation summary:\n<feedback>\n${text}\n</feedback>`)
        )
      } else {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolResult(this.responseFormatter.condense()))

        const lastMessage = this.apiConversationHistory[this.apiConversationHistory.length - 1]
        const summaryAlreadyAppended = lastMessage && lastMessage.role === 'assistant'
        const keepStrategy = summaryAlreadyAppended ? 'lastTwo' : 'none'

        this.conversationHistoryDeletedRange = this.contextManager.getNextTruncationRange(
          this.apiConversationHistory,
          this.conversationHistoryDeletedRange,
          keepStrategy
        )
        await this.saveChatermMessagesAndUpdateHistory()
        this.contextManager.setLanguage(await this.getUserLocale())
        await this.contextManager.triggerApplyStandardContextTruncationNoticeChange(Date.now(), this.taskId)
      }
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'condensing context window', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleReportBugToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const { title, what_happened, steps_to_reproduce, api_request_output, additional_context } = block.params

    try {
      if (block.partial) {
        await this.ask(
          'report_bug',
          JSON.stringify({
            title: this.removeClosingTag(block.partial, 'title', title),
            what_happened: this.removeClosingTag(block.partial, 'what_happened', what_happened),
            steps_to_reproduce: this.removeClosingTag(block.partial, 'steps_to_reproduce', steps_to_reproduce),
            api_request_output: this.removeClosingTag(block.partial, 'api_request_output', api_request_output),
            additional_context: this.removeClosingTag(block.partial, 'additional_context', additional_context)
          }),
          block.partial
        ).catch(() => {})
        return
      }

      const requiredCheck = async (val: unknown, name: string): Promise<boolean> => {
        if (!val) {
          this.consecutiveMistakeCount++
          await this.pushToolResult(toolDescription, await this.sayAndCreateMissingParamError('report_bug', name))
          await this.saveCheckpoint()
          return false
        }
        return true
      }
      if (
        !(await requiredCheck(title, 'title')) ||
        !(await requiredCheck(what_happened, 'what_happened')) ||
        !(await requiredCheck(steps_to_reproduce, 'steps_to_reproduce')) ||
        !(await requiredCheck(api_request_output, 'api_request_output')) ||
        !(await requiredCheck(additional_context, 'additional_context'))
      ) {
        return
      }

      this.consecutiveMistakeCount = 0

      if (this.autoApprovalSettings.enableNotifications) {
        showSystemNotification({
          subtitle: (texts) => texts.githubIssue,
          message: this.summarizeNotification(title || '')
        })
      }

      const operatingSystem = os.platform() + ' ' + os.release()
      const providerAndModel = `${this.apiProviderId ?? (await getGlobalState('apiProvider'))} / ${this.api.getModel().id}`

      const bugReportData = JSON.stringify({
        title,
        what_happened,
        steps_to_reproduce,
        api_request_output,
        additional_context,
        provider_and_model: providerAndModel,
        operating_system: operatingSystem
      })

      const { text, contentParts } = await this.ask('report_bug', bugReportData, false)
      if (text) {
        await this.saveUserMessage(text ?? '', contentParts)
        await this.pushToolResult(
          toolDescription,
          this.responseFormatter.toolResult(
            `The user did not submit the bug, and provided feedback on the Github issue generated instead:\n<feedback>\n${text}\n</feedback>`
          )
        )
      } else {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolResult('The user accepted the creation of the Github issue.'))
        // Logic to create an issue can be added here
      }
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'reporting bug', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)

    // In chat mode, tools are not allowed - this is a pure conversation mode
    const chatSettings = await this.getChatSettings()
    if (chatSettings?.mode === 'chat') {
      this.userMessageContent.push({
        type: 'text',
        text: this.responseFormatter.toolError(
          'Chat mode does not support tool execution. This mode is for conversation, learning, and brainstorming only.'
        )
      })
      await this.say('error', 'Chat mode does not support tool execution. This mode is for conversation, learning, and brainstorming only.', false)
      await this.saveCheckpoint()
      return
    }

    if (this.didRejectTool) {
      if (!block.partial) {
        this.userMessageContent.push({
          type: 'text',
          text: `Skipping tool ${toolDescription} due to user rejecting a previous tool.`
        })
      } else {
        this.userMessageContent.push({
          type: 'text',
          text: `Tool ${toolDescription} was interrupted and not executed due to user rejecting a previous tool.`
        })
      }
      return
    }

    if (this.didAlreadyUseTool) {
      // Allow todo tools to run even after another tool has been used
      if (block.name !== 'todo_write' && block.name !== 'todo_read') {
        this.userMessageContent.push({
          type: 'text',
          text: this.responseFormatter.toolAlreadyUsed(block.name)
        })
        return
      }
    }

    // Handle incomplete tool calls
    if (block.partial && !isAllowPartialTool(block.name)) {
      // For incomplete tool calls, we don't execute, wait for complete call
      return
    }

    // Workspace visibility gate (Phase 3 - DB-AI).
    // `this.workspace` is seeded by the constructor (or reloaded from
    // metadata on resume). Fall back to DEFAULT_WORKSPACE defensively -
    // any code path that constructs a Task without going through the real
    // constructor (e.g. test doubles) inherits safe legacy behaviour.
    // DB-AI workspaces see a strict subset of tools; see
    // docs/db-ai-tool-whitelist-decision.md.
    const workspace: TaskWorkspace = this.workspace ?? DEFAULT_WORKSPACE
    if (!isToolAllowed(block.name, workspace)) {
      logger.warn('Tool blocked by workspace visibility policy', {
        event: 'tool.workspace_violation',
        toolName: block.name,
        workspace,
        taskId: this.taskId
      })
      this.userMessageContent.push({
        type: 'text',
        text: this.responseFormatter.toolError(`Tool '${block.name}' is not available in the '${workspace}' workspace.`)
      })
      return
    }

    if (!block.partial && this.isRepeatedToolCall(block)) {
      logger.warn('Identical tool call repeated, asking the user', { event: 'agent.task.tool.repeated', toolName: block.name, taskId: this.taskId })
      await this.pushToolResult(toolDescription, this.responseFormatter.toolError(this.responseFormatter.repeatedToolCall()))
      return
    }

    switch (block.name) {
      case 'execute_command':
        await this.handleExecuteCommandToolUse(block)
        break
      case 'ask_followup_question':
        await this.handleAskFollowupQuestionToolUse(block)
        break
      case 'condense':
        await this.handleCondenseToolUse(block)
        break
      case 'report_bug':
        await this.handleReportBugToolUse(block)
        break
      case 'attempt_completion':
        await this.handleAttemptCompletionToolUse(block)
        break
      case 'todo_write':
        await this.handleTodoWriteToolUse(block)
        break
      case 'todo_read':
        await this.handleTodoReadToolUse(block)
        break
      case 'glob_search':
        await this.handleGlobSearchToolUse(block)
        break
      case 'grep_search':
        await this.handleGrepSearchToolUse(block)
        break
      case 'list_hosts':
        await this.handleListHostsToolUse(block)
        break
      case 'spawn_agents':
        await this.handleSpawnAgentsToolUse(block)
        break
      case 'create_scheduled_task':
        await this.handleCreateScheduledTaskToolUse(block)
        break
      case 'read_file':
        await this.handleReadFileToolUse(block)
        break
      case 'write_to_file':
        await this.handleWriteToFileToolUse(block)
        break
      case 'use_mcp_tool':
        await this.handleUseMcpToolUse(block)
        break
      case 'access_mcp_resource':
        await this.handleAccessMcpResourceUse(block)
        break
      case 'use_skill':
        await this.handleUseSkillToolUse(block)
        break
      case 'summarize_to_knowledge':
        await this.handleSummarizeToKnowledgeToolUse(block)
        break
      case 'summarize_to_skill':
        await this.handleSummarizeToSkillToolUse(block)
        break
      case 'kb_search':
        await this.handleKbSearchToolUse(block)
        break
      case 'web_fetch':
        await this.handleWebFetchToolUse(block)
        break
      // ----- DB-AI workspace tools (Phase 3, #16 + #17) ---------------------
      // All DB tools share the same dispatch shape: resolve the session,
      // call the pure tool function from ./db-tools/, and forward the
      // structured result via `pushDbToolResult`. DB tools NEVER go through
      // command approval (docs/database_ai.md §9.5.1); safety comes from
      // the read-only guard, row caps, query timeouts, and the workspace gate.
      case 'list_databases':
        await this.handleDbToolUse(block, (session) => runListDatabases(session))
        break
      case 'list_schemas':
        await this.handleDbToolUse(block, (session) => runListSchemas(session, { database: block.params.database }))
        break
      case 'list_tables':
        await this.handleDbToolUse(block, (session) => runListTables(session, { database: block.params.database ?? '', schema: block.params.schema }))
        break
      case 'describe_table':
        await this.handleDbToolUse(block, (session) =>
          runDescribeTable(session, {
            database: block.params.database ?? '',
            schema: block.params.schema,
            table: block.params.table ?? ''
          })
        )
        break
      case 'inspect_indexes':
        await this.handleDbToolUse(block, (session) =>
          runInspectIndexes(session, {
            database: block.params.database ?? '',
            schema: block.params.schema,
            table: block.params.table ?? ''
          })
        )
        break
      case 'sample_rows':
        await this.handleDbToolUse(block, (session) =>
          runSampleRows(session, {
            database: block.params.database ?? '',
            schema: block.params.schema,
            table: block.params.table ?? '',
            limit: block.params.limit
          })
        )
        break
      case 'count_rows':
        await this.handleDbToolUse(block, (session) =>
          runCountRows(session, {
            database: block.params.database ?? '',
            schema: block.params.schema,
            table: block.params.table ?? '',
            exact: block.params.exact
          })
        )
        break
      case 'explain_plan':
        await this.handleDbToolUse(block, (session) =>
          runExplainPlan(session, {
            database: block.params.database,
            schema: block.params.schema,
            sql: block.params.sql ?? ''
          })
        )
        break
      case 'execute_readonly_query':
        await this.handleDbToolUse(block, (session) =>
          runExecuteReadonlyQuery(session, {
            database: block.params.database,
            schema: block.params.schema,
            sql: block.params.sql ?? ''
          })
        )
        break
      case 'execute_write_query':
        await this.handleDbWriteToolUse(block)
        break
      case 'suggest_indexes':
        await this.handleDbToolUse(block, (session) =>
          runSuggestIndexes(session, {
            database: block.params.database ?? '',
            schema: block.params.schema,
            table: block.params.table ?? '',
            query_patterns: block.params.query_patterns
          })
        )
        break
      default:
        logger.error(`[Task] Unknown tool name: ${block.name}`)
    }
    if (!block.name.startsWith('todo_') && block.name !== 'ask_followup_question' && block.name !== 'attempt_completion') {
      await this.addTodoStatusUpdateReminder('')
    }
  }

  private async handleGlobSearchToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const pattern = block.params.pattern || block.params.file_pattern
      const relPath = block.params.path || '.'
      const ip = block.params.ip
      const limitStr = block.params.limit
      const sort = (block.params.sort as 'path' | 'none') || 'path'
      if (!pattern) {
        await this.handleMissingParam('pattern', toolDescription, 'glob_search')
        return
      }

      const limit = limitStr ? Number.parseInt(limitStr, 10) : 2000

      let summary = ''
      if (ip && !this.isLocalHost(ip)) {
        // Remote: build command, execute, parse
        const cmd = buildRemoteGlobCommand({ pattern, path: relPath, limit, sort })
        const output = await this.executeCommandInRemoteServer(cmd, ip, undefined)
        const parsed = parseRemoteGlobOutput(output, sort, limit)
        const count = parsed.total
        summary += `Found ${count} files matching "${pattern}" in ${relPath} (sorted by ${sort}).\n`
        const list = parsed.files
          .map((f) => f.path)
          .slice(0, Math.min(count, 200))
          .join('\n')
        if (list) summary += list
      } else {
        // Determine base directory for local search
        let baseDir = process.cwd()
        let searchPath = relPath

        // Check if searching in offload directory
        if (relPath.startsWith('@offload/') || relPath.startsWith('offload/')) {
          baseDir = getOffloadDir(this.taskId)
          searchPath = relPath.replace(/^@?offload\//, '') || '.'
          logger.info('[glob_search] Searching in offload directory', { taskId: this.taskId, searchPath })
        } else if (relPath.startsWith('@knowledgebase') || relPath.startsWith('knowledgebase')) {
          baseDir = getKnowledgeBaseRoot()
          searchPath = relPath.replace(/^@?knowledgebase\/?/, '') || '.'
          logger.info('[glob_search] Searching in knowledgebase', { taskId: this.taskId, searchPath })
        }

        // Local
        const res = await globSearch(baseDir, { pattern, path: searchPath, limit, sort })
        const count = res.total
        summary += `Found ${count} files matching "${pattern}" in ${relPath} (sorted by ${sort}).\n`
        const list = res.files
          .map((f) => f.path)
          .slice(0, Math.min(count, 200))
          .join('\n')
        if (list) summary += list
      }

      // Show search results in UI immediately
      await this.say('search_result', summary.trim(), false)
      // Also push to LLM as tool result for context
      await this.pushToolResult(toolDescription, summary.trim())
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'glob search', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleGrepSearchToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const pattern = block.params.pattern || block.params.regex
      const relPath = block.params.path || '.'
      const ip = block.params.ip
      const include = block.params.include || block.params.file_pattern
      const csRaw = block.params.case_sensitive
      const caseSensitive = csRaw ? csRaw.toLowerCase() === 'true' : false
      const ctx = block.params.context_lines ? Number.parseInt(block.params.context_lines, 10) : 0
      const max = block.params.max_matches ? Number.parseInt(block.params.max_matches, 10) : 500
      if (!pattern) {
        await this.handleMissingParam('pattern', toolDescription, 'grep_search')
        return
      }

      let matchesCount = 0
      let summary = ''
      if (ip && !this.isLocalHost(ip)) {
        const cmd = buildRemoteGrepCommand({ pattern, path: relPath, include, case_sensitive: caseSensitive, context_lines: ctx, max_matches: max })
        const output = await this.executeCommandInRemoteServer(cmd, ip, undefined)
        const matches = parseRemoteGrepOutput(output, relPath)
        matchesCount = matches.length
        summary += `Found ${matchesCount} match(es) for /${pattern}/ in ${relPath}${include ? ` (filter: "${include}")` : ''}.\n---\n`
        const grouped: Record<string, { line: number; text: string }[]> = {}
        for (const m of matches.slice(0, Math.min(matches.length, max))) {
          ;(grouped[m.file] ||= []).push({ line: m.line, text: m.text })
        }
        for (const file of Object.keys(grouped)) {
          summary += `File: ${file}\n`
          grouped[file]
            .sort((a, b) => a.line - b.line)
            .forEach((m) => {
              summary += `L${m.line}: ${m.text.trim()}\n`
            })
          summary += '---\n'
        }
      } else {
        // Determine base directory for local search
        let baseDir = process.cwd()
        let searchPath = relPath

        // Check if searching in offload directory
        if (relPath.startsWith('@offload/') || relPath.startsWith('offload/')) {
          baseDir = getOffloadDir(this.taskId)
          searchPath = relPath.replace(/^@?offload\//, '') || '.'
          logger.info('[grep_search] Searching in offload directory', { taskId: this.taskId, searchPath })
        }

        const res = await localGrepSearch(baseDir, searchPath, pattern, include, max, ctx, caseSensitive)
        matchesCount = res.total
        summary += `Found ${matchesCount} match(es) for /${pattern}/ in ${relPath}${include ? ` (filter: "${include}")` : ''}.\n---\n`
        const grouped: Record<string, { line: number; text: string }[]> = {}
        for (const m of res.matches.slice(0, Math.min(res.matches.length, max))) {
          ;(grouped[m.file] ||= []).push({ line: m.line, text: m.text })
        }
        for (const file of Object.keys(grouped)) {
          summary += `File: ${file}\n`
          grouped[file]
            .sort((a, b) => a.line - b.line)
            .forEach((m) => {
              summary += `L${m.line}: ${m.text.trim()}\n`
            })
          summary += '---\n'
        }
      }

      // Show search results in UI immediately
      await this.say('search_result', summary.trim(), false)
      // Also push to LLM as tool result for context
      await this.pushToolResult(toolDescription, summary.trim())
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'grep search', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleReadFileToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const filePath = block.params.path || block.params.file_path
      // const ip = block.params.ip
      const limit = block.params.limit ? Number.parseInt(block.params.limit, 10) : undefined
      const offset = block.params.offset ? Math.max(Number.parseInt(block.params.offset, 10), 0) : 0

      if (!filePath) {
        await this.handleMissingParam('path', toolDescription, 'read_file')
        return
      }

      let content = ''
      let actualPath = filePath
      let isOffloadFile = false

      // Check if path is referencing an offload file
      if (filePath.startsWith('@offload/') || filePath.startsWith('offload/')) {
        const relativePath = filePath.replace(/^@?offload\//, '')
        actualPath = path.join(getOffloadDir(this.taskId), relativePath)
        isOffloadFile = true
        logger.info('[read_file] Reading offload file', { taskId: this.taskId, relativePath })
      } else if (filePath.startsWith('@knowledgebase') || filePath.startsWith('knowledgebase')) {
        // Resolve @knowledgebase/ or knowledgebase/ to absolute path under knowledge base root (cross-platform)
        const relativePath = filePath.replace(/^@?knowledgebase\/?/, '').replace(/\\/g, '/') || '.'
        actualPath = path.join(getKnowledgeBaseRoot(), relativePath)
        logger.info('[read_file] Reading knowledge base file', { taskId: this.taskId, relativePath })
      } else if (filePath.length > 1 && filePath.startsWith('@')) {
        // Strip leading @ when the rest is an absolute path (e.g. @C:/Users/.../knowledgebase/test/1.md on Windows)
        const candidate = filePath.slice(1).trim()
        if (path.isAbsolute(candidate)) {
          actualPath = path.resolve(candidate)
          logger.info('[read_file] Resolved @-prefixed absolute path', { taskId: this.taskId, resolved: actualPath })
        }
      }

      // For offload files, enforce a safe default window size when the model
      // does not provide an explicit limit to avoid loading the entire file
      // into context in a single call.
      const hasExplicitLimit = typeof limit === 'number' && !Number.isNaN(limit)
      const effectiveLimit = hasExplicitLimit ? limit : isOffloadFile ? 200 : undefined

      // TODO: Remote file reading
      // if (ip && !this.isLocalHost(ip)) {
      //   const hasLimit = typeof effectiveLimit === 'number' && !Number.isNaN(effectiveLimit)
      //   const startLine = offset + 1
      //   let readCommand: string

      //   if (offset > 0 && hasLimit) {
      //     // Read a specific window of lines
      //     readCommand = `tail -n +${startLine} "${actualPath}" | head -n ${effectiveLimit}`
      //   } else if (offset > 0) {
      //     // Read from a specific line to the end
      //     readCommand = `tail -n +${startLine} "${actualPath}"`
      //   } else if (hasLimit) {
      //     // Read only the first N lines
      //     readCommand = `head -n ${effectiveLimit} "${actualPath}"`
      //   } else {
      //     // Read entire file
      //     readCommand = `cat "${actualPath}"`
      //   }

      //   content = await this.executeCommandInRemoteServer(readCommand, ip, undefined)
      // }
      // Local file reading
      const fullPath = path.isAbsolute(actualPath) ? actualPath : path.join(process.cwd(), actualPath)

      // Security check: ensure file is within workspace, offload directory, or knowledge base directory
      const workspace = process.cwd()
      const offloadDir = getOffloadDir(this.taskId)
      const resolvedPath = path.resolve(fullPath)

      const isInWorkspace = resolvedPath.startsWith(workspace)
      const isInOffload = resolvedPath.startsWith(offloadDir)
      const isInKnowledgeBase = resolvedPath.includes(`${path.sep}knowledgebase${path.sep}`)

      if (!isInWorkspace && !isInOffload && !isInKnowledgeBase) {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`Access denied: file is outside workspace and offload directory`))
        await this.saveCheckpoint()
        return
      }

      const lines: string[] = []
      try {
        const stream = createReadStream(fullPath, { encoding: 'utf-8' })
        const rl = readline.createInterface({ input: stream, crlfDelay: Infinity })
        let lineIndex = 0
        try {
          for await (const line of rl) {
            lineIndex++
            // offset is the number of lines to skip, so the next page starts right after the previous one
            if (lineIndex <= offset) {
              continue
            }
            lines.push(line)
            if (typeof effectiveLimit === 'number' && !Number.isNaN(effectiveLimit) && lines.length >= effectiveLimit) break
          }
          content = lines.join('\n')
        } finally {
          rl.close()
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`File not found: ${actualPath}`))
          await this.saveCheckpoint()
          return
        }
        throw error
      }

      const linesRead = lines.length
      // Display file content in UI
      if (isOffloadFile) {
        await this.say('text', `Read tool output L${offset + 1}~${offset + linesRead}\n`, false)
      } else {
        const fileName = path.basename(filePath)
        await this.say('text', `Read file ${fileName} L${offset + 1}~${offset + linesRead}\n`, false)
      }

      await this.pushToolResult(toolDescription, content || '(empty file)', { ephemeral: true, skipOffload: true })
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'read file', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleWriteToFileToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const filePath = block.params.path || block.params.file_path
      const content = block.params.content || ''
      const ip = block.params.ip

      if (!filePath) {
        await this.handleMissingParam('path', toolDescription, 'write_to_file')
        return
      }

      if (this.unattendedRun && this.unattendedRun.allowWrites !== true) {
        const refusal = `Refused: this task runs unattended in read-only mode, so it cannot write ${filePath}.`
        await this.say('command_blocked', refusal, false)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(refusal))
        this.unattendedRun.onBlockedCommand(`write_to_file ${filePath}`)
        await this.saveCheckpoint()
        return
      }

      let previousContent: string | null | undefined
      let backup: FileChangeBackup | undefined
      const backupId = randomUUID()
      if (ip && !this.isLocalHost(ip)) {
        // Read the current content first so the Changes view can show a diff. Best effort only.
        previousContent = await this.runBestEffortRemoteCommand(buildRemoteReadCommand(filePath), ip, parseRemoteReadOutput)
        // Keep a copy on the host so the write can be undone. Best effort only.
        const existed = await this.runBestEffortRemoteCommand(buildRemoteBackupCommand(filePath, backupId), ip, parseRemoteBackupOutput)
        // Remote file writing
        const escapedContent = content.replace(/'/g, "'\\''")
        const writeCommand = `cat > "${filePath}" << 'CHATERM_EOF'\n${escapedContent}\nCHATERM_EOF`
        await this.executeCommandInRemoteServer(writeCommand, ip, undefined)
        if (existed !== undefined) {
          const checksum = await this.runBestEffortRemoteCommand(buildRemoteChecksumCommand(filePath), ip, parseRemoteChecksumOutput)
          if (checksum) backup = { id: backupId, existed, checksum }
        }
      } else {
        // Local file writing
        const fullPath = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), filePath)

        // Security check: ensure file is within workspace
        const workspace = process.cwd()
        const resolvedPath = path.resolve(fullPath)

        if (!resolvedPath.startsWith(workspace)) {
          await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`Access denied: cannot write outside workspace`))
          await this.saveCheckpoint()
          return
        }

        previousContent = await fs.readFile(fullPath, 'utf-8').catch(() => null)
        backup = await backupLocalFile(fullPath, content, this.getFileBackupDir(), backupId).catch(() => undefined)

        // Ensure parent directory exists
        await fs.mkdir(path.dirname(fullPath), { recursive: true })
        await fs.writeFile(fullPath, content, 'utf-8')
      }

      // Display the change in UI
      const changedHost = ip && !this.isLocalHost(ip) ? ip : undefined
      await this.say('file_changed', JSON.stringify(buildFileChange(filePath, changedHost, previousContent, content, backup)), false)

      // Push success result to LLM
      await this.pushToolResult(toolDescription, `Successfully wrote ${content.length} bytes to ${filePath}`)
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'write file', error as Error)
      await this.saveCheckpoint()
    }
  }

  /** Previous versions of local files written by write_to_file, kept so the write can be undone. */
  private getFileBackupDir(): string {
    return path.join(getUserDataPath(), 'file-backups')
  }

  /** Run a helper command around a remote write. Its failure must not fail the write, so it yields undefined instead. */
  private async runBestEffortRemoteCommand<T>(command: string, ip: string, parse: (output: string) => T): Promise<T | undefined> {
    try {
      return parse(await this.executeCommandInRemoteServer(command, ip, undefined))
    } catch (error) {
      if (this.abort) throw error
      return undefined
    }
  }

  /**
   * Undo one write_to_file edit, identified by the ts of its `file_changed` message.
   * The outcome is reported to the renderer with a `fileChangeReverted` message.
   */
  async revertFileChange(messageTs: number): Promise<void> {
    const fail = (error: FileChangeRevertError) => this.postMessageToWebview({ type: 'fileChangeReverted', messageTs, error })

    const message = this.chatermMessages.find((m) => m.ts === messageTs && m.say === 'file_changed')
    let change: FileChangeInfo | undefined
    try {
      change = message?.text ? (JSON.parse(message.text) as FileChangeInfo) : undefined
    } catch {
      change = undefined
    }
    const backup = change?.backup
    if (!message || !change || !backup || change.reverted) {
      await fail('unavailable')
      return
    }
    // The agent may be using the same terminal right now.
    if (this.isStreaming) {
      await fail('busy')
      return
    }

    let outcome: FileRevertOutcome
    try {
      if (change.host) {
        outcome = isRemoteBackup(backup)
          ? parseRemoteRevertOutput(await this.executeCommandInRemoteServer(buildRemoteRevertCommand(change.path, backup), change.host, undefined))
          : 'failed'
      } else {
        outcome = await revertLocalFile(path.resolve(process.cwd(), change.path), backup, this.getFileBackupDir())
      }
    } catch (error) {
      logger.error('Failed to revert file change', { event: 'agent.task.file_change.revert_failed', taskId: this.taskId, error })
      outcome = 'failed'
    }
    if (outcome !== 'ok') {
      await fail(outcome)
      return
    }

    message.text = JSON.stringify({ ...change, reverted: true } satisfies FileChangeInfo)
    await this.saveChatermMessagesAndUpdateHistory()
    // Tell the model on its next turn, otherwise it keeps assuming its version is on disk.
    await this.addToApiConversationHistory({
      role: 'user',
      content: [
        { type: 'text', text: formatMessage(this.messages.fileChangeRevertedNotice, { path: change.path, host: change.host ?? 'localhost' }) }
      ]
    })
    await this.postMessageToWebview({ type: 'fileChangeReverted', messageTs, text: message.text })
  }

  private async handleUseMcpToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const serverName: string | undefined = block.params.server_name
      const toolName: string | undefined = block.params.tool_name
      const argumentsStr: string | undefined = block.params.arguments

      if (block.partial) {
        const partialServerName = serverName || ''
        const partialToolName = toolName || ''

        let partialArgumentsObj: Record<string, unknown> = {}
        if (argumentsStr) {
          try {
            partialArgumentsObj = JSON.parse(argumentsStr)
          } catch {
            partialArgumentsObj = {}
          }
        }

        // Check if needs to display (only non-auto-approved tools display)
        const autoApproveResult = this.shouldAutoApproveMcpTool(partialServerName, partialToolName)
        if (!autoApproveResult) {
          await this.ask('mcp_tool_call', '', block.partial, {
            serverName: partialServerName,
            toolName: partialToolName,
            arguments: partialArgumentsObj
          }).catch(() => {})
        }
        return
      }

      if (!serverName) return this.handleMissingParam('server_name', toolDescription, 'use_mcp_tool')
      if (!toolName) return this.handleMissingParam('tool_name', toolDescription, 'use_mcp_tool')
      if (!argumentsStr) return this.handleMissingParam('arguments', toolDescription, 'use_mcp_tool')

      let argumentsObj: Record<string, unknown>
      try {
        argumentsObj = JSON.parse(argumentsStr)
      } catch (parseError) {
        this.consecutiveMistakeCount++
        await this.say('error', this.messages.mcpInvalidArguments || `Invalid MCP tool arguments format: ${parseError}`)
        await this.pushToolResult(
          toolDescription,
          this.responseFormatter.toolError(
            `Invalid JSON format for arguments: ${parseError instanceof Error ? parseError.message : String(parseError)}`
          )
        )
        await this.saveCheckpoint()
        return
      }

      const mcpServers = this.mcpHub.getAllServers()
      const server = mcpServers.find((s) => s.name === serverName)

      if (!server || server.disabled || server.status !== 'connected') {
        let errorMsg: string
        if (!server) {
          errorMsg = formatMessage(this.messages.mcpServerNotFound || `MCP server "${serverName}" not found`, { server: serverName })
        } else if (server.disabled) {
          errorMsg = formatMessage(this.messages.mcpServerDisabled || `MCP server "${serverName}" is disabled`, { server: serverName })
        } else {
          errorMsg = `MCP server "${serverName}" is not connected (status: ${server.status})`
        }
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      const tool = server.tools?.find((t) => t.name === toolName)
      if (!tool) {
        const errorMsg = formatMessage(this.messages.mcpToolNotFound || `MCP tool "${toolName}" not found in server "${serverName}"`, {
          tool: toolName
        })
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      const dbService = await ChatermDatabaseService.getInstance()
      const allToolStates = dbService.getAllMcpToolStates()
      const toolKey = `${serverName}:${toolName}`
      // 如果数据库中有记录，使用记录的值；否则默认为启用
      const isToolEnabled = allToolStates[toolKey] !== undefined ? allToolStates[toolKey] : true

      if (!isToolEnabled) {
        const errorMsg = formatMessage(this.messages.mcpToolDisabled || `MCP tool "${toolName}" in server "${serverName}" is disabled`, {
          tool: toolName
        })
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      this.consecutiveMistakeCount = 0
      const autoApprove = (server.autoApprove || []).includes(toolName)

      if (!autoApprove) {
        // Requires user approval
        const { response, text, contentParts } = await this.ask('mcp_tool_call', '', false, {
          serverName,
          toolName,
          arguments: argumentsObj
        })
        const approved = response === 'yesButtonClicked'
        if (!approved) {
          await this.pushToolResult(toolDescription, this.responseFormatter.toolDenied(`use_mcp_tool ${serverName}/${toolName}`))
          if (text) {
            await this.pushAdditionalToolFeedback(text)
            await this.saveUserMessage(text, contentParts)
            await this.saveCheckpoint()
          }
          this.didRejectTool = true
          await this.saveCheckpoint()
          return
        } else if (text) {
          await this.pushAdditionalToolFeedback(text)
          await this.saveUserMessage(text, contentParts)
          await this.saveCheckpoint()
        }
      } else {
        // Auto approve - remove possible partial mcp_tool_call message
        this.removeLastPartialMessageIfExistsWithType('ask', 'mcp_tool_call')
      }

      const ulid = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
      const result = await this.mcpHub.callTool(serverName, toolName, argumentsObj, ulid)

      const resultText = this.formatMcpToolCallResponse(result)
      await this.pushToolResult(toolDescription, resultText)

      // Send tool execution result to frontend; returned images are shown inline
      const imageParts = result.isError ? [] : extractMcpImageParts(result)
      await this.say('command_output', resultText, false, undefined, imageParts.length > 0 ? imageParts : undefined)

      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'calling MCP tool', error as Error)
      await this.saveCheckpoint()
    }
  }

  // TODO：robustness Check
  private async handleAccessMcpResourceUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const serverName: string | undefined = block.params.server_name
      const uri: string | undefined = block.params.uri

      if (!serverName) return this.handleMissingParam('server_name', toolDescription, 'access_mcp_resource')
      if (!uri) return this.handleMissingParam('uri', toolDescription, 'access_mcp_resource')

      const mcpServers = this.mcpHub.getAllServers()
      const server = mcpServers.find((s) => s.name === serverName)

      if (!server || server.disabled || server.status !== 'connected') {
        let errorMsg: string
        if (!server) {
          errorMsg = formatMessage(this.messages.mcpServerNotFound || `MCP server "${serverName}" not found`, { server: serverName })
        } else if (server.disabled) {
          errorMsg = formatMessage(this.messages.mcpServerDisabled || `MCP server "${serverName}" is disabled`, { server: serverName })
        } else {
          errorMsg = `MCP server "${serverName}" is not connected (status: ${server.status})`
        }
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      const resourceResponse = await this.mcpHub.readResource(serverName, uri)

      // 6. Handle return result
      const resultText = this.formatMcpResourceResponse(resourceResponse)
      await this.pushToolResult(toolDescription, resultText)

      // Send resource access result to frontend
      await this.say('command_output', resultText, false)

      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'accessing MCP resource', error as Error)
      await this.saveCheckpoint()
    }
  }

  /**
   * Handle use_skill tool - activates an on-demand skill and returns its full instructions
   */
  private async handleUseSkillToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const skillName: string | undefined = block.params.name

      if (!skillName) {
        return this.handleMissingParam('name', toolDescription, 'use_skill')
      }

      if (!this.skillsManager) {
        const errorMsg = 'Skills manager is not available'
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      const skill = this.skillsManager.getSkill(skillName)

      if (!skill) {
        const errorMsg = `Skill "${skillName}" not found. Please check the available skills list.`
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      if (!skill.enabled) {
        const errorMsg = `Skill "${skillName}" is disabled. Please enable it in settings first.`
        await this.say('error', errorMsg)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(errorMsg))
        await this.saveCheckpoint()
        return
      }

      // Build skill instructions response
      let resultText = `# Skill Activated: ${skill.metadata.name}\n\n`
      resultText += `**Description:** ${skill.metadata.description}\n\n`
      resultText += `## Instructions\n\n`
      resultText += skill.content
      resultText += '\n\n'

      // Include resource files content if available
      if (skill.resources && skill.resources.length > 0) {
        const resourcesWithContent = skill.resources.filter((r) => r.content)
        if (resourcesWithContent.length > 0) {
          resultText += `## Available Resources\n\n`
          resultText += `The following resource files are available for this skill:\n\n`

          for (const resource of resourcesWithContent) {
            resultText += `### ${resource.name} (${resource.type})\n\n`
            resultText += '```\n'
            resultText += resource.content
            resultText += '\n```\n\n'
          }
        }
      }

      await this.pushToolResult(toolDescription, resultText)

      // Optionally show activation message in UI
      void enterpriseUsageStatsService.captureEvent({ eventType: 'skill_invoked', skillName: skill.metadata.name })
      await this.say('skill_activated', skill.metadata.name, false)

      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'activating skill', error as Error)
      await this.saveCheckpoint()
    }
  }

  /**
   * Check if MCP tool should be auto-approved
   */
  private shouldAutoApproveMcpTool(serverName: string, toolName: string): boolean {
    const mcpServers = this.mcpHub.getActiveServers()
    const server = mcpServers.find((s) => s.name === serverName)
    if (!server || server.disabled || server.status !== 'connected') {
      return false
    }
    return (server.autoApprove || []).includes(toolName)
  }

  /**
   * Format MCP tool call response
   */
  private formatMcpToolCallResponse(response: import('@shared/mcp').McpToolCallResponse): string {
    if (response.isError) {
      return `Error: ${JSON.stringify(response.content)}`
    }

    const parts: string[] = []
    for (const item of response.content) {
      if (item.type === 'text') {
        parts.push(item.text)
      } else if (item.type === 'image') {
        parts.push(`[Image: ${item.mimeType}]`)
      } else if (item.type === 'audio') {
        parts.push(`[Audio: ${item.mimeType}]`)
      } else if (item.type === 'resource') {
        parts.push(`[Resource: ${item.resource.uri}]\n${item.resource.text || ''}`)
      }
    }

    return parts.join('\n\n') || '(No output)'
  }

  /**
   * Format MCP resource response
   */
  private formatMcpResourceResponse(response: import('@shared/mcp').McpResourceResponse): string {
    const parts: string[] = []
    for (const content of response.contents) {
      if (content.text) {
        parts.push(content.text)
      } else if (content.blob) {
        parts.push(`[Binary data: ${content.mimeType || 'unknown'}]`)
      }
    }

    return parts.join('\n\n') || '(No content)'
  }

  private async handleTextBlock(block: TextContent): Promise<void> {
    // If previously rejected or tool executed, ignore plain text updates
    if (this.didRejectTool || this.didAlreadyUseTool) return

    let content = block.content
    if (content) {
      const lastOpenBracketIndex = content.lastIndexOf('<')
      if (lastOpenBracketIndex !== -1) {
        const possibleTag = content.slice(lastOpenBracketIndex)
        // Check if there's a '>' after the last '<' (i.e., if the tag is complete)
        const hasCloseBracket = possibleTag.includes('>')
        if (!hasCloseBracket) {
          // Extract the potential tag name
          let tagContent: string
          if (possibleTag.startsWith('</')) {
            tagContent = possibleTag.slice(2).trim()
          } else {
            tagContent = possibleTag.slice(1).trim()
          }
          // Check if tagContent is likely an incomplete tag name (letters and underscores only)
          const isLikelyTagName = /^[a-zA-Z_]+$/.test(tagContent)
          // Preemptively remove < or </ to keep from these artifacts showing up in chat (also handles closing thinking tags)
          const isOpeningOrClosing = possibleTag === '<' || possibleTag === '</'
          // If the tag is incomplete and at the end, remove it from the content
          if (isOpeningOrClosing || isLikelyTagName) {
            content = content.slice(0, lastOpenBracketIndex).trim()
          }
        }
      }
    }

    // Clean up potential trailing noise from code blocks for the complete block
    if (!block.partial) {
      const match = content?.trimEnd().match(/```[a-zA-Z0-9_-]+$/)
      if (match) {
        content = content.trimEnd().slice(0, -match[0].length)
      }
    }

    // Text cut off by the output token limit is not a final answer: the turn is repeated instead.
    const isFinalTextBlock = !block.partial && !this.outputTruncated && this.currentStreamingContentIndex === this.assistantMessageContent.length - 1
    await this.say(isFinalTextBlock ? 'completion_result' : 'text', content, block.partial)

    // If this is a complete text block and the last content block, wait for user input
    if (isFinalTextBlock) {
      // Check if there is a tool call
      // const hasToolUse = this.assistantMessageContent.some((block) => block.type === 'tool_use')

      // if (!hasToolUse) {
      const { response, text, contentParts } = await this.ask('completion_result', '', false)

      if (response === 'yesButtonClicked') {
        return
      }

      if (text) {
        await this.saveUserMessage(text, contentParts)
        this.userMessageContent.push({
          type: 'text',
          text: formatMessage(this.messages.userProvidedFeedback, { feedback: text })
        })
      }

      this.didAlreadyUseTool = true
      // }
    }
  }

  private async buildSystemPrompt(): Promise<string> {
    const chatSettings = await this.getChatSettings()

    // Get user language setting from renderer process
    let userLanguage = DEFAULT_LANGUAGE_SETTINGS
    try {
      const userConfig = await getUserConfig()
      if (userConfig && userConfig.language) {
        userLanguage = userConfig.language
      }
    } catch (error) {}

    // Select system prompt based on workspace + language + (optional) asset
    // specific overrides.
    let systemPrompt: string

    // Highest priority: classic network-switch asset gets a dedicated prompt.
    // This only applies in the server workspace - switch assets never show
    // up inside a DB-AI workspace task.
    const switchPrompt =
      this.workspace === 'server' && this.hosts && this.hosts.length > 0 ? getSwitchPromptByAssetType(this.hosts[0].assetType, userLanguage) : null

    if (switchPrompt) {
      systemPrompt = switchPrompt
    } else {
      // Workspace-aware dispatcher: 'server' returns the classic EN/CN
      // SYSTEM_PROMPT, 'database' returns the DB-AI ChatBot template with
      // placeholders filled from `this.dbContext`.
      systemPrompt = selectSystemPrompt({
        workspace: this.workspace,
        language: userLanguage,
        dbContext: this.dbContext
      })
    }
    // DB workspace has no host/shell context: keep prompt contract aligned by
    // skipping shared host/system-information suffix entirely.
    if (this.workspace !== 'database') {
      let systemInformation = `# ${this.messages.systemInformationTitle}\n\n`

      // In chat mode, skip system information collection (no server operations)
      if (chatSettings?.mode === 'chat') {
        systemInformation +=
          'Chat mode: No server connection or system information available. This mode is for conversation, learning, and brainstorming only.\n'
      } else if (!this.hosts || this.hosts.length === 0) {
        logger.warn('No hosts configured, skipping system information collection')
        systemInformation += this.messages.noHostsConfigured + '\n'
      } else {
        logger.info(`Collecting system information for ${this.hosts.length} host(s)`)

        const selectedHosts = await this.selectedHosts()
        for (const host of selectedHosts) {
          // Hosts sharing an address are told apart as user@host
          const hostName = hostLabel(host, selectedHosts)
          const cacheKey = host.uuid || host.host
          try {
            if (host.assetType?.startsWith('person-switch-')) {
              continue
            }

            // Handle K8S hosts separately
            if (this.isK8sHost(host.host)) {
              const k8sAgentManager = getK8sAgentManager()
              const currentCluster = k8sAgentManager.getCurrentCluster()

              if (currentCluster.contextName) {
                systemInformation += `
            ## Kubernetes Cluster: ${host.host}
            Context: ${currentCluster.contextName}
            Type: Kubernetes
            Commands: kubectl (use execute_command tool with kubectl commands)
            ====
          `
              } else {
                systemInformation += `
            ## Kubernetes Cluster: ${host.host}
            Status: Not connected
            Note: Please ensure the K8S cluster is connected before executing kubectl commands
            ====
          `
              }
              continue
            }

            // Check cache, if no cache, get system info and cache it
            let hostInfo = this.hostSystemInfoCache.get(cacheKey)
            if (!hostInfo) {
              logger.debug('Fetching system information for host')

              let systemInfoOutput: string

              // If it's local host, directly get system information
              if (this.isLocalHost(host.host)) {
                const localSystemInfo = await this.localTerminalManager.getSystemInfo()
                this.captureTargetConnectionUsageIfNeeded(host.host)
                systemInfoOutput = `OS_VERSION:${localSystemInfo.osVersion}
DEFAULT_SHELL:${localSystemInfo.defaultShell}
HOME_DIR:${localSystemInfo.homeDir}
HOSTNAME:${localSystemInfo.hostName}
USERNAME:${localSystemInfo.userName}`
              } else {
                // Optimization: Get all system information at once to avoid multiple network requests
                // Simplified script to avoid complex quoting issues in JumpServer environment
                const systemInfoScript = `uname -a | sed 's/^/OS_VERSION:/' && echo "DEFAULT_SHELL:$SHELL" && echo "HOME_DIR:$HOME" && hostname | sed 's/^/HOSTNAME:/' && whoami | sed 's/^/USERNAME:/'`
                systemInfoOutput = await this.executeCommandInRemoteServer(systemInfoScript, hostName)
              }

              logger.debug(`System info command completed for host: ${host.host}`, {
                event: 'agent.task.system_info.command.complete',
                host: host.host,
                outputLength: systemInfoOutput?.length || 0
              })

              if (!systemInfoOutput || systemInfoOutput.trim() === '') {
                throw new Error('Failed to get system information: connection failed or no output received')
              }

              // Parse output result
              const parseSystemInfo = (
                output: string
              ): {
                osVersion: string
                defaultShell: string
                homeDir: string
                hostName: string
                userName: string
              } => {
                const lines = output.split('\n').filter((line) => line.trim())
                const info = {
                  osVersion: '',
                  defaultShell: '',
                  homeDir: '',
                  hostName: '',
                  userName: ''
                }

                lines.forEach((line) => {
                  const [key, ...valueParts] = line.split(':')
                  const value = valueParts.join(':').trim()

                  switch (key) {
                    case 'OS_VERSION':
                      info.osVersion = value
                      break
                    case 'DEFAULT_SHELL':
                      info.defaultShell = value
                      break
                    case 'HOME_DIR':
                      info.homeDir = value
                      break
                    case 'HOSTNAME':
                      info.hostName = value
                      break
                    case 'USERNAME':
                      info.userName = value
                      break
                  }
                })

                return info
              }

              hostInfo = parseSystemInfo(systemInfoOutput)
              logger.debug(`Parsed system info for ${host.host}`, {
                event: 'agent.task.system_info.parsed',
                host: host.host
              })

              // Cache system information
              this.hostSystemInfoCache.set(cacheKey, hostInfo)
            } else {
              logger.debug('Using cached system information for host')
            }

            systemInformation += `
            ## Host: ${hostName}
            ${this.messages.osVersion}: ${hostInfo.osVersion}
            ${this.messages.defaultShell}: ${hostInfo.defaultShell}${/powershell|pwsh/i.test(hostInfo.defaultShell) ? `\n            ${this.messages.powershellNote} ${/pwsh/i.test(hostInfo.defaultShell) ? this.messages.powershellCoreNote : this.messages.powershellDesktopNote}` : ''}
            ${this.messages.homeDirectory}: ${hostInfo.homeDir.toPosix()}
            ${this.messages.hostname}: ${hostInfo.hostName}
            ${this.messages.user}: ${hostInfo.userName}
            ====
          `
          } catch (error) {
            logger.error(`Failed to get system information for host ${host.host}`, { error: error })
            const chatSettings = await this.getChatSettings()
            const isLocalConnection = host.connection?.toLowerCase?.() === 'localhost' || this.isLocalHost(host.host) || host.uuid === 'localhost'

            if (chatSettings?.mode === 'agent' && isLocalConnection) {
              const errorMessage = 'Error: Cannot connect to local target machine in Agent mode, please create a new task and select Command mode.'
              await this.ask('ssh_con_failed', errorMessage, false)
              await this.abortTask()
            }
            // Even if getting system information fails, add basic information
            systemInformation += `
            ## Host: ${hostName}
            ${this.messages.osVersion}: ${this.messages.unableToRetrieve} (${error instanceof Error ? error.message : this.messages.unknown})
            ${this.messages.defaultShell}: ${this.messages.unableToRetrieve}
            ${this.messages.homeDirectory}: ${this.messages.unableToRetrieve}
            ${this.messages.hostname}: ${this.messages.unableToRetrieve}
            ${this.messages.user}: ${this.messages.unableToRetrieve}
            ====
          `
          }
        }
      }

      logger.debug('Final system information section built', {
        event: 'agent.task.system_info.section.built',
        length: systemInformation.length
      })
      systemPrompt += systemInformation
    }

    // Build MCP Tools and Resources section
    const mcpSection = await this.buildMcpToolsSection(userLanguage)
    if (mcpSection) {
      systemPrompt += '\n\n' + mcpSection
    }

    // Build Skills section
    const skillsSection = this.buildSkillsSection()
    if (skillsSection) {
      systemPrompt += '\n\n' + skillsSection
    }

    const settingsCustomInstructions = this.customInstructions?.trim()

    const preferredLanguageInstructions = `# ${this.messages.languageSettingsTitle}:\n\n${formatMessage(this.messages.defaultLanguage, { language: userLanguage })}\n\n${this.messages.languageRules}`
    if (settingsCustomInstructions || preferredLanguageInstructions) {
      const userInstructions = addUserInstructions(userLanguage, settingsCustomInstructions, preferredLanguageInstructions)
      systemPrompt += userInstructions
    }

    return systemPrompt
  }

  /**
   * Build MCP tools and resources system prompt section
   */
  private async buildMcpToolsSection(userLanguage: string): Promise<string | null> {
    try {
      const mcpServers = this.mcpHub.getActiveServers()

      const enabledServers = mcpServers.filter((server) => !server.disabled && server.status === 'connected')

      if (enabledServers.length === 0) {
        return null
      }

      const dbService = await ChatermDatabaseService.getInstance()
      const allToolStates = dbService.getAllMcpToolStates() // Record<string, boolean>
      // Key 格式: "serverName:toolName", Value: true/false

      const isToolEnabled = (serverName: string, toolName: string): boolean => {
        const key = `${serverName}:${toolName}`
        // 如果数据库中有记录，使用记录的值；否则默认为启用
        return allToolStates[key] !== undefined ? allToolStates[key] : true
      }

      const formatToolParameters = (tool: McpTool): string => {
        if (!tool.inputSchema || !tool.inputSchema.properties) {
          return 'No parameters required'
        }

        const params: string[] = []
        const requiredParams = tool.inputSchema.required || []

        for (const [paramName, paramSchema] of Object.entries(tool.inputSchema.properties)) {
          const isRequired = requiredParams.includes(paramName)
          const paramType = paramSchema.type || 'unknown'
          const paramDesc = paramSchema.description || ''
          const requiredMark = isRequired ? 'required' : 'optional'
          params.push(`       - ${paramName} (${paramType}, ${requiredMark}): ${paramDesc}`.trim())
        }

        return params.length > 0 ? params.join('\n') : 'No parameters required'
      }

      const serverDescriptions: string[] = []
      const isChinese = userLanguage === 'zh-CN'

      for (const server of enabledServers) {
        const enabledTools = (server.tools || []).filter((tool) => isToolEnabled(server.name, tool.name))
        const resources = server.resources || []
        const resourceTemplates = server.resourceTemplates || []

        if (enabledTools.length === 0 && resources.length === 0 && resourceTemplates.length === 0) {
          continue
        }

        let serverDesc = `### Server: ${server.name}\n`

        // Add tools list
        if (enabledTools.length > 0) {
          const toolsLabel = isChinese ? '工具' : 'Tools'
          serverDesc += `- **${toolsLabel}** (${enabledTools.length} available):\n`
          enabledTools.forEach((tool, index) => {
            serverDesc += `  ${index + 1}. ${tool.name}\n`
            if (tool.description) {
              serverDesc += `     ${isChinese ? '描述' : 'Description'}: ${tool.description}\n`
            }
            const paramsDesc = formatToolParameters(tool)
            if (paramsDesc !== 'No parameters required') {
              serverDesc += `     ${isChinese ? '参数' : 'Parameters'}:\n${paramsDesc}\n`
            }
          })
        }

        // Add resources list
        if (resources.length > 0 || resourceTemplates.length > 0) {
          const resourcesLabel = isChinese ? '资源' : 'Resources'
          serverDesc += `- **${resourcesLabel}** (${resources.length + resourceTemplates.length} available):\n`
          resources.forEach((resource) => {
            const resourceDesc = resource.description ? ` - ${resource.description}` : ''
            serverDesc += `  - ${resource.uri}${resourceDesc}\n`
          })
          resourceTemplates.forEach((template) => {
            const templateDesc = template.description ? ` - ${template.description}` : ''
            serverDesc += `  - ${template.uriTemplate}${templateDesc}\n`
          })
        }

        serverDescriptions.push(serverDesc)
      }

      if (serverDescriptions.length === 0) {
        return null
      }

      const sectionTitle = isChinese ? '# MCP 工具和资源' : '# MCP Tools and Resources'
      const sectionHeader = isChinese
        ? '## 可用 MCP 服务器\n\n您可以使用以下 MCP 服务器及其工具：'
        : '## Available MCP Servers\n\nYou have access to the following MCP servers and their tools:'

      return `${sectionTitle}\n\n${sectionHeader}\n\n${serverDescriptions.join('\n')}`
    } catch (error) {
      logger.error('Failed to build MCP tools section', { error: error })
      return null
    }
  }

  /**
   * Build skills section for system prompt
   */
  private buildSkillsSection(): string | null {
    logger.debug('[Skills] buildSkillsSection called', { hasSkillsManager: !!this.skillsManager })

    if (!this.skillsManager) {
      logger.debug('[Skills] No skillsManager available')
      return null
    }

    try {
      const skillsPrompt = this.skillsManager.buildSkillsPrompt()
      logger.debug('[Skills] Skills prompt length', { value: skillsPrompt?.length || 0 })

      if (skillsPrompt && skillsPrompt.trim()) {
        return skillsPrompt
      }
      return null
    } catch (error) {
      logger.error('Failed to build skills section', { error: error })
      return null
    }
  }

  // Todo tool handling methods
  private async handleTodoWriteToolUse(block: ToolUse): Promise<void> {
    try {
      const todosParam = (block as { params?: { todos?: unknown } }).params?.todos

      if (todosParam === undefined || todosParam === null) {
        await this.pushToolResult(this.getToolDescription(block), 'Todo write failed: missing todos parameter', { dontLock: true })
        return
      }

      let todos: Todo[]
      // Support both string (JSON text) and structured array/object forms
      if (typeof todosParam === 'string') {
        try {
          todos = JSON.parse(todosParam) as Todo[]
        } catch (parseError) {
          await this.pushToolResult(this.getToolDescription(block), `Todo write failed: JSON parse error - ${parseError}`, { dontLock: true })
          return
        }
      } else if (Array.isArray(todosParam)) {
        todos = todosParam as Todo[]
      } else if (typeof todosParam === 'object') {
        // Some models/parsers may directly pass objects (e.g., { todos: [...] }), handle compatibility here
        // If the object itself looks like a wrapper for todos array, try to extract
        if (Array.isArray((todosParam as { todos?: unknown[] }).todos)) {
          todos = (todosParam as { todos: Todo[] }).todos
        } else {
          // Could also be a single todo object directly, wrap uniformly as array
          todos = [todosParam as Todo]
        }
      } else {
        logger.error(`[Task] Unsupported todos parameter type: ${typeof todosParam}`)
        await this.pushToolResult(this.getToolDescription(block), 'Todo write failed: todos parameter type not supported', { dontLock: true })
        return
      }

      const params: TodoWriteParams = { todos }
      const result = await TodoWriteTool.execute(params, this.taskId)

      // Allow todo_write to be combined with another tool in the same message
      await this.pushToolResult(this.getToolDescription(block), result, { dontLock: true })

      // Send todo update event to renderer process
      await this.postMessageToWebview({
        type: 'todoUpdated',
        todos: todos,
        sessionId: this.taskId,
        taskId: this.taskId,
        changeType: 'updated',
        triggerReason: 'agent_update'
      })
    } catch (error) {
      logger.error(`[Task] todo_write tool call handling failed`, { error: error })
      await this.pushToolResult(this.getToolDescription(block), `Todo write failed: ${error instanceof Error ? error.message : String(error)}`, {
        dontLock: true
      })
    }
  }

  private async handleTodoReadToolUse(block: ToolUse): Promise<void> {
    try {
      const params: TodoReadParams = {} // TodoRead doesn't need parameters
      const result = await TodoReadTool.execute(params, this.taskId)
      // Allow todo_read to be combined with another tool in the same message
      await this.pushToolResult(this.getToolDescription(block), result, { dontLock: true })
    } catch (error) {
      await this.pushToolResult(this.getToolDescription(block), `Todo 读取失败: ${error instanceof Error ? error.message : String(error)}`, {
        dontLock: true
      })
    }
  }

  /**
   * Handle summarize_to_knowledge tool: sends knowledge summary to frontend for file creation.
   * The frontend is responsible for creating the file and opening the editor tab.
   */
  private async handleSummarizeToKnowledgeToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const fileName = block.params.file_name
    const summary = block.params.summary

    try {
      // Handle partial streaming (parameters may be incomplete)
      if (block.partial) {
        await this.say(
          'knowledge_summary',
          JSON.stringify({
            fileName: fileName || '',
            summary: summary || ''
          }),
          true
        )
        return
      }

      // Only validate required parameters when streaming is complete
      if (!fileName) {
        await this.handleMissingParam('file_name', toolDescription, 'summarize_to_knowledge')
        return
      }

      if (!summary) {
        await this.handleMissingParam('summary', toolDescription, 'summarize_to_knowledge')
        return
      }

      // Send final message with complete parameters
      await this.say(
        'knowledge_summary',
        JSON.stringify({
          fileName,
          summary
        }),
        false
      )

      await this.pushToolResult(toolDescription, `Knowledge summary has been sent to knowledge base. File: ${fileName}.md`)

      await this.saveCheckpoint()
    } catch (error) {
      logger.error('[Task] summarize_to_knowledge failed', { error: error })
      await this.pushToolResult(toolDescription, `Failed to save knowledge: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /**
   * Handle summarize_to_skill tool use.
   * Sends skill data to the frontend for creation.
   */
  private async handleSummarizeToSkillToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const skillName = block.params.skill_name
    const description = block.params.description
    const content = block.params.content

    try {
      // Handle partial streaming (parameters may be incomplete)
      if (block.partial) {
        await this.say(
          'skill_summary',
          JSON.stringify({
            skillName: skillName || '',
            description: description || '',
            content: content || ''
          }),
          true
        )
        return
      }

      // Only validate required parameters when streaming is complete
      if (!skillName) {
        await this.handleMissingParam('skill_name', toolDescription, 'summarize_to_skill')
        return
      }

      if (!description) {
        await this.handleMissingParam('description', toolDescription, 'summarize_to_skill')
        return
      }

      if (!content) {
        await this.handleMissingParam('content', toolDescription, 'summarize_to_skill')
        return
      }

      // Send final message with complete parameters
      await this.say(
        'skill_summary',
        JSON.stringify({
          skillName,
          description,
          content
        }),
        false
      )

      await this.pushToolResult(toolDescription, `Skill has been created successfully. Name: ${skillName}`)

      await this.saveCheckpoint()
    } catch (error) {
      logger.error('[Task] summarize_to_skill failed', { error: error })
      await this.pushToolResult(toolDescription, `Failed to create skill: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  private getKbSearchLabel(locale: string): string {
    return getKbSearchEnabledLabel(locale)
  }

  private buildKbSearchContentParts(results: KbSearchResult[], locale: string): ContentPart[] {
    const kbLabel = this.getKbSearchLabel(locale)
    const kbRoot = getKnowledgeBaseRoot()
    const contentParts: ContentPart[] = [{ type: 'text', text: `${kbLabel}:` }]

    for (const result of results) {
      const relPath = result.path.replace(/\\/g, '/')
      contentParts.push({
        type: 'chip',
        chipType: 'doc',
        ref: {
          absPath: path.join(kbRoot, relPath).replace(/\\/g, '/'),
          relPath,
          name: path.basename(relPath),
          type: 'file',
          startLine: result.startLine,
          endLine: result.endLine
        }
      })
    }

    return contentParts
  }

  // ---------------------------------------------------------------------------
  // DB-AI tool dispatch helpers (§9.5 / §9.6).
  //
  // A DB tool invocation:
  //   1. Requires `workspace === 'database'` AND a valid `dbContext` (both
  //      already checked by the workspace-visibility gate; we re-verify
  //      dbContext here for defensive reasons).
  //   2. Resolves a lazily-created per-task DB-AI independent session. The
  //      session is held on the Task instance so subsequent DB tool calls
  //      reuse metadata cache and the driver connection.
  //   3. Executes the pure tool function (exported from ./db-tools/*.ts).
  //   4. Forwards the `DbToolResult<T>` to the model via pushToolResult /
  //      pushToolError. No command-approval prompt ever fires.
  // ---------------------------------------------------------------------------

  /**
   * Resolve or create the per-task DB-AI independent session. Throws when the
   * task is not in the database workspace or when `dbContext` is missing —
   * callers translate that into a tool error.
   */
  private async getOrCreateDbAiSession(): Promise<DbAiActiveSession> {
    if (this.workspace !== 'database' || !this.dbContext) {
      throw new Error('db-tool called outside database workspace')
    }
    if (this.dbAiSession && !this.dbAiSession.isClosed) return this.dbAiSession
    if (this.dbAiSession?.isClosed) {
      this.dbAiSession = undefined
    }
    const session = await openDbAiSession({
      assetId: this.dbContext.assetId,
      owner: { type: 'task', taskId: this.taskId },
      databaseName: this.dbContext.databaseName,
      schemaName: this.dbContext.schemaName
    })
    this.dbAiSession = session
    return session
  }

  /**
   * Shared dispatch for every DB tool. Handles session resolution, error
   * sanitization, and checkpoint/save. Each case in `handleToolUse()` passes
   * a closure that invokes the specific tool's pure function.
   */
  private async handleDbToolUse<T>(block: ToolUse, runner: (session: DbAiActiveSession) => Promise<DbToolResult<T>>): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      if (this.workspace !== 'database') {
        await this.pushToolResult(
          toolDescription,
          this.responseFormatter.toolError(`Tool '${block.name}' is only available in the database workspace.`)
        )
        return
      }
      if (!this.dbContext) {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`Tool '${block.name}' requires a database connection context.`))
        return
      }
      const session = await this.getOrCreateDbAiSession()
      const result = await runner(session)
      if (result.ok) {
        const payload = JSON.stringify(result.data, null, 2)
        const maybeSql = (result.data as { executedSql?: unknown })?.executedSql
        const sql = typeof maybeSql === 'string' && maybeSql.trim().length > 0 ? maybeSql : null
        const maybeColumns = (result.data as { columns?: unknown })?.columns
        const maybeRows = (result.data as { rows?: unknown })?.rows
        const isTabular =
          Array.isArray(maybeColumns) &&
          maybeColumns.every((c) => typeof c === 'string') &&
          Array.isArray(maybeRows) &&
          maybeRows.every((row) => row && typeof row === 'object' && !Array.isArray(row))
        if (isTabular) {
          await this.say('db_query_result', payload, false)
        } else {
          const preview = sql
            ? `### SQL\n\`\`\`sql\n${sql}\n\`\`\`\n\n### Result\n\`\`\`json\n${payload}\n\`\`\``
            : `### Result\n\`\`\`json\n${payload}\n\`\`\``
          await this.say('text', preview, false)
        }
        // DB workspace metadata results must remain inline so the model can
        // immediately reason over row contents without a follow-up offload
        // file read path.
        await this.pushToolResult(toolDescription, this.responseFormatter.toolResult(payload), { skipOffload: true })
      } else {
        // `errorMessage` is already user-safe (no SQL fragments / credentials).
        // We forward `errorCode` as a machine-readable prefix so the model
        // can react deterministically (e.g. retry with list_tables first).
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`${result.errorCode}: ${result.errorMessage}`))
      }
      this.didAlreadyUseTool = true
      await this.saveCheckpoint()
    } catch (error) {
      const err = error as { code?: string; message?: string }
      logger.error('[Task] db-tool dispatch failed', {
        event: 'task.db-tool.fail',
        toolName: block.name,
        taskId: this.taskId,
        workspace: this.workspace,
        errorCode: err?.code
      })
      // On timeout the session's connection has already been closed by the
      // onTimeout callback. Clear the cached session reference so the next
      // tool call opens a fresh connection rather than reusing the dead handle.
      if (err?.code === 'E_QUERY_TIMEOUT') {
        this.dbAiSession = undefined
      }
      await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`E_UNEXPECTED: ${err?.code ?? 'driver error'}`))
    }
  }

  /**
   * DB write tool dispatch with explicit user approval, reusing the same
   * command-approval UX as server workspace.
   */
  private async handleDbWriteToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      if (this.workspace !== 'database') {
        await this.pushToolResult(
          toolDescription,
          this.responseFormatter.toolError(`Tool '${block.name}' is only available in the database workspace.`)
        )
        return
      }
      if (!this.dbContext) {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`Tool '${block.name}' requires a database connection context.`))
        return
      }

      const sql = (block.params.sql ?? '').trim()
      if (!sql) {
        await this.handleMissingParam('sql', toolDescription, 'execute_write_query')
        return
      }

      // Classify before prompting. The approval dialog is the user's last look
      // at this SQL, so it must not appear for input the tool will refuse
      // anyway. Dialect comes from dbContext rather than a session so nothing
      // connects before approval.
      const preflight = preflightWriteSql(sql, this.dbContext.dbType)
      if (!preflight.ok) {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`${preflight.errorCode}: ${preflight.errorMessage}`))
        this.didAlreadyUseTool = true
        await this.saveCheckpoint()
        return
      }

      // Reuse server-agent command approval UI/flow.
      const didApprove = await this.askApproval(toolDescription, 'db_sql_approval', sql, { toolName: block.name })
      if (!didApprove) {
        await this.saveCheckpoint()
        return
      }

      const session = await this.getOrCreateDbAiSession()
      const result = await runExecuteWriteQuery(session, {
        database: block.params.database,
        schema: block.params.schema,
        sql
      })

      if (result.ok) {
        const payload = JSON.stringify(result.data, null, 2)
        await this.say('db_query_result', payload, false)
        await this.pushToolResult(toolDescription, this.responseFormatter.toolResult(payload), { skipOffload: true })
      } else {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`${result.errorCode}: ${result.errorMessage}`))
      }

      this.didAlreadyUseTool = true
      await this.saveCheckpoint()
    } catch (error) {
      const err = error as { code?: string }
      logger.error('[Task] db-write-tool dispatch failed', {
        event: 'task.db-write-tool.fail',
        toolName: block.name,
        taskId: this.taskId,
        workspace: this.workspace,
        errorCode: err?.code
      })
      if (err?.code === 'E_QUERY_TIMEOUT') {
        this.dbAiSession = undefined
      }
      await this.pushToolResult(toolDescription, this.responseFormatter.toolError(`E_UNEXPECTED: ${err?.code ?? 'driver error'}`))
    }
  }

  private async handleListHostsToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const search = block.params.search ?? ''
      const limit = parseBoundedInt(block.params.limit, LIST_HOSTS_DEFAULT_LIMIT, 1, LIST_HOSTS_MAX_LIMIT)
      const offset = parseBoundedInt(block.params.offset, 0, 0, Number.MAX_SAFE_INTEGER)
      const dbService = await ChatermDatabaseService.getInstance()
      const targets: ManagedTarget[] = dbService.listMcpTargets(search, limit, offset)
      for (const target of targets) {
        if (sharesAddress(target, targets)) {
          target.username = await this.lookupUsername(target.target_id)
        }
      }
      const summary = formatManagedHosts(targets, limit, offset)
      await this.say('search_result', summary, false)
      await this.pushToolResult(toolDescription, summary)
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'listing hosts', error as Error)
      await this.saveCheckpoint()
    }
  }

  /** Run one read-only subagent per host at the same time and hand their reports to the model. */
  private async handleSpawnAgentsToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const launcher = this.subagentLauncher
      const chatSettings = await this.getChatSettings()
      // Subagents and scheduled tasks run unattended, and must not start agents of their own.
      if (!launcher || this.unattendedRun || chatSettings?.mode !== 'agent') {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(this.messages.subagentsUnavailable))
        await this.saveCheckpoint()
        return
      }

      let agents: Array<{ spec: SubagentSpec; host: Host }>
      try {
        agents = await Promise.all(
          parseSubagentSpecs(block.params.agents).map(async (spec) => {
            const host = await this.resolveTargetHost(spec.host)
            if (!host?.uuid) throw new Error(`host ${spec.host} is not a managed host`)
            return { spec, host }
          })
        )
      } catch (error) {
        this.consecutiveMistakeCount++
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError(error instanceof Error ? error.message : String(error)))
        await this.saveCheckpoint()
        return
      }

      const tasks = agents.map(({ spec }) => `- ${spec.host}: ${spec.task}`).join('\n')
      // Subagents run read-only commands without asking, so they need the same consent as those commands.
      const autoRunsReadOnly = this.autoApprovalSettings.enabled && this.autoApprovalSettings.actions.executeSafeCommands
      if (!autoRunsReadOnly) {
        const question: ChatermAskQuestion = {
          question: formatMessage(this.messages.subagentsApprovalQuestion, { count: agents.length, tasks }),
          options: [this.messages.subagentsApprove, this.messages.subagentsReject]
        }
        const { text } = await this.ask('followup', JSON.stringify(question), false)
        await this.recordFollowupAnswer(question, text ? { selected: text } : { skipped: true })
        if (text !== this.messages.subagentsApprove) {
          const feedback = text && text !== this.messages.subagentsReject ? `\n<feedback>\n${text}\n</feedback>` : ''
          await this.pushToolResult(toolDescription, `${this.messages.subagentsRejected}${feedback}`)
          await this.saveCheckpoint()
          return
        }
      }

      // One message lists the subagents and is updated as they finish. Updates are queued so they cannot overtake each other.
      let latest: SubagentInfo[] = []
      let shown: Promise<void> = Promise.resolve()
      const show = (infos: SubagentInfo[], partial: boolean) => {
        latest = infos
        shown = shown.then(() => this.say('subagents', JSON.stringify(infos), partial)).catch(() => undefined)
        return shown
      }
      const run = runSubagents(agents, launcher, this.api.getModel().id, undefined, (infos) => void show(infos, true))
      this.cancelSubagents = run.cancel
      void show(run.agents, true)
      const results = await run.results
      this.cancelSubagents = undefined

      await show(latest, false)
      if (this.abort) {
        // say() refuses to run once the task is stopped, so the final states are written to the message directly.
        const message = findLast(this.chatermMessages, (m) => m.say === 'subagents')
        if (message) {
          message.text = JSON.stringify(latest)
          message.partial = false
          await this.saveChatermMessagesAndUpdateHistory()
          await this.postMessageToWebview({ type: 'subagentsUpdated', messageTs: message.ts, text: message.text })
        }
      }
      await this.pushToolResult(toolDescription, formatSubagentResults(results))
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'spawning agents', error as Error)
      await this.saveCheckpoint()
    }
  }

  /** Create a scheduled task on behalf of the user, who must confirm it first. */
  private async handleCreateScheduledTaskToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      if (this.unattendedRun) {
        await this.pushToolResult(toolDescription, this.responseFormatter.toolError('A scheduled task cannot create scheduled tasks.'))
        await this.saveCheckpoint()
        return
      }
      const { name, prompt, ip, schedule } = block.params
      if (!name || !prompt || !ip || !schedule) {
        const missing = !name ? 'name' : !prompt ? 'prompt' : !ip ? 'ip' : 'schedule'
        await this.handleMissingParam(missing, toolDescription, 'create_scheduled_task')
        return
      }
      const addresses = ip.split(',').map((address) => address.trim())
      const resolved = await Promise.all(addresses.filter(Boolean).map((address) => this.resolveTargetHost(address)))
      const hosts = resolved.filter((host): host is Host => !!host)
      const scheduleText = schedule.trim()
      const input = validateScheduledTaskInput({
        name,
        prompt,
        hosts,
        // A date and time means a single run; anything else is taken as a cron expression.
        schedule: /^\d{4}-/.test(scheduleText) ? { kind: 'once', at: scheduleText } : { kind: 'cron', expression: scheduleText },
        enabled: true,
        allowWrites: block.params.allow_writes?.trim().toLowerCase() === 'true',
        timeoutMinutes: DEFAULT_RUN_TIMEOUT_MINUTES
      })

      const messages = this.messages
      const question: ChatermAskQuestion = {
        title: messages.scheduledTaskConfirmTitle,
        question: formatMessage(messages.scheduledTaskConfirmQuestion, {
          name: input.name,
          schedule:
            input.schedule.kind === 'once'
              ? formatMessage(messages.scheduledTaskOnce, { at: input.schedule.at })
              : formatMessage(messages.scheduledTaskCron, { expression: scheduleText }),
          hosts: input.hosts.map((host) => host.host).join(', '),
          mode: input.allowWrites ? messages.scheduledTaskWritesAllowed : messages.scheduledTaskReadOnly,
          prompt: input.prompt
        }),
        options: [messages.scheduledTaskCreate, messages.scheduledTaskCancel]
      }
      const { text, contentParts } = await this.ask('followup', JSON.stringify(question), false)
      // Only the Create option creates the task. Anything else the user answers is passed on to the model.
      const approved = text === messages.scheduledTaskCreate
      let answer = ''
      if (approved || text === messages.scheduledTaskCancel) {
        await this.recordFollowupAnswer(question, { selected: text })
      } else if (text?.trim()) {
        await this.saveUserMessage(text, contentParts)
        answer = ` Their answer:\n<answer>\n${text}\n</answer>`
      } else {
        await this.recordFollowupAnswer(question, { skipped: true })
      }
      if (!approved) {
        await this.pushToolResult(toolDescription, `The user did not approve the scheduled task, so it was not created.${answer}`)
        await this.saveCheckpoint()
        return
      }

      const saved = (await ChatermDatabaseService.getInstance()).saveScheduledTask(input)
      logger.info('Agent created a scheduled task', {
        event: 'agent.task.scheduled_task.created',
        taskId: this.taskId,
        scheduledTaskId: saved.id,
        kind: input.schedule.kind,
        allowWrites: input.allowWrites
      })
      await this.pushToolResult(
        toolDescription,
        `Scheduled task "${input.name}" was created. It runs while Chaterm is open, and the user can change or delete it on the Scheduled Tasks page.`
      )
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'creating scheduled task', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async handleKbSearchToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    const query = block.params.query
    const maxResults = parseInt(block.params.max_results || '5', 10)

    try {
      if (!query) {
        await this.handleMissingParam('query', toolDescription, 'kb_search')
        return
      }

      const mgr = getKbSearchManager()
      if (!mgr) {
        await this.pushToolResult(toolDescription, 'Knowledge base search is not available. No embedding provider configured.')
        return
      }

      const results = await this.searchKnowledgeBase(query, mgr, Math.min(Math.max(maxResults, 1), 20))

      if (results.length === 0) {
        await this.pushToolResult(toolDescription, 'No relevant results found in the knowledge base.')
      } else {
        const formatted = results
          .map((r, i) => `[${i + 1}] ${r.path} (lines ${r.startLine}-${r.endLine}, score: ${r.score.toFixed(3)})\n${r.snippet}`)
          .join('\n\n---\n\n')
        await this.pushToolResult(toolDescription, `Found ${results.length} results:\n\n${formatted}`)
      }

      this.didAlreadyUseTool = true
      await this.saveCheckpoint()
    } catch (error) {
      logger.error('[Task] kb_search failed', { error })
      await this.pushToolResult(toolDescription, `Knowledge base search failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  private async searchKnowledgeBase(
    query: string,
    mgr: NonNullable<ReturnType<typeof getKbSearchManager>>,
    maxResults?: number
  ): Promise<KbSearchResult[]> {
    const startedAt = Date.now()
    let completedProgress: KbSearchProgress | undefined
    const sendProgress = async (progress: KbSearchProgress, contentParts?: ContentPart[]): Promise<void> => {
      const phaseComplete = progress.phase === 'completed' || progress.phase === 'failed'
      await this.say(
        'kb_search_progress',
        JSON.stringify({ ...progress, startedAt, elapsedMs: Math.max(progress.elapsedMs, Date.now() - startedAt) }),
        !phaseComplete,
        undefined,
        contentParts
      )
    }

    try {
      const rerankRuntime = await resolveKbRerankRuntime()
      const results = await mgr.search(query, {
        maxResults,
        reranker: rerankRuntime.reranker,
        onProgress: async (progress) => {
          if (progress.phase === 'completed') {
            completedProgress = progress
            return
          }
          await sendProgress(progress)
        }
      })
      const contentParts = results.length > 0 ? this.buildKbSearchContentParts(results, await this.getUserLocale()) : undefined
      await sendProgress(completedProgress ?? { phase: 'completed', elapsedMs: Date.now() - startedAt, resultCount: results.length }, contentParts)
      return results
    } catch (error) {
      await sendProgress({ phase: 'failed', elapsedMs: Date.now() - startedAt })
      throw error
    }
  }

  private async handleWebFetchToolUse(block: ToolUse): Promise<void> {
    const toolDescription = this.getToolDescription(block)
    try {
      const url = block.params.url
      if (!url) {
        await this.handleMissingParam('url', toolDescription, 'web_fetch')
        return
      }
      const extractMode = block.params.extract_mode === 'text' ? 'text' : 'markdown'
      const maxChars = block.params.max_chars ? parseInt(block.params.max_chars, 10) : undefined

      const result = await webFetch({
        url,
        extractMode: extractMode as 'markdown' | 'text',
        maxChars
      })
      await this.pushToolResult(toolDescription, result, { toolName: 'web_fetch' })
      this.didAlreadyUseTool = true
      await this.saveCheckpoint()
    } catch (error) {
      await this.handleToolError(toolDescription, 'web fetch', error as Error)
      await this.saveCheckpoint()
    }
  }

  private async performKbSearch(userContent: UserContent): Promise<string | null> {
    const mgr = getKbSearchManager()
    if (!mgr) return null

    // Extract text from user content to use as search query
    const queryParts: string[] = []
    for (const block of userContent) {
      if ('text' in block && typeof block.text === 'string') {
        const cleanedText = block.text.replace(/<\/?task\b[^>]*>/gi, '').trim()
        if (cleanedText) {
          queryParts.push(cleanedText)
        }
      }
    }
    const query = queryParts.join(' ').trim()
    if (!query) return null

    try {
      const results = await this.searchKnowledgeBase(query, mgr)
      if (results.length === 0) return null

      const formatted = results.map((r) => `[${r.path}:${r.startLine}-${r.endLine}] (score: ${r.score.toFixed(3)})\n${r.snippet}`).join('\n\n---\n\n')
      return `\n\n<knowledge_base_context>\nThe following knowledge base documents may be relevant to your task:\n\n${formatted}\n</knowledge_base_context>`
    } catch (error) {
      logger.error('[Task] First-request KB search failed', { error })
      return null
    }
  }

  async clearTodos(trigger: 'user_cancelled' | 'new_user_input'): Promise<void> {
    try {
      const { TodoStorage } = await import('../storage/todo/TodoStorage')
      const storage = new TodoStorage(this.taskId)
      const existingTodos = await storage.readTodos()

      if (existingTodos.length === 0) {
        TodoContextTracker.forSession(this.taskId).clearActiveTodo()
        return
      }

      await storage.deleteTodos()
      TodoContextTracker.forSession(this.taskId).clearActiveTodo()

      await this.postMessageToWebview({
        type: 'todoUpdated',
        todos: [],
        sessionId: this.taskId,
        taskId: this.taskId,
        changeType: 'updated',
        triggerReason: 'user_request'
      })

      logger.info(`[Task] Cleared todos due to ${trigger} for task ${this.taskId}`)
    } catch (error) {
      logger.error(`[Task] Failed to clear todos (${trigger}) for task ${this.taskId}`, {
        error: error
      })
    }
  }

  // 检查用户内容是否需要创建 todo（用于后续对话）
  private async checkUserContentForTodo(userContent: UserContent): Promise<void> {
    try {
      // 提取用户消息文本
      const userMessage = userContent
        .filter((content) => content.type === 'text')
        .map((content) => (content as { text: string }).text)
        .join(' ')
        .trim()

      if (userMessage && !userMessage.includes('<system-reminder>') && !userMessage.includes('<feedback>')) {
        logger.debug('[Smart Todo] Checking user content for todo creation', {
          event: 'agent.task.smart_todo.check.start',
          messageLength: userMessage.length
        })
        await this.checkAndCreateTodoIfNeeded(userMessage)
      }
    } catch (error) {
      logger.error('[Smart Todo] Failed to check user content for todo', { error: error })
    }
  }

  // 智能检测相关方法 - 使用优化后的检测逻辑
  private async checkAndCreateTodoIfNeeded(userMessage: string): Promise<void> {
    try {
      logger.debug('[Smart Todo] Analyzing user message', {
        event: 'agent.task.smart_todo.analyze',
        messageLength: userMessage.length
      })

      const shouldCreate = SmartTaskDetector.shouldCreateTodo(userMessage)
      logger.debug(`[Smart Todo] Should create todo: ${shouldCreate}`)

      if (shouldCreate) {
        // 获取用户语言设置
        let isChineseMode = false
        try {
          const userConfig = await getUserConfig()
          isChineseMode = userConfig?.language === 'zh-CN'
        } catch (error) {
          logger.debug(`[Smart Todo] 获取用户语言设置失败，使用默认语言`)
        }

        // 发送简化的核心系统消息给 Agent
        const coreMessage = TODO_SYSTEM_MESSAGES.complexTaskSystemMessage('', isChineseMode, userMessage)

        // 将提醒添加到用户消息内容中，而不是作为单独的消息
        this.userMessageContent.push({
          type: 'text',
          text: coreMessage
        })
      } else {
        logger.debug(`[Smart Todo] Task not complex enough for todo creation`)
      }
    } catch (error) {
      logger.error('[Smart Todo] Failed to check and create todo if needed', { error: error })
      // 不影响主要功能，只记录错误
    }
  }

  // Complete all in_progress todos when task is completed
  private async completeAllInProgressTodos(): Promise<void> {
    const methodName = 'completeAllInProgressTodos'
    logger.info(`[Task:${methodName}] Starting for task ${this.taskId}`)

    try {
      const { TodoStorage } = await import('../storage/todo/TodoStorage')
      const storage = new TodoStorage(this.taskId)
      const todos = await storage.readTodos()

      logger.info(`[Task:${methodName}] Read ${todos.length} todos for task ${this.taskId}`)

      if (todos.length === 0) {
        logger.info(`[Task:${methodName}] No todos found, skipping`)
        return
      }

      // Find all in_progress todos
      const inProgressTodos = todos.filter((todo) => todo.status === 'in_progress')

      logger.info(`[Task:${methodName}] Found ${inProgressTodos.length} in_progress todos`)

      if (inProgressTodos.length === 0) {
        logger.info(`[Task:${methodName}] No in_progress todos, skipping`)
        return
      }

      // Mark all in_progress todos as completed
      const now = new Date()
      const updatedTodos = todos.map((todo) => {
        if (todo.status === 'in_progress') {
          return {
            ...todo,
            status: 'completed' as const,
            completedAt: now,
            updatedAt: now,
            isFocused: false
          }
        }
        return todo
      })

      // Save updated todos
      logger.info(`[Task:${methodName}] Writing ${updatedTodos.length} todos to storage`)
      await storage.writeTodos(updatedTodos)
      logger.info(`[Task:${methodName}] Successfully wrote todos to storage`)

      // Send todo update event to renderer process
      logger.info(`[Task:${methodName}] Sending todoUpdated message to webview`)
      await this.postMessageToWebview({
        type: 'todoUpdated',
        todos: updatedTodos,
        sessionId: this.taskId,
        taskId: this.taskId,
        changeType: 'completed',
        triggerReason: 'agent_update'
      })
      logger.info(`[Task:${methodName}] Successfully sent todoUpdated message`)

      logger.info(`[Task:${methodName}] Auto-completed ${inProgressTodos.length} in_progress todos for task ${this.taskId}`)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      const errorStack = error instanceof Error ? error.stack : undefined
      logger.error(`[Task:${methodName}] Failed to complete in_progress todos for task ${this.taskId}`, {
        error: errorMessage,
        stack: errorStack,
        taskId: this.taskId
      })
    }
  }

  // 添加 todo 状态更新提醒
  private async addTodoStatusUpdateReminder(_commandResult: string): Promise<void> {
    try {
      const { TodoStorage } = await import('../storage/todo/TodoStorage')
      const storage = new TodoStorage(this.taskId)
      const todos = await storage.readTodos()

      if (todos.length === 0) {
        return
      }

      // 检查是否有活跃的 todo 任务
      const activeTodos = todos.filter((todo) => todo.status === 'in_progress')
      const pendingTodos = todos.filter((todo) => todo.status === 'pending')

      let reminderMessage = ''

      if (activeTodos.length > 0) {
        // 有进行中的任务，提醒完成
        const activeTodo = activeTodos[0]
        reminderMessage = `\n\n<todo-status-reminder>\n⚠️ 重要提醒：命令执行完成。如果任务 "${activeTodo.content}" 已完成，你必须立即使用 todo_write 工具将其状态更新为 "completed"。这是强制性的任务跟踪要求。\n\n如果任务尚未完成，请继续执行相关命令，完成后再更新状态。\n</todo-status-reminder>`
      } else if (pendingTodos.length > 0) {
        // 有待处理的任务，提醒开始
        const nextTodo = pendingTodos[0]
        reminderMessage = `\n\n<todo-status-reminder>\n⚠️ 重要提醒：准备开始任务 "${nextTodo.content}"。在执行任何相关命令之前，你必须先使用 todo_write 工具将其状态更新为 "in_progress"。这是强制性的任务跟踪要求。\n</todo-status-reminder>`
      }

      if (reminderMessage) {
        // 将提醒添加到用户消息内容中
        this.userMessageContent.push({
          type: 'text',
          text: reminderMessage
        })
      }
    } catch (error) {
      logger.error('[Task] 添加 todo 状态更新提醒失败', { error: error })
    }
  }
}
