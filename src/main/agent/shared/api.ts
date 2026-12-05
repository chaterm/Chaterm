//  Copyright (c) 2025-present, chaterm.ai  All rights reserved.
//  This source code is licensed under the GPL-3.0
//
// Copyright (c) 2025 cline Authors, All rights reserved.
// Licensed under the Apache License, Version 2.0

import { ProxyConfig } from './Proxy'

export type ApiProvider = 'anthropic' | 'bedrock' | 'litellm' | 'deepseek' | 'default' | 'openai' | 'ollama'

export interface ApiHandlerOptions {
  apiModelId?: string
  taskId?: string // Used to identify the task in API requests
  /** Use the provider's native tool-calling API instead of prompt-level XML tools. */
  useNativeTools?: boolean
  /** Workspace of the current task, used to filter the native tool list. */
  workspace?: 'server' | 'database'
  awsAccessKey?: string
  awsSecretKey?: string
  awsSessionToken?: string
  awsRegion?: string
  awsUseCrossRegionInference?: boolean
  awsBedrockUsePromptCache?: boolean
  awsUseProfile?: boolean
  awsProfile?: string
  awsBedrockEndpoint?: string
  thinkingBudgetTokens?: number
  reasoningEffort?: string
  /** Reasoning effort picked in the chat model selector; unset keeps the model default. */
  chatReasoningEffort?: string
  /** Fast output mode picked in the chat model selector. */
  chatFastMode?: boolean
  requestTimeoutMs?: number
  onRetryAttempt?: (attempt: number, maxRetries: number, delay: number, error: any) => void
  liteLlmBaseUrl?: string
  liteLlmModelId?: string
  liteLlmApiKey?: string
  // Endpoints bound to individual LiteLLM models, keyed by model name.
  liteLlmModelConfigs?: Record<string, ModelEndpointConfig>
  defaultBaseUrl?: string
  defaultModelId?: string
  defaultApiKey?: string
  defaultModelInfoMap?: Record<string, { contextWindow?: number; maxTokens?: number }>
  openAiHeaders?: Record<string, string> // Custom headers for OpenAI requests
  liteLlmModelInfo?: Partial<LiteLLMModelInfo>
  bedrockModelInfo?: Partial<ModelInfo>
  deepSeekApiKey?: string
  deepSeekModelInfo?: Partial<ModelInfo>
  anthropicApiKey?: string
  anthropicBaseUrl?: string
  anthropicModelId?: string
  anthropicModelInfo?: Partial<ModelInfo>
  // Endpoints bound to individual Anthropic models, keyed by model name.
  anthropicModelConfigs?: Record<string, ModelEndpointConfig>
  needProxy?: boolean
  proxyConfig?: ProxyConfig
  openAiBaseUrl?: string
  openAiApiKey?: string
  openAiModelId?: string
  openAiModelInfo?: Partial<OpenAiCompatibleModelInfo>
  // Endpoints bound to individual OpenAI Compatible models, keyed by model name.
  openAiModelConfigs?: Record<string, OpenAiModelConfig>
  ollamaBaseUrl?: string
  ollamaModelId?: string
  ollamaApiOptionsCtxNum?: string
  ollamaModelInfo?: Partial<OpenAiCompatibleModelInfo>
  azureApiVersion?: string
  o3MiniReasoningEffort?: string
}

export type ApiConfiguration = ApiHandlerOptions & {
  apiProvider?: ApiProvider
  favoritedModelIds?: string[]
}

export const CHAT_REASONING_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type ChatReasoningEffort = (typeof CHAT_REASONING_EFFORTS)[number]

// The value comes from renderer state, so anything outside the known levels is dropped.
export function resolveChatReasoningEffort(value: unknown): ChatReasoningEffort | undefined {
  return CHAT_REASONING_EFFORTS.find((effort) => effort === value)
}

