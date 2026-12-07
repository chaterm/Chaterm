import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

const store = vi.hoisted(() => ({ state: {} as Record<string, unknown> }))

vi.mock('@renderer/agent/storage/state', () => ({
  getGlobalState: vi.fn(async (key: string) => store.state[key]),
  updateGlobalState: vi.fn(async (key: string, value: unknown) => {
    store.state[key] = value
  })
}))

// The composable is global state that loads once, so each test imports a fresh copy.
const loadComposable = async () => {
  vi.resetModules()
  const module = await import('../useModelRunOptions')
  const options = module.useModelRunOptions()
  await flushPromises()
  return { ...module, options }
}

describe('useModelRunOptions', () => {
  beforeEach(() => {
    store.state = {}
  })

  it('starts unset when nothing was saved', async () => {
    const { options } = await loadComposable()

    expect(options.effort.value).toBeUndefined()
    expect(options.fastMode.value).toBe(false)
  })

  it('restores the saved effort and fast mode', async () => {
    store.state = { chatReasoningEffort: 'xhigh', chatFastMode: true }

    const { options } = await loadComposable()

    expect(options.effort.value).toBe('xhigh')
    expect(options.fastMode.value).toBe(true)
  })

  it('applies the options only for providers whose handlers send them', async () => {
    const { supportsRunOptions } = await loadComposable()

    expect(['anthropic', 'openai', 'litellm', 'default', undefined].map(supportsRunOptions)).toEqual([true, true, true, true, true])
    expect(['bedrock', 'deepseek', 'ollama'].map(supportsRunOptions)).toEqual([false, false, false])
  })
})
