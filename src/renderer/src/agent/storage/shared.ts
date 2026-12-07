export interface ChatSettings {
  mode: 'chat' | 'cmd' | 'agent'
}

export interface ProxyConfig {
  type?: string // 'HTTP' | 'HTTPS' | 'SOCKS4' | 'SOCKS5'
  host?: string
  port?: number
  enableProxyIdentity?: boolean
  username?: string
  password?: string
}

export const DEFAULT_CHAT_SETTINGS: ChatSettings = {
  mode: 'agent'
}

export interface AutoApprovalSettings {
  // Version for race condition prevention (incremented on every change)
  version: number
  // Whether auto-approval is enabled
  enabled: boolean
  // Individual action permissions
  actions: {
    readFiles: boolean // Read files and directories in the working directory
    readFilesExternally?: boolean // Read files and directories outside of the working directory
    editFiles: boolean // Edit files in the working directory
    editFilesExternally?: boolean // Edit files outside of the working directory
    executeSafeCommands?: boolean // Execute safe commands
    executeAllCommands?: boolean // Execute all commands
    useBrowser: boolean // Use browser
    useMcp: boolean // Use MCP servers
    autoExecuteReadOnlyCommands?: boolean // Auto-execute read-only commands (requires_approval=false) without user confirmation
  }
  // Global settings
  enableNotifications: boolean // Show notifications for approval and task completion
  favorites: string[] // IDs of actions favorited by the user for quick access
}

export const DEFAULT_AUTO_APPROVAL_SETTINGS: AutoApprovalSettings = {
  version: 3,
  enabled: false,
  actions: {
    readFiles: true,
    readFilesExternally: false,
    editFiles: false,
    editFilesExternally: false,
    executeSafeCommands: true,
    executeAllCommands: false,
    useBrowser: false,
    useMcp: false,
    autoExecuteReadOnlyCommands: true
  },
  enableNotifications: true,
  favorites: ['enableAutoApprove', 'readFiles']
}

export type ApiProvider = 'anthropic' | 'bedrock' | 'litellm' | 'deepseek' | 'openai' | 'ollama' | 'default'

export type OpenAiApiFormat = 'chat-completions' | 'responses'

export interface OpenAiCompatibleModelInfo {
  maxTokens?: number
  contextWindow?: number
  supportsImages?: boolean
  supportsPromptCache?: boolean
  inputPrice?: number
  outputPrice?: number
  temperature?: number
  isR1FormatRequired?: boolean
  apiFormat?: OpenAiApiFormat
}

// Endpoint bound to a single model, so models from different endpoints can
// coexist. Stored per provider as one JSON secret keyed by model name. modelId is
// the ID sent to the API when it differs from the name, so one model can be added
// under several names.
export interface ModelEndpointConfig {
  baseUrl: string
  apiKey: string
  modelId?: string
}

export interface OpenAiModelConfig extends ModelEndpointConfig {
  apiFormat?: OpenAiApiFormat
}

export function parseModelEndpointConfigs<T extends ModelEndpointConfig = OpenAiModelConfig>(raw?: string): Record<string, T> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, T>) : {}
  } catch {
    return {}
  }
}

export interface ApiHandlerOptions {
  apiModelId?: string
  taskId?: string // Used to identify the task in API requests
  awsAccessKey?: string
  awsSecretKey?: string
  awsSessionToken?: string
  awsRegion?: string
  awsUseCrossRegionInference?: boolean
  awsBedrockUsePromptCache?: boolean
  awsUseProfile?: boolean
  awsProfile?: string
  awsBedrockEndpoint?: string
  liteLlmBaseUrl?: string
  liteLlmModelId?: string
  liteLlmApiKey?: string
  liteLlmModelConfigs?: Record<string, ModelEndpointConfig>
  liteLlmModelInfo?: Partial<OpenAiCompatibleModelInfo>
  bedrockModelInfo?: Partial<ModelInfo>
  thinkingBudgetTokens?: number
  reasoningEffort?: string
  chatReasoningEffort?: string
  chatFastMode?: boolean
  requestTimeoutMs?: number
  onRetryAttempt?: (attempt: number, maxRetries: number, delay: number, error: any) => void
  deepSeekApiKey?: string
  deepSeekModelInfo?: Partial<ModelInfo>
  anthropicApiKey?: string
  anthropicBaseUrl?: string
  anthropicModelId?: string
  anthropicModelInfo?: Partial<ModelInfo>
  anthropicModelConfigs?: Record<string, ModelEndpointConfig>
  openAiBaseUrl?: string
  openAiApiKey?: string
  openAiModelId?: string
  openAiModelInfo?: Partial<OpenAiCompatibleModelInfo>
  openAiModelConfigs?: Record<string, OpenAiModelConfig>
  ollamaModelId?: string
  ollamaBaseUrl?: string
  ollamaApiOptionsCtxNum?: string
  ollamaModelInfo?: Partial<OpenAiCompatibleModelInfo>
  defaultModelInfoMap?: Record<string, { contextWindow?: number; maxTokens?: number }>
  needProxy?: boolean
  proxyConfig?: ProxyConfig
  defaultBaseUrl?: string
  defaultModelId?: string
  defaultApiKey?: string
}