// Fast mode on OpenAI-compatible endpoints: Claude models take Anthropic's
// `speed`, everything else takes OpenAI's priority service tier.
export function openAiCompatibleFastModeParams(modelId: string, fastMode: boolean | undefined): { speed?: 'fast'; service_tier?: 'priority' } {
  if (!fastMode) return {}
  return modelId.toLowerCase().includes('claude') ? { speed: 'fast' } : { service_tier: 'priority' }
}

// Identifies the chat run options a handler was built with, so a running task
// can tell when they changed and rebuild its handler.
export function chatRunOptionsKey(options: ApiHandlerOptions): string {
  return `${resolveChatReasoningEffort(options.chatReasoningEffort) ?? ''}|${options.chatFastMode ? 'fast' : ''}`
}

// Endpoint bound to a single model name. modelId is the ID sent to the API when
// it differs from the name, so one model can be added under several names.
export interface ModelEndpointConfig {
  baseUrl: string
  apiKey: string
  modelId?: string
}

export interface OpenAiModelConfig extends ModelEndpointConfig {
  apiFormat?: OpenAiApiFormat
}

// Use the endpoint bound to the given OpenAI Compatible model, falling back to
// the shared endpoint for models that have none.
export function applyOpenAiModelConfig<T extends ApiHandlerOptions>(options: T, modelId: string | undefined = options.openAiModelId): T {
  const modelConfig = modelId ? options.openAiModelConfigs?.[modelId] : undefined
  if (!modelConfig) return options
  return {
    ...options,
    openAiBaseUrl: modelConfig.baseUrl,
    openAiApiKey: modelConfig.apiKey,
    openAiModelId: modelConfig.modelId || modelId,
    openAiModelInfo: modelConfig.apiFormat ? { ...options.openAiModelInfo, apiFormat: modelConfig.apiFormat } : options.openAiModelInfo
  }
}

// Use the endpoint bound to the given LiteLLM model, falling back to the shared endpoint.
export function applyLiteLlmModelConfig<T extends ApiHandlerOptions>(options: T, modelId: string | undefined = options.liteLlmModelId): T {
  const modelConfig = modelId ? options.liteLlmModelConfigs?.[modelId] : undefined
  if (!modelConfig) return options
  return {
    ...options,
    liteLlmBaseUrl: modelConfig.baseUrl,
    liteLlmApiKey: modelConfig.apiKey,
    liteLlmModelId: modelConfig.modelId || modelId
  }
}

// Use the endpoint bound to the given Anthropic model, falling back to the shared endpoint.
export function applyAnthropicModelConfig<T extends ApiHandlerOptions>(options: T, modelId: string | undefined = options.anthropicModelId): T {
  const modelConfig = modelId ? options.anthropicModelConfigs?.[modelId] : undefined
  if (!modelConfig) return options
  return {
    ...options,
    anthropicBaseUrl: modelConfig.baseUrl,
    anthropicApiKey: modelConfig.apiKey,
    anthropicModelId: modelConfig.modelId || modelId
  }
}

// Map API provider to corresponding model ID configuration key
export const PROVIDER_MODEL_KEY_MAP: Record<string, string> = {
  default: 'defaultModelId',
  anthropic: 'anthropicModelId',
  litellm: 'liteLlmModelId',
  openai: 'openAiModelId',
  deepseek: 'apiModelId',
  bedrock: 'apiModelId',
  ollama: 'ollamaModelId'
}

// Models

interface PriceTier {
  tokenLimit: number // Upper limit (inclusive) of *input* tokens for this price. Use Infinity for the highest tier.
  price: number // Price per million tokens for this tier.
}

// Details of a model installed on a local runtime such as Ollama.
export interface LocalModelDetail {
  name: string
  sizeBytes: number // size on disk
  parameterSize?: string
  quantization?: string
  loadedBytes?: number // memory in use; set only while the model is loaded
}

