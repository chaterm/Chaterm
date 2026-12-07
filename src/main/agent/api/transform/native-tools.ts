// Copyright (c) 2025-present, chaterm.ai  All rights reserved.
// This source code is licensed under the GPL-3.0

import type OpenAI from 'openai'
import { getToolMetadata, registeredToolNames } from '../../core/task/tool-registry'
import type { ToolUseName } from '../../core/assistant-message'
import { encodeNativeParam } from '../../shared/native-tools'

export const NATIVE_TOOL_INSTRUCTION = `
# Native tool calling

Native functions are available for every Chaterm tool documented above. Call exactly one function per turn: the one whose name matches the tool you need, with its parameters as a JSON object. Do not write XML or DSML tool markup in message content. When the task is complete, call the attempt_completion function.
`

export interface NativeToolCall {
  id: string
  name: string
  arguments: string
}

/**
 * Build native function schemas from the tool registry. Descriptions live in
 * the system prompt; the schema only needs to expose the accepted parameter
 * names so the model can produce structured arguments.
 */
export function buildNativeTools(workspace: 'server' | 'database' = 'server'): OpenAI.Chat.ChatCompletionTool[] {
  return registeredToolNames
    .filter((name) => {
      const metadata = getToolMetadata(name)
      return !metadata || metadata.allowedIn.includes(workspace)
    })
    .map((name) => {
      const metadata = getToolMetadata(name)
      const properties: Record<string, { type: 'string' }> = {}
      for (const param of metadata?.paramNames ?? []) {
        properties[param] = { type: 'string' }
      }
      return {
        type: 'function' as const,
        function: {
          name,
          description: `Chaterm tool "${name}". Use the parameter names documented in the system prompt.`,
          parameters: {
            type: 'object',
            properties,
            additionalProperties: true
          }
        }
      }
    })
}

/**
 * Convert one native tool call into Chaterm's XML tool syntax. Parameter values
 * are base64 encoded so commands, file contents and JSON strings cannot break
 * the XML framing; the parser decodes them again.
 */
export function buildNativeToolXml(call: NativeToolCall | undefined): string {
  if (!call?.name) return ''
  const metadata = getToolMetadata(call.name as ToolUseName)
  if (!metadata) return ''

  let args: Record<string, unknown>
  try {
    args = JSON.parse(call.arguments || '{}')
    // Weaker models sometimes encode the arguments object twice, as a JSON string holding JSON.
    if (typeof args === 'string') {
      args = JSON.parse(args)
    }
  } catch {
    // Arguments cut off mid-way are rejected, never repaired into a different call.
    return ''
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return ''

  const parts: string[] = []
  for (const param of metadata.paramNames) {
    const value = args[param]
    if (value === undefined || value === null) continue
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    if (text === undefined) continue
    parts.push(`<${param}>${encodeNativeParam(text)}</${param}>`)
  }

  // The model supplied arguments but none of them belong to this tool; let the
  // task retry instead of executing the tool with no parameters.
  if (parts.length === 0 && Object.keys(args).length > 0) return ''

  return `<${call.name}>${parts.join('')}</${call.name}>`
}

/** Merge the tool call fragments of one streamed chunk into the calls collected so far, keyed by their index. */
export function accumulateNativeToolCalls(
  pending: Map<number, NativeToolCall>,
  deltas: OpenAI.Chat.ChatCompletionChunk.Choice.Delta.ToolCall[]
): void {
  for (const toolCall of deltas) {
    const index = toolCall.index ?? 0
    const current = pending.get(index) ?? { id: '', name: '', arguments: '' }
    if (toolCall.id) current.id = toolCall.id
    if (toolCall.function?.name) current.name += toolCall.function.name
    if (toolCall.function?.arguments) current.arguments += toolCall.function.arguments
    pending.set(index, current)
  }
}
