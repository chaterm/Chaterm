import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSessionLogController } from '../sessionLogController'

const createApi = () => ({
  startSessionLog: vi.fn().mockResolvedValue({ success: true, filePath: '/logs/host.log' }),
  writeSessionLog: vi.fn(),
  stopSessionLog: vi.fn().mockResolvedValue({ success: true, filePath: '/logs/host.log' })
})

describe('createSessionLogController', () => {
  let api: ReturnType<typeof createApi>

  beforeEach(() => {
    api = createApi()
  })

  it('forwards output only while recording', async () => {
    const controller = createSessionLogController(api, 'tab-1')

    controller.write('before')
    expect(await controller.start('root@host')).toBe(true)
    controller.write('during')
    controller.write('')
    expect(await controller.stop()).toBe('/logs/host.log')
    controller.write('after')

    expect(api.startSessionLog).toHaveBeenCalledWith({ id: 'tab-1', label: 'root@host' })
    expect(api.writeSessionLog.mock.calls).toEqual([[{ id: 'tab-1', data: 'during' }]])
    expect(controller.isRecording.value).toBe(false)
    expect(controller.filePath.value).toBe('/logs/host.log')
  })

  it('does not start a second log while one is recording', async () => {
    const controller = createSessionLogController(api, 'tab-1')

    await controller.start('host')
    expect(await controller.start('host')).toBe(true)

    expect(api.startSessionLog).toHaveBeenCalledTimes(1)
  })

  it('stays idle when the main process cannot open the log', async () => {
    api.startSessionLog.mockResolvedValue({ success: false, error: 'EACCES' })
    const controller = createSessionLogController(api, 'tab-1')

    expect(await controller.start('host')).toBe(false)

    expect(controller.isRecording.value).toBe(false)
    expect(await controller.stop()).toBeNull()
    expect(api.stopSessionLog).not.toHaveBeenCalled()
  })

  it('drops output that arrives while the log is being closed', async () => {
    let finishStop: (value: { success: boolean; filePath: string | null }) => void = () => {}
    api.stopSessionLog.mockReturnValue(new Promise((resolve) => (finishStop = resolve)))
    const controller = createSessionLogController(api, 'tab-1')
    await controller.start('host')

    const stopping = controller.stop()
    controller.write('late output')
    finishStop({ success: true, filePath: '/logs/host.log' })
    await stopping

    expect(api.writeSessionLog).not.toHaveBeenCalled()
  })
})
