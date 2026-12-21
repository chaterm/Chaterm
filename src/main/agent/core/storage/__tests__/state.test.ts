import type { BrowserWindow } from 'electron'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildApiConfigurationForModel, buildApiConfigurationForProviderModel, initializeStorageMain } from '../state'

describe('enterprise model limits', () => {
  const model = { id: 'enterprise:openai:managed-model', name: 'managed-model', apiProvider: 'openai', type: 'standard', checked: true }

  const mockRendererState = () => {
    const executeJavaScript = vi.fn()
    initializeStorageMain({ webContents: { executeJavaScript } } as unknown as BrowserWindow)
    return executeJavaScript
  }

  afterEach(() => vi.unstubAllEnvs())

  it('uses local limits after the plugin replaces model options and restores defaults after clearing', async () => {
    vi.stubEnv('CHATERM_DEPLOY_STATUS', '1')
    const executeJavaScript = mockRendererState()
    executeJavaScript
      .mockResolvedValueOnce({ modelOptions: [model], modelLimits: { [model.name]: { contextWindow: 64_000, maxTokens: 2_048 } } })
      .mockResolvedValueOnce({ modelOptions: [{ ...model, contextWindow: 64_000, maxTokens: 2_048 }], modelLimits: {} })

    const base = { openAiModelInfo: { apiFormat: 'responses' as const } }
    const configured = await buildApiConfigurationForModel(base, model.name)
    const cleared = await buildApiConfigurationForModel(base, model.name)

    expect(configured.openAiModelInfo).toEqual({ apiFormat: 'responses', contextWindow: 64_000, maxTokens: 2_048 })
    expect(cleared.openAiModelInfo).toEqual({ apiFormat: 'responses' })
  })

  it('preserves public model configuration when cached enterprise limits are present', async () => {
    vi.stubEnv('CHATERM_DEPLOY_STATUS', '0')
    const executeJavaScript = mockRendererState()
    executeJavaScript.mockResolvedValue({
      modelOptions: [{ ...model, id: 'local-model', maxTokens: 512 }],
      modelLimits: { [model.name]: { maxTokens: 2_048 } }
    })

    const configuration = await buildApiConfigurationForModel({}, model.name)

    expect(configuration.openAiModelInfo).toEqual({ maxTokens: 512 })
  })
})

describe('buildApiConfigurationForProviderModel', () => {
  it('preserves the selected provider and model without custom limits', () => {
    expect(buildApiConfigurationForProviderModel({ apiProvider: 'openai' }, 'openai', 'gpt-5')).toMatchObject({
      apiProvider: 'openai',
      openAiModelId: 'gpt-5'
    })
  })

  it('injects per-model limits into OpenAI-compatible configuration', () => {
    const configuration = buildApiConfigurationForProviderModel({ apiProvider: 'openai', openAiModelId: 'old-model' }, 'openai', 'claude-opus-5', {
      contextWindow: 1_000_000,
      maxTokens: 32_768
    })

    expect(configuration).toMatchObject({
      apiProvider: 'openai',
      openAiModelId: 'claude-opus-5',
      openAiModelInfo: expect.objectContaining({
        contextWindow: 1_000_000,
        maxTokens: 32_768
      })
    })
  })

  it('keeps default gateway model metadata while applying per-model overrides', () => {
    const configuration = buildApiConfigurationForProviderModel(
      {
        apiProvider: 'default',
        defaultModelInfoMap: {
          'claude-opus-5': { contextWindow: 200_000, maxTokens: 8_192 }
        }
      },
      'default',
      'claude-opus-5',
      { contextWindow: 1_000_000 }
    )

    expect(configuration.defaultModelInfoMap?.['claude-opus-5']).toEqual({
      contextWindow: 1_000_000,
      maxTokens: 8_192
    })
  })
})
