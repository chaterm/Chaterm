export type ApiStream = AsyncGenerator<ApiStreamChunk>
export type ApiStreamChunk = ApiStreamTextChunk | ApiStreamReasoningChunk | ApiStreamUsageChunk | ApiStreamFinishChunk

export interface ApiStreamTextChunk {
  type: 'text'
  text: string
  /** Set when the text is XML bridged from a provider-native tool call. */
  nativeToolCall?: boolean
}

export interface ApiStreamReasoningChunk {
  type: 'reasoning'
  reasoning: string
}

export interface ApiStreamUsageChunk {
  type: 'usage'
  inputTokens: number
  outputTokens: number
  cacheWriteTokens?: number
  cacheReadTokens?: number
  reasoningTokens?: number // for reasoning models like o1, o3, etc.
  totalCost?: number // openrouter
}

/** Why the model stopped early: `length` for the output token limit, `content_filter` for a provider safety filter. */
export type ApiStreamFinishReason = 'length' | 'content_filter'

/** Emitted only when a response ended for a reason other than a normal stop. */
export interface ApiStreamFinishChunk {
  type: 'finish'
  reason: ApiStreamFinishReason
}

const FINISH_REASONS: Record<string, ApiStreamFinishReason> = {
  // OpenAI compatible
  length: 'length',
  content_filter: 'content_filter',
  // OpenAI Responses API
  max_output_tokens: 'length',
  // Anthropic
  max_tokens: 'length',
  refusal: 'content_filter',
  // Bedrock Converse
  content_filtered: 'content_filter',
  guardrail_intervened: 'content_filter'
}

/** Map a provider stop reason to a finish chunk, or nothing for a normal stop. */
export function* yieldFinishReason(reason: string | null | undefined): Generator<ApiStreamFinishChunk> {
  const mapped = reason ? FINISH_REASONS[reason] : undefined
  if (mapped) {
    yield { type: 'finish', reason: mapped }
  }
}
