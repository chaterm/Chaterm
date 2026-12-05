import { describe, expect, it } from 'vitest'
import { getModelLogo } from '../modelLogo'

describe('getModelLogo', () => {
  it('picks the logo from the model name', () => {
    const logos = [
      'claude-opus-5-5',
      'gpt-5.6',
      'gemini-3-pro',
      'deepseek-chat',
      'qwen-max',
      'glm-5-Thinking',
      'kimi-k2',
      'doubao-pro',
      'grok-4',
      'MiniMax-M2',
      'hunyuan-turbos',
      'step-3',
      'ernie-5.0'
    ].map((name) => getModelLogo(name, 'litellm')?.src)

    expect(logos.every(Boolean)).toBe(true)
    expect(new Set(logos).size).toBe(logos.length)
  })

  it('marks only the single-colour logos as following the theme colour', () => {
    expect(['gpt-5.6', 'grok-4', 'kimi-k2'].map((name) => getModelLogo(name)?.mono)).toEqual([true, true, true])
    expect(['claude-opus-5-5', 'MiniMax-M2', 'gemini-3-pro'].map((name) => getModelLogo(name)?.mono)).toEqual([false, false, false])
    expect(getModelLogo('llama3', 'ollama')?.mono).toBe(true)
  })

  it('treats o-series names as OpenAI models', () => {
    const openai = getModelLogo('gpt-5.6')

    expect(getModelLogo('o3-mini')).toEqual(openai)
    expect(getModelLogo('openrouter/o4')).toEqual(openai)
    expect(getModelLogo('solo3-model')).toBeUndefined()
  })

  it('matches the short hy and step names only as a leading segment', () => {
    expect(getModelLogo('hy-turbo')).toEqual(getModelLogo('hunyuan-turbos'))
    expect(getModelLogo('tencent/hy3-preview')).toEqual(getModelLogo('hunyuan-turbos'))
    expect(getModelLogo('stepfun/step-2-16k')).toEqual(getModelLogo('step-3'))
    expect(getModelLogo('shy-model')).toBeUndefined()
    expect(getModelLogo('multistep-1')).toBeUndefined()
  })

  it('treats bare Claude family names as Claude models', () => {
    const claude = getModelLogo('claude-opus-5-5')

    expect(['opus-5-5', 'sonnet-5-5', 'haiku-5-5', 'fable-5-2', 'openrouter/Sonnet-4.6'].map((name) => getModelLogo(name, 'litellm'))).toEqual(
      Array(5).fill(claude)
    )
  })

  it('resolves a gateway alias to the model family it serves', () => {
    expect(getModelLogo('claude-gpt-5.6-sol')).toEqual(getModelLogo('gpt-5.6'))
  })

  it('falls back to the configured provider, then to no logo', () => {
    expect(getModelLogo('my-custom-model', 'anthropic')).toEqual(getModelLogo('claude-opus-5-5'))
    expect(getModelLogo('nova-pro', 'bedrock')).toBeTruthy()
    expect(getModelLogo('my-custom-model', 'litellm')).toBeUndefined()
    expect(getModelLogo('xiaomi-mimo-v2', 'litellm')).toBeUndefined()
    expect(getModelLogo('my-custom-model')).toBeUndefined()
  })
})
