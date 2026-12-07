import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getAllExtensionStateMock, forModelMock, buildApiHandlerMock, createMessageMock } = vi.hoisted(() => {
  const createMessageMock = vi.fn()
  return {
    getAllExtensionStateMock: vi.fn(),
    forModelMock: vi.fn(),
    buildApiHandlerMock: vi.fn(() => ({ createMessage: createMessageMock })),
    createMessageMock
  }
})

vi.mock('@core/storage/state', () => ({ getAllExtensionState: getAllExtensionStateMock, buildApiConfigurationForModel: forModelMock }))
vi.mock('@api/index', () => ({ buildApiHandler: buildApiHandlerMock }))

import { condenseReport } from '../condense'

const answer = (...chunks: Array<{ type: string; text?: string }>) =>
  createMessageMock.mockImplementation(async function* () {
    yield* chunks
  })

describe('condenseReport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getAllExtensionStateMock.mockResolvedValue({ apiConfiguration: { apiProvider: 'anthropic' } })
    forModelMock.mockImplementation(async (base: object, modelName: string) => (modelName ? { ...base, model: modelName } : base))
  })

  it('uses the named model, and the default model without a name', async () => {
    answer({ type: 'text', text: 'Short' })

    await condenseReport('A long report', 1200, 'opus-5-5')
    expect(buildApiHandlerMock).toHaveBeenLastCalledWith({ apiProvider: 'anthropic', model: 'opus-5-5' })

    await condenseReport('A long report', 1200)
    expect(buildApiHandlerMock).toHaveBeenLastCalledWith({ apiProvider: 'anthropic' })
  })

  it('asks the model for a shorter report within the character limit and returns its text', async () => {
    answer({ type: 'reasoning', text: 'thinking' }, { type: 'text', text: '<think>plan</think>Disk / is ' }, { type: 'text', text: '81% full\n' })

    await expect(condenseReport('A long report', 1200)).resolves.toBe('Disk / is 81% full')
    expect(createMessageMock).toHaveBeenCalledWith(expect.stringContaining('at most 1200 characters'), [{ role: 'user', content: 'A long report' }])
  })

  it('fails when no model is configured or the model answers nothing', async () => {
    answer({ type: 'text', text: ' ' })
    await expect(condenseReport('A long report', 1200)).rejects.toThrow('no text')

    getAllExtensionStateMock.mockResolvedValue({})
    await expect(condenseReport('A long report', 1200)).rejects.toThrow('API configuration not found')
  })
})
