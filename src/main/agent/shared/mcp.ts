//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

export const DEFAULT_MCP_TIMEOUT_SECONDS = 60 // matches Anthropic's default timeout in their MCP SDK
export const MIN_MCP_TIMEOUT_SECONDS = 1

export type McpServer = {
  name: string
  config: string
  status: 'connected' | 'connecting' | 'disconnected'
  error?: string
  tools?: McpTool[]
  resources?: McpResource[]
  resourceTemplates?: McpResourceTemplate[]
  disabled?: boolean
  timeout?: number
  type?: 'stdio' | 'http'
  autoApprove?: string[]
}

export type McpToolInputSchema = {
  properties?: Record<
    string,
    {
      description?: string
      type?: string

      [key: string]: any
    }
  >
  required?: string[]

  [key: string]: any
}

export type McpTool = {
  name: string
  description?: string
  inputSchema?: McpToolInputSchema
  autoApprove?: boolean
  // True when the server declares the tool read-only (annotations.readOnlyHint).
  // This is an untrusted hint for display only; never use it to skip approval.
  readOnly?: boolean
}

export type McpResource = {
  uri: string
  name: string
  mimeType?: string
  description?: string
}

export type McpResourceTemplate = {
  uriTemplate: string
  name: string
  description?: string
  mimeType?: string
}

export type McpResourceResponse = {
  _meta?: Record<string, any>
  contents: Array<{
    uri: string
    mimeType?: string
    text?: string
    blob?: string
  }>
}

export type McpToolCallResponse = {
  _meta?: Record<string, any>
  content: Array<
    | {
        type: 'text'
        text: string
      }
    | {
        type: 'image'
        data: string
        mimeType: string
      }
    | {
        type: 'audio'
        data: string
        mimeType: string
      }
    | {
        type: 'resource'
        resource: {
          uri: string
          mimeType?: string
          text?: string
          blob?: string
        }
      }
  >
  isError?: boolean
}

const INLINE_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
type InlineImageMimeType = (typeof INLINE_IMAGE_MIME_TYPES)[number]

/** Images of a tool result in the shape the chat view renders inline. */
export function extractMcpImageParts(response: McpToolCallResponse): Array<{ type: 'image'; mediaType: InlineImageMimeType; data: string }> {
  const parts: Array<{ type: 'image'; mediaType: InlineImageMimeType; data: string }> = []
  for (const item of response.content) {
    if (item.type !== 'image' || !item.data) continue
    const mediaType = INLINE_IMAGE_MIME_TYPES.find((type) => type === item.mimeType)
    if (mediaType) parts.push({ type: 'image', mediaType, data: item.data })
  }
  return parts
}
