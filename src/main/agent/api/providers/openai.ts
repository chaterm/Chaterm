//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

import { Anthropic } from '@anthropic-ai/sdk'
import OpenAI, { AzureOpenAI, type ClientOptions } from 'openai'
import { fetch as undiciFetch } from 'undici'
import { isContextWindowExceededError, withRetry } from '../retry'
import {
  ApiHandlerOptions,
  azureOpenAiDefaultApiVersion,
  ModelInfo,
  openAiCompatibleFastModeParams,
  openAiModelInfoSaneDefaults,
  resolveChatReasoningEffort
} from '@shared/api'
import { ApiHandler } from '../index'
import { convertToOpenAiMessages } from '../transform/openai-format'
import { convertToResponsesInput } from '../transform/responses-format'
import { yieldFinishReason, type ApiStream } from '../transform/stream'
import { convertToR1Format } from '../transform/r1-format'
import {
  NATIVE_TOOL_INSTRUCTION,
  accumulateNativeToolCalls,
  buildNativeToolXml,
  buildNativeTools,
  type NativeToolCall
} from '../transform/native-tools'
import type { ChatCompletionReasoningEffort } from 'openai/resources/chat/completions'
import { checkProxyConnectivity, getSharedDispatcher, shouldUseProxy } from './proxy/index'
const logger = createLogger('agent')

type OpenAiFetch = NonNullable<ClientOptions['fetch']>

// OpenAI-compatible relays may reject the SDK's x-stainless-* telemetry headers
// at their WAF layer. Keep authentication and custom headers intact while
// omitting these SDK-specific defaults.
// User-Agent is deliberately not stripped: undici's fetch re-adds its own
// `user-agent: undici` when the header is absent, which is more likely to be
// flagged by a WAF than the SDK's own `OpenAI/JS <version>`.
const OPENAI_SDK_FINGERPRINT_HEADERS: Record<string, null> = {
  'X-Stainless-Arch': null,
  'X-Stainless-Lang': null,
  'X-Stainless-OS': null,
  'X-Stainless-Package-Version': null,
  'X-Stainless-Retry-Count': null,
  'X-Stainless-Runtime': null,
  'X-Stainless-Runtime-Version': null,
  'X-Stainless-Timeout': null
}

function isAzureEndpoint(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false
  try {
    const parsed = new URL(baseUrl)
    return parsed.hostname.toLowerCase().endsWith('.azure.com')
  } catch {
    return false
  }
}

/**
 * Normalize the base URL for OpenAI SDK:
 * - URL ending with '#': strip '#', skip /v1 prefix (user wants direct path)
 * - URL already containing '/v1' path segment: use as-is
 * - Otherwise: auto-append /v1
 */
function normalizeBaseUrl(url: string | undefined): string | undefined {
  if (!url) return url
  const trimmed = url.trim()
  if (!trimmed) return trimmed

  // '#' at end = skip /v1 version prefix
  if (trimmed.endsWith('#')) {
    return trimmed.slice(0, -1)
  }

  // Check if URL already contains /v1 path segment
  try {
    const parsed = new URL(trimmed)
    const segments = parsed.pathname.split('/').filter(Boolean)
    if (segments.includes('v1')) {
      return trimmed
    }
  } catch {
    return trimmed
  }

  // Auto-add /v1
  const separator = trimmed.endsWith('/') ? '' : '/'
  return `${trimmed}${separator}v1`
}

// OpenAI reasoning models (o-series, GPT-5 and above) reject the legacy
// `max_tokens` on chat completions and require `max_completion_tokens`.
// Other OpenAI-compatible backends may only know `max_tokens`, so keep it there.
function requiresMaxCompletionTokens(modelId: string): boolean {
  return modelId.includes('o1') || modelId.includes('o3') || modelId.includes('o4') || modelId.startsWith('gpt-5') || modelId.startsWith('gpt-6')
}

