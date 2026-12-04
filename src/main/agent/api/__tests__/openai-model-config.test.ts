import { beforeEach, describe, expect, it, vi } from 'vitest'

const { OpenAiHandler, LiteLlmHandler, AnthropicHandler } = vi.hoisted(() => ({
  OpenAiHandler: vi.fn(),
  LiteLlmHandler: { createSync: vi.fn() },
  AnthropicHandler: vi.fn()
}))

vi.mock('../providers/openai', () => ({ OpenAiHandler }))
vi.mock('../providers/bedrock', () => ({ AwsBedrockHandler: vi.fn() }))
vi.mock('../providers/litellm', () => ({ LiteLlmHandler }))
vi.mock('../providers/deepseek', () => ({ DeepSeekHandler: vi.fn() }))
vi.mock('../providers/anthropic', () => ({ AnthropicHandler }))
vi.mock('../providers/ollama', () => ({ OllamaHandler: vi.fn() }))

import { buildApiHandler } from '../index'
import { applyAnthropicModelConfig, applyLiteLlmModelConfig, applyOpenAiModelConfig, type ApiConfiguration } from '../../shared/api'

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

  it('sends the bound model ID for a model added under a display name', () => {
    const resolved = applyOpenAiModelConfig({
      ...shared,
      openAiModelId: 'model-a-copy',
      openAiModelConfigs: { 'model-a-copy': { baseUrl: 'https://copy.example.com/v1', apiKey: 'copy-key', modelId: 'model-a' } }
    })

    expect(resolved.openAiModelId).toBe('model-a')
    expect(resolved.openAiBaseUrl).toBe('https://copy.example.com/v1')
  })
})

const liteLlmShared: ApiConfiguration = {
  apiProvider: 'litellm',
  liteLlmBaseUrl: 'http://127.0.0.1:4000',
  liteLlmApiKey: 'shared-key',
  liteLlmModelConfigs: {
    'claude-opus-5-5': { baseUrl: 'http://127.0.0.1:8091/v1', apiKey: 'key-a' },
    'opus-b': { baseUrl: 'http://127.0.0.1:8092/v1', apiKey: 'key-b', modelId: 'claude-opus-5-5' }
  }
}

describe('applyLiteLlmModelConfig', () => {
  it('uses the endpoint and model ID bound to the selected name', () => {
    expect(applyLiteLlmModelConfig({ ...liteLlmShared, liteLlmModelId: 'opus-b' })).toMatchObject({
      liteLlmBaseUrl: 'http://127.0.0.1:8092/v1',
      liteLlmApiKey: 'key-b',
      liteLlmModelId: 'claude-opus-5-5'
    })
    expect(applyLiteLlmModelConfig({ ...liteLlmShared, liteLlmModelId: 'claude-opus-5-5' })).toMatchObject({
      liteLlmBaseUrl: 'http://127.0.0.1:8091/v1',
      liteLlmApiKey: 'key-a',
      liteLlmModelId: 'claude-opus-5-5'
    })
  })

  it('falls back to the shared endpoint for models without a bound endpoint', () => {
    const unbound = { ...liteLlmShared, liteLlmModelId: 'legacy-model' }
    expect(applyLiteLlmModelConfig(unbound)).toBe(unbound)

    const noModel = { ...liteLlmShared, liteLlmModelId: undefined }
    expect(applyLiteLlmModelConfig(noModel)).toBe(noModel)
  })
})

const anthropicShared: ApiConfiguration = {
  apiProvider: 'anthropic',
  anthropicApiKey: 'shared-key',
  anthropicModelConfigs: {
    'claude-opus-5-5': { baseUrl: '', apiKey: 'key-a' },
    'opus-gateway': { baseUrl: 'https://gateway.example.com', apiKey: 'key-b', modelId: 'claude-opus-5-5' }
  }
}

describe('applyAnthropicModelConfig', () => {
  it('uses the endpoint and model ID bound to the selected name', () => {
    expect(applyAnthropicModelConfig({ ...anthropicShared, anthropicModelId: 'opus-gateway' })).toMatchObject({
      anthropicBaseUrl: 'https://gateway.example.com',
      anthropicApiKey: 'key-b',
      anthropicModelId: 'claude-opus-5-5'
    })
    expect(applyAnthropicModelConfig({ ...anthropicShared, anthropicModelId: 'claude-opus-5-5' })).toMatchObject({
      anthropicBaseUrl: '',
      anthropicApiKey: 'key-a',
      anthropicModelId: 'claude-opus-5-5'
    })
  })

  it('falls back to the shared endpoint for models without a bound endpoint', () => {
    const unbound = { ...anthropicShared, anthropicModelId: 'legacy-model' }
    expect(applyAnthropicModelConfig(unbound)).toBe(unbound)

    const noModel = { ...anthropicShared, anthropicModelId: undefined }
    expect(applyAnthropicModelConfig(noModel)).toBe(noModel)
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

describe('buildApiHandler with LiteLLM and Anthropic models', () => {
  beforeEach(() => {
    LiteLlmHandler.createSync.mockClear()
    AnthropicHandler.mockClear()
  })

  it('creates the LiteLLM handler with the endpoint bound to the selected model', () => {
    buildApiHandler({ ...liteLlmShared, liteLlmModelId: 'opus-b' })

    expect(LiteLlmHandler.createSync).toHaveBeenCalledWith(
      expect.objectContaining({ liteLlmModelId: 'claude-opus-5-5', liteLlmBaseUrl: 'http://127.0.0.1:8092/v1', liteLlmApiKey: 'key-b' })
    )
  })

  it('creates the Anthropic handler with the endpoint bound to the selected model', () => {
    buildApiHandler({ ...anthropicShared, anthropicModelId: 'opus-gateway' })

    expect(AnthropicHandler).toHaveBeenCalledWith(
      expect.objectContaining({ anthropicModelId: 'claude-opus-5-5', anthropicBaseUrl: 'https://gateway.example.com', anthropicApiKey: 'key-b' })
    )
  })
})