export interface ModelInfo {
  maxTokens?: number
  contextWindow?: number
  supportsImages?: boolean
  supportsPromptCache: boolean // this value is hardcoded for now
  inputPrice?: number // Keep for non-tiered input models
  outputPrice?: number // Keep for non-tiered output models
  thinkingConfig?: {
    maxBudget?: number // Max allowed thinking budget tokens
    outputPrice?: number // Output price per million tokens when budget > 0
    outputPriceTiers?: PriceTier[] // Optional: Tiered output price when budget > 0
  }
  supportsGlobalEndpoint?: boolean // Whether the model supports a global endpoint with Vertex AI
  cacheWritesPrice?: number
  cacheReadsPrice?: number
  description?: string
  tiers?: {
    contextWindow: number
    inputPrice?: number
    outputPrice?: number
    cacheWritesPrice?: number
    cacheReadsPrice?: number
  }[]
}

// AWS Bedrock
// https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html
export type BedrockModelId = keyof typeof bedrockModels
export const bedrockDefaultModelId: BedrockModelId = 'us.amazon.nova-lite-v1:0'
export const bedrockModels = {
  'us.anthropic.claude-sonnet-4-20250514-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 3.0,
    outputPrice: 15.0,
    cacheWritesPrice: 3.75,
    cacheReadsPrice: 0.3
  },
  'us.anthropic.claude-opus-4-20250514-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 15.0,
    outputPrice: 75.0,
    cacheWritesPrice: 18.75,
    cacheReadsPrice: 1.5
  },
  'us.amazon.nova-premier-v1:0': {
    maxTokens: 10_000,
    contextWindow: 1_000_000,
    supportsImages: true,

    supportsPromptCache: false,
    inputPrice: 2.5,
    outputPrice: 12.5
  },
  'us.amazon.nova-pro-v1:0': {
    maxTokens: 5000,
    contextWindow: 300_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 0.8,
    outputPrice: 3.2,
    // cacheWritesPrice: 3.2, // not written
    cacheReadsPrice: 0.2
  },
  'us.amazon.nova-lite-v1:0': {
    maxTokens: 5000,
    contextWindow: 300_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 0.06,
    outputPrice: 0.24,
    // cacheWritesPrice: 0.24, // not written
    cacheReadsPrice: 0.015
  },
  'us.amazon.nova-micro-v1:0': {
    maxTokens: 5000,
    contextWindow: 128_000,
    supportsImages: false,

    supportsPromptCache: true,
    inputPrice: 0.035,
    outputPrice: 0.14,
    // cacheWritesPrice: 0.14, // not written
    cacheReadsPrice: 0.00875
  },
  'us.anthropic.claude-3-7-sonnet-20250219-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 3.0,
    outputPrice: 15.0,
    cacheWritesPrice: 3.75,
    cacheReadsPrice: 0.3
  },
  'us.anthropic.claude-3-5-sonnet-20241022-v2:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 3.0,
    outputPrice: 15.0,
    cacheWritesPrice: 3.75,
    cacheReadsPrice: 0.3
  },
  'us.anthropic.claude-3-5-haiku-20241022-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 0.8,
    outputPrice: 4.0,
    cacheWritesPrice: 1.0,
    cacheReadsPrice: 0.08
  },
  'us.anthropic.claude-3-5-sonnet-20240620-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 3.0,
    outputPrice: 15.0
  },
  'us.anthropic.claude-3-opus-20240229-v1:0': {
    maxTokens: 4096,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 15.0,
    outputPrice: 75.0
  },
  'us.anthropic.claude-3-sonnet-20240229-v1:0': {
    maxTokens: 4096,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 3.0,
    outputPrice: 15.0
  },
  'us.anthropic.claude-3-haiku-20240307-v1:0': {
    maxTokens: 4096,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 0.25,
    outputPrice: 1.25
  },
  'deepseek.r1-v1:0': {
    maxTokens: 8_000,
    contextWindow: 64_000,
    supportsImages: false,
    supportsPromptCache: false,
    inputPrice: 1.35,
    outputPrice: 5.4
  }
} as const satisfies Record<string, ModelInfo>