// Statuses an endpoint answers with when it does not accept the `tools` parameter.
const TOOLS_REJECTED_STATUSES = new Set([400, 404, 422])

export class OpenAiHandler implements ApiHandler {
  private options: ApiHandlerOptions
  private client: OpenAI
  // Set once the endpoint rejected a request with tools and accepted the same request without them.
  private nativeToolsRejected = false

  constructor(options: ApiHandlerOptions) {
    this.options = options
    // Azure API shape slightly differs from the core API shape: https://github.com/openai/openai-node?tab=readme-ov-file#microsoft-azure-openai
    // Use azureApiVersion to determine if this is an Azure endpoint, since the URL may not always contain 'azure.com'
    const timeoutMs = this.options.requestTimeoutMs || 20000
    const dispatcher = shouldUseProxy(this.options) ? getSharedDispatcher(this.options.proxyConfig) : undefined
    const clientOptions: Pick<ClientOptions, 'baseURL' | 'defaultHeaders' | 'fetch' | 'fetchOptions' | 'timeout'> = {
      baseURL: normalizeBaseUrl(this.options.openAiBaseUrl),
      defaultHeaders: {
        ...OPENAI_SDK_FINGERPRINT_HEADERS,
        ...this.options.openAiHeaders
      },
      // undici v7's fetch only accepts dispatchers created by the same undici
      // copy, so ProxyAgent and fetch must come from this package together.
      fetch: undiciFetch as unknown as OpenAiFetch,
      ...(dispatcher ? { fetchOptions: { dispatcher } } : {}),
      timeout: timeoutMs
    }

    if (
      this.options.azureApiVersion ||
      (isAzureEndpoint(this.options.openAiBaseUrl) && !this.options.openAiModelId?.toLowerCase().includes('deepseek'))
    ) {
      this.client = new AzureOpenAI({
        ...clientOptions,
        apiKey: this.options.openAiApiKey ?? undefined,
        apiVersion: this.options.azureApiVersion || azureOpenAiDefaultApiVersion
      })
    } else {
      this.client = new OpenAI({
        ...clientOptions,
        apiKey: this.options.openAiApiKey ?? undefined
      })
    }
  }

  @withRetry()
  async *createMessage(systemPrompt: string, messages: Anthropic.Messages.MessageParam[]): ApiStream {
    const useResponsesApi = this.options.openAiModelInfo?.apiFormat === 'responses'

    if (useResponsesApi) {
      yield* this.createMessageViaResponses(systemPrompt, messages)
    } else {
      yield* this.createMessageViaChatCompletions(systemPrompt, messages)
    }
  }

