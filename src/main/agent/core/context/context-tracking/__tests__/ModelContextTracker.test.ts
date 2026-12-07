import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getTaskMetadata } = vi.hoisted(() => ({ getTaskMetadata: vi.fn() }))

vi.mock('@core/storage/disk', () => ({ getTaskMetadata, saveTaskMetadata: vi.fn() }))

import { ModelContextTracker } from '../ModelContextTracker'

describe('ModelContextTracker.getLastRecordedMode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns the mode of the most recent recorded request', async () => {
    getTaskMetadata.mockResolvedValue({
      model_usage: [
        { ts: 1, model_id: 'm', model_provider_id: 'p', mode: 'agent' },
        { ts: 2, model_id: 'm', model_provider_id: 'p', mode: 'cmd' }
      ]
    })

    await expect(new ModelContextTracker('task-1').getLastRecordedMode()).resolves.toBe('cmd')
    expect(getTaskMetadata).toHaveBeenCalledWith('task-1')
  })

  it('returns undefined for a task that has not sent a request yet', async () => {
    getTaskMetadata.mockResolvedValue({ model_usage: [] })
    await expect(new ModelContextTracker('task-1').getLastRecordedMode()).resolves.toBeUndefined()

    getTaskMetadata.mockResolvedValue({})
    await expect(new ModelContextTracker('task-1').getLastRecordedMode()).resolves.toBeUndefined()
  })
})