// LiteLLM
// https://docs.litellm.ai/docs/
export type LiteLLMModelId = string
export const liteLlmDefaultModelId = 'claude-3-7-sonnet'
export interface LiteLLMModelInfo extends ModelInfo {
  temperature?: number
}

export const liteLlmModelInfoSaneDefaults: LiteLLMModelInfo = {
  maxTokens: -1,
  contextWindow: 128_000,
  supportsImages: true,
  supportsPromptCache: true,
  inputPrice: 0,
  outputPrice: 0,
  cacheWritesPrice: 0,
  cacheReadsPrice: 0,
  temperature: 0
}

// DeepSeek
// https://api-docs.deepseek.com/quick_start/pricing
export type DeepSeekModelId = keyof typeof deepSeekModels
export const deepSeekDefaultModelId: DeepSeekModelId = 'deepseek-flash'
// Model IDs, context windows and prices follow https://api-docs.deepseek.com/zh-cn/quick_start/pricing
// (peak-hour CNY prices converted to USD).
export const deepSeekModels = {
  'deepseek-flash': {
    maxTokens: 393_216,
    contextWindow: 1_000_000,
    supportsImages: true,
    supportsPromptCache: true, // supports context caching, but not in the way anthropic does it (deepseek reports input tokens and reads/writes in the same usage report) FIXME: we need to show users cache stats how deepseek does it
    inputPrice: 0, // technically there is no input price, it's all either a cache hit or miss (ApiOptions will not show this). Input is the sum of cache reads and writes
    outputPrice: 1.11,
    cacheWritesPrice: 0.28,
    cacheReadsPrice: 0.01
  },
  'deepseek-v4-pro': {
    maxTokens: 393_216,
    contextWindow: 1_000_000,
    supportsImages: false,
    supportsPromptCache: true, // supports context caching, but not in the way anthropic does it (deepseek reports input tokens and reads/writes in the same usage report) FIXME: we need to show users cache stats how deepseek does it
    inputPrice: 0, // technically there is no input price, it's all either a cache hit or miss (ApiOptions will not show this). Input is the sum of cache reads and writes
    outputPrice: 3.75,
    cacheWritesPrice: 1.25,
    cacheReadsPrice: 0.04
  },
  // Deprecated alias, documented as still callable; requests are served by
  // DeepSeek-V4.1-Flash-1017 and billed at Flash prices.
  'deepseek-v4-flash': {
    maxTokens: 393_216,
    contextWindow: 1_000_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 0,
    outputPrice: 1.11,
    cacheWritesPrice: 0.28,
    cacheReadsPrice: 0.01
  }
} as const satisfies Record<string, ModelInfo>

export type OpenAiApiFormat = 'chat-completions' | 'responses'

export interface OpenAiCompatibleModelInfo extends ModelInfo {
  temperature?: number
  isR1FormatRequired?: boolean
  apiFormat?: OpenAiApiFormat
}

// Azure OpenAI
// https://learn.microsoft.com/en-us/azure/ai-services/openai/api-version-deprecation
// https://learn.microsoft.com/en-us/azure/ai-services/openai/reference#api-specs
export const azureOpenAiDefaultApiVersion = '2024-08-01-preview'

export const openAiModelInfoSaneDefaults: OpenAiCompatibleModelInfo = {
  maxTokens: -1,
  contextWindow: 128_000,
  supportsImages: true,
  supportsPromptCache: false,
  isR1FormatRequired: false,
  inputPrice: 0,
  outputPrice: 0,
  temperature: 0
}

// Anthropic Direct API
// https://docs.anthropic.com/en/api/messages
export const anthropicDefaultModelId = 'claude-sonnet-4-20250514'
export const anthropicModelInfoSaneDefaults: ModelInfo = {
  maxTokens: 8192,
  contextWindow: 200_000,
  supportsImages: true,
  supportsPromptCache: true,
  inputPrice: 0,
  outputPrice: 0,
  cacheWritesPrice: 0,
  cacheReadsPrice: 0
}