  private async *createMessageViaChatCompletions(systemPrompt: string, messages: Anthropic.Messages.MessageParam[]): ApiStream {
    const modelId = this.options.openAiModelId ?? ''
    const isDeepseekReasoner = modelId.includes('deepseek-reasoner')
    const isR1FormatRequired = this.options.openAiModelInfo?.isR1FormatRequired ?? false
    const isReasoningModelFamily = modelId.includes('o1') || modelId.includes('o3') || modelId.includes('o4')
    const isGpt5OrAbove = modelId.startsWith('gpt-5') || modelId.startsWith('gpt-6')
    const supportsTemperature = !isReasoningModelFamily && !isGpt5OrAbove

    // The R1 format has no system role and its models do not take tools, so it keeps the XML path.
    const nativeTools = this.options.useNativeTools === true && !this.nativeToolsRejected && !isDeepseekReasoner && !isR1FormatRequired
    const buildMessages = (prompt: string): OpenAI.Chat.ChatCompletionMessageParam[] => {
      if (isDeepseekReasoner || isR1FormatRequired) {
        return convertToR1Format([{ role: 'user', content: prompt }, ...messages])
      }
      return [{ role: isReasoningModelFamily ? 'developer' : 'system', content: prompt }, ...convertToOpenAiMessages(messages)]
    }
    let temperature: number | undefined = this.options.openAiModelInfo?.temperature ?? openAiModelInfoSaneDefaults.temperature
    let reasoningEffort: ChatCompletionReasoningEffort | undefined = undefined
    let maxTokens: number | undefined

    if (this.options.openAiModelInfo?.maxTokens && this.options.openAiModelInfo.maxTokens > 0) {
      maxTokens = Number(this.options.openAiModelInfo.maxTokens)
    } else {
      maxTokens = undefined
    }

    if (isReasoningModelFamily) {
      // Prefer the effort the user picked in settings; ignore values this API does not accept.
      const configuredEffort = this.options.reasoningEffort
      reasoningEffort =
        configuredEffort === 'low' || configuredEffort === 'medium' || configuredEffort === 'high'
          ? configuredEffort
          : (this.options.o3MiniReasoningEffort as ChatCompletionReasoningEffort) || 'medium'
    }

    // The effort picked in the chat model selector applies to any model and wins over the settings value.
    reasoningEffort = resolveChatReasoningEffort(this.options.chatReasoningEffort) ?? reasoningEffort

    const createStream = (withTools: boolean) =>
      this.client.chat.completions.create({
        model: modelId,
        messages: buildMessages(withTools ? `${systemPrompt}\n\n${NATIVE_TOOL_INSTRUCTION}` : systemPrompt),
        ...(supportsTemperature && { temperature }),
        ...(requiresMaxCompletionTokens(modelId) ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
        reasoning_effort: reasoningEffort,
        ...openAiCompatibleFastModeParams(modelId, this.options.chatFastMode),
        // `tool_choice` is left at its default: compatible endpoints do not all accept "required",
        // and a model that answers in text or XML instead is still understood.
        ...(withTools && { tools: buildNativeTools(this.options.workspace ?? 'server') }),
        stream: true,
        stream_options: { include_usage: true }
      })

    let stream: Awaited<ReturnType<typeof createStream>>
    try {
      stream = await createStream(nativeTools)
    } catch (error) {
      const status = (error as { status?: number })?.status
      if (!nativeTools || !TOOLS_REJECTED_STATUSES.has(status ?? 0) || isContextWindowExceededError(error)) {
        throw error
      }
      // Many compatible endpoints and local models do not accept tools. Send the request the way
      // it was sent before; if that fails too, the error had nothing to do with the tools.
      stream = await createStream(false)
      this.nativeToolsRejected = true
      logger.warn('Endpoint rejected native tools, using XML tool calls for this model', { event: 'openai.native_tools.rejected', status })
    }

    const pendingToolCalls = new Map<number, NativeToolCall>()

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta
      if (delta?.tool_calls) {
        accumulateNativeToolCalls(pendingToolCalls, delta.tool_calls)
      }

      if (delta?.content) {
        yield {
          type: 'text',
          text: delta.content
        }
      }

      if (delta && 'reasoning_content' in delta && delta.reasoning_content) {
        yield {
          type: 'reasoning',
          reasoning: (delta.reasoning_content as string | undefined) || ''
        }
      }

      yield* yieldFinishReason(chunk.choices[0]?.finish_reason)

      if (chunk.usage) {
        yield {
          type: 'usage',
          inputTokens: chunk.usage.prompt_tokens || 0,
          outputTokens: chunk.usage.completion_tokens || 0
        }
      }
    }

    // One tool runs per turn, so only the first call is bridged into the XML the agent loop reads.
    const toolXml = buildNativeToolXml([...pendingToolCalls.values()][0])
    if (toolXml) {
      yield { type: 'text', text: toolXml, nativeToolCall: true }
    }
  }

