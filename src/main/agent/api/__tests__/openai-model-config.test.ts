import { beforeEach, describe, expect, it, vi } from 'vitest'

const { OpenAiHandler } = vi.hoisted(() => ({ OpenAiHandler: vi.fn() }))

vi.mock('../providers/openai', () => ({ OpenAiHandler }))
vi.mock('../providers/bedrock', () => ({ AwsBedrockHandler: vi.fn() }))
vi.mock('../providers/litellm', () => ({ LiteLlmHandler: { createSync: vi.fn() } }))
vi.mock('../providers/deepseek', () => ({ DeepSeekHandler: vi.fn() }))
vi.mock('../providers/anthropic', () => ({ AnthropicHandler: vi.fn() }))
vi.mock('../providers/ollama', () => ({ OllamaHandler: vi.fn() }))

import { buildApiHandler } from '../index'
import { applyOpenAiModelConfig, type ApiConfiguration } from '../../shared/api'

const shared: ApiConfiguration = {
  apiProvider: 'openai',
  openAiBaseUrl: 'https://shared.example.com/v1',
  openAiApiKey: 'shared-key',
  openAiModelInfo: { apiFormat: 'chat-completions', contextWindow: 64000 },
  openAiModelConfigs: {
    'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a', apiFormat: 'responses' },
    'model-b': { baseUrl: 'https://provider-b.example.com/v1', apiKey: 'key-b' }
  }
}

describe('applyOpenAiModelConfig', () => {
  it('uses the endpoint and API format bound to the selected model', () => {
    const resolved = applyOpenAiModelConfig({ ...shared, openAiModelId: 'model-a' })

    expect(resolved.openAiBaseUrl).toBe('https://provider-a.example.com/v1')
    expect(resolved.openAiApiKey).toBe('key-a')
    expect(resolved.openAiModelInfo).toEqual({ apiFormat: 'responses', contextWindow: 64000 })
  })

  it('keeps the shared API format when the bound endpoint does not specify one', () => {
    const resolved = applyOpenAiModelConfig({ ...shared, openAiModelId: 'model-b' })

    expect(resolved.openAiBaseUrl).toBe('https://provider-b.example.com/v1')
    expect(resolved.openAiModelInfo).toEqual(shared.openAiModelInfo)
  })

  it('falls back to the shared endpoint for models without a bound endpoint', () => {
    const unbound = { ...shared, openAiModelId: 'legacy-model' }
    expect(applyOpenAiModelConfig(unbound)).toBe(unbound)

    const noModel = { ...shared, openAiModelId: undefined }
    expect(applyOpenAiModelConfig(noModel)).toBe(noModel)

    const noConfigs = { ...shared, openAiModelConfigs: undefined, openAiModelId: 'model-a' }
    expect(applyOpenAiModelConfig(noConfigs)).toBe(noConfigs)
  })

  it('resolves an explicitly named model instead of the selected one', () => {
    const resolved = applyOpenAiModelConfig({ ...shared, openAiModelId: 'model-a' }, 'model-b')

    expect(resolved.openAiApiKey).toBe('key-b')
  })
})

describe('buildApiHandler with OpenAI Compatible models', () => {
  beforeEach(() => {
    OpenAiHandler.mockClear()
  })

  it('creates the handler with the endpoint bound to the selected model', () => {
    buildApiHandler({ ...shared, openAiModelId: 'model-b' })

    expect(OpenAiHandler).toHaveBeenCalledWith(
      expect.objectContaining({ openAiModelId: 'model-b', openAiBaseUrl: 'https://provider-b.example.com/v1', openAiApiKey: 'key-b' })
    )
  })
})