export type ApiConfiguration = ApiHandlerOptions & {
  apiProvider?: ApiProvider
  favoritedModelIds?: string[]
}

export type Host = { host: string; uuid: string; connection: string; organizationId: string }

// Models

interface PriceTier {
  tokenLimit: number // Upper limit (inclusive) of *input* tokens for this price. Use Infinity for the highest tier.
  price: number // Price per million tokens for this tier.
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
export const bedrockDefaultModelId: BedrockModelId = 'anthropic.claude-sonnet-4-20250514-v1:0'
export const bedrockModels = {
  'anthropic.claude-sonnet-4-20250514-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 3.0,
    outputPrice: 15.0,
    cacheWritesPrice: 3.75,
    cacheReadsPrice: 0.3
  },
  'anthropic.claude-opus-4-20250514-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 15.0,
    outputPrice: 75.0,
    cacheWritesPrice: 18.75,
    cacheReadsPrice: 1.5
  },
  'amazon.nova-premier-v1:0': {
    maxTokens: 10_000,
    contextWindow: 1_000_000,
    supportsImages: true,

    supportsPromptCache: false,
    inputPrice: 2.5,
    outputPrice: 12.5
  },
  'amazon.nova-pro-v1:0': {
    maxTokens: 5000,
    contextWindow: 300_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 0.8,
    outputPrice: 3.2,
    // cacheWritesPrice: 3.2, // not written
    cacheReadsPrice: 0.2
  },
  'amazon.nova-lite-v1:0': {
    maxTokens: 5000,
    contextWindow: 300_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 0.06,
    outputPrice: 0.24,
    // cacheWritesPrice: 0.24, // not written
    cacheReadsPrice: 0.015
  },
  'amazon.nova-micro-v1:0': {
    maxTokens: 5000,
    contextWindow: 128_000,
    supportsImages: false,

    supportsPromptCache: true,
    inputPrice: 0.035,
    outputPrice: 0.14,
    // cacheWritesPrice: 0.14, // not written
    cacheReadsPrice: 0.00875
  },
  'anthropic.claude-3-7-sonnet-20250219-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 3.0,
    outputPrice: 15.0,
    cacheWritesPrice: 3.75,
    cacheReadsPrice: 0.3
  },
  'anthropic.claude-3-5-sonnet-20241022-v2:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,

    supportsPromptCache: true,
    inputPrice: 3.0,
    outputPrice: 15.0,
    cacheWritesPrice: 3.75,
    cacheReadsPrice: 0.3
  },
  'anthropic.claude-3-5-haiku-20241022-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: true,
    inputPrice: 0.8,
    outputPrice: 4.0,
    cacheWritesPrice: 1.0,
    cacheReadsPrice: 0.08
  },
  'anthropic.claude-3-5-sonnet-20240620-v1:0': {
    maxTokens: 8192,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 3.0,
    outputPrice: 15.0
  },
  'anthropic.claude-3-opus-20240229-v1:0': {
    maxTokens: 4096,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 15.0,
    outputPrice: 75.0
  },
  'anthropic.claude-3-sonnet-20240229-v1:0': {
    maxTokens: 4096,
    contextWindow: 200_000,
    supportsImages: true,
    supportsPromptCache: false,
    inputPrice: 3.0,
    outputPrice: 15.0
  },
  'anthropic.claude-3-haiku-20240307-v1:0': {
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

export type TelemetrySetting = 'unset' | 'enabled' | 'disabled'

export interface UserInfo {
  displayName: string | null
  email: string | null
  photoURL: string | null
}

export interface Rule {
  id: string
  content: string
  enabled?: boolean
}