  private async *createMessageViaResponses(systemPrompt: string, messages: Anthropic.Messages.MessageParam[]): ApiStream {
    const modelId = this.options.openAiModelId ?? ''
    const isReasoningModelFamily = modelId.includes('o1') || modelId.includes('o3') || modelId.includes('o4')
    const isGpt5OrAbove = modelId.startsWith('gpt-5') || modelId.startsWith('gpt-6')
    const supportsTemperature = !isReasoningModelFamily && !isGpt5OrAbove
    const temperature: number | undefined = this.options.openAiModelInfo?.temperature ?? openAiModelInfoSaneDefaults.temperature
    let maxTokens: number | undefined

    if (this.options.openAiModelInfo?.maxTokens && this.options.openAiModelInfo.maxTokens > 0) {
      maxTokens = Number(this.options.openAiModelInfo.maxTokens)
    } else {
      maxTokens = undefined
    }

    const input = convertToResponsesInput(messages)
    const responseInput = systemPrompt ? [{ role: 'developer' as const, content: systemPrompt }, ...input] : input
    const chatEffort = resolveChatReasoningEffort(this.options.chatReasoningEffort)

    const stream = await this.client.responses.create({
      model: modelId,
      input: responseInput,
      ...(supportsTemperature && temperature !== undefined && { temperature }),
      ...(maxTokens !== undefined && { max_output_tokens: maxTokens }),
      ...(chatEffort && { reasoning: { effort: chatEffort } }),
      ...openAiCompatibleFastModeParams(modelId, this.options.chatFastMode),
      stream: true
    })

    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') {
        yield { type: 'text', text: event.delta }
      }

      if (event.type === 'response.reasoning_text.delta') {
        yield { type: 'reasoning', reasoning: event.delta }
      }

      if (event.type === 'response.incomplete') {
        yield* yieldFinishReason(event.response.incomplete_details?.reason)
      }

      if (event.type === 'response.completed') {
        const usage = event.response.usage
        yield {
          type: 'usage',
          inputTokens: usage?.input_tokens || 0,
          outputTokens: usage?.output_tokens || 0,
          reasoningTokens: usage?.output_tokens_details?.reasoning_tokens || 0
        }
      }
    }
  }

  getModel(): { id: string; info: ModelInfo } {
    return {
      id: this.options.openAiModelId ?? '',
      info: { ...openAiModelInfoSaneDefaults, ...(this.options.openAiModelInfo || {}) }
    }
  }

  async validateApiKey(): Promise<{ isValid: boolean; error?: string }> {
    try {
      // Validate proxy
      if (shouldUseProxy(this.options)) {
        await checkProxyConnectivity(this.options.proxyConfig)
      }

      const useResponsesApi = this.options.openAiModelInfo?.apiFormat === 'responses'
      const validationMaxOutputTokens = 16

      if (useResponsesApi) {
        await this.client.responses.create({
          model: this.options.openAiModelId || '',
          input: 'test',
          max_output_tokens: validationMaxOutputTokens
        })
      } else {
        const modelId = this.options.openAiModelId || ''
        await this.client.chat.completions.create({
          model: modelId,
          messages: [{ role: 'user', content: 'test' }],
          ...(requiresMaxCompletionTokens(modelId) ? { max_completion_tokens: validationMaxOutputTokens } : { max_tokens: validationMaxOutputTokens })
        })
      }
      return { isValid: true }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      if (errorMessage.includes('max_tokens or model output limit was reached')) {
        logger.warn('OpenAI compatible validation hit output limit, treating api key as valid', {
          model: this.options.openAiModelId,
          apiFormat: this.options.openAiModelInfo?.apiFormat
        })
        return { isValid: true }
      }
      logger.error('OpenAI compatible configuration validation failed', {
        event: 'openai.validate.failed',
        message: errorMessage,
        status: (error as { status?: number })?.status
      })
      return {
        isValid: false,
        error: `Validation failed:  ${errorMessage}`
      }
    }
  }

  async fetchModels(): Promise<{ models: string[]; error?: string }> {
    try {
      const response = await this.client.models.list()
      const models = response.data.map((m) => m.id).sort()
      return { models }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      return { models: [], error: `Failed to fetch models: ${errorMessage}` }
    }
  }
}
