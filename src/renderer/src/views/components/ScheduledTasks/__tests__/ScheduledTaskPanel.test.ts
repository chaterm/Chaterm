import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import ScheduledTaskPanel from '../ScheduledTaskPanel.vue'
import { describeSchedule, ipcErrorMessage } from '../scheduleText'
import eventBus from '@/utils/eventBus'

const translate = (key: string) => key
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: translate }) }))

const api = { listScheduledTasks: vi.fn() }

const task = (overrides: Record<string, unknown> = {}) => ({
  id: 'task-1',
  name: 'Disk check',
  schedule: { kind: 'weekly', weekday: 1, time: '08:00' },
  enabled: true,
  allowWrites: false,
  lastRun: null,
  ...overrides
})

// Panels listen on the shared event bus, so each test must unmount what it mounted.
const mounted: Array<{ unmount: () => void }> = []

const mountPanel = async () => {
  const wrapper = mount(ScheduledTaskPanel, {
    global: {
      mocks: { $t: translate },
      stubs: {
        PlusOutlined: true,
        SearchOutlined: true,
        'a-tooltip': { template: '<div><slot /></div>' },
        'a-button': { template: '<button><slot /></button>' },
        'a-input': {
          template: '<input class="search-stub" :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
          props: ['value'],
          emits: ['update:value']
        }
      }
    }
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('ScheduledTaskPanel', () => {
  const opened: unknown[] = []
  const onOpen = (payload: unknown) => opened.push(payload)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    opened.length = 0
    eventBus.on('openUserTab', onOpen)
    ;(window as unknown as { api: typeof api }).api = api
    api.listScheduledTasks.mockResolvedValue([
      task({ lastRun: { status: 'failed' } }),
      task({ id: 'task-2', name: 'Backup check', enabled: false, allowWrites: true, schedule: { kind: 'cron', expression: '*/5 * * * *' } })
    ])
  })

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    eventBus.off('openUserTab', onOpen)
    vi.useRealTimers()
  })

  it('lists tasks with schedule, last status, disabled state and the write tag', async () => {
    const wrapper = await mountPanel()
    const rows = wrapper.findAll('.item-row')

    expect(rows).toHaveLength(2)
    expect(rows[0].find('.item-row-sub').text()).toBe('scheduledTask.kind.weekly scheduledTask.weekday.1 08:00')
    expect(rows[0].find('.task-status-dot').classes()).toContain('is-failed')
    expect(rows[0].find('.task-write-tag').exists()).toBe(false)
    expect(rows[1].classes()).toContain('disabled')
    expect(rows[1].find('.task-status-dot').classes()).toContain('is-none')
    expect(rows[1].find('.task-write-tag').exists()).toBe(true)
  })

  it('filters by name and shows the empty state when nothing matches', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('.search-stub').setValue('backup')
    expect(wrapper.findAll('.item-row').map((row) => row.find('.item-row-title').text())).toEqual(['Backup check'])

    await wrapper.find('.search-stub').setValue('nothing')
    expect(wrapper.find('.empty-state').exists()).toBe(true)
  })

  it('opens a task, or the new-task form, in a detail tab and highlights the selection', async () => {
    const wrapper = await mountPanel()

    await wrapper.findAll('.item-row')[1].trigger('click')
    await wrapper.find('.item-add-button').trigger('click')

    expect(opened).toEqual([
      { key: 'scheduledTaskDetail', title: 'Backup check', props: { itemId: 'task-2' } },
      { key: 'scheduledTaskDetail', title: 'scheduledTask.add', props: { itemId: '' } }
    ])
    expect(wrapper.find('.item-row.active').exists()).toBe(false)
  })

  it('reloads on a timer and when a detail tab reports a change, until unmounted', async () => {
    const wrapper = await mountPanel()
    expect(api.listScheduledTasks).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(30_000)
    eventBus.emit('scheduledTasksChanged')
    await flushPromises()
    expect(api.listScheduledTasks).toHaveBeenCalledTimes(3)

    wrapper.unmount()
    eventBus.emit('scheduledTasksChanged')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api.listScheduledTasks).toHaveBeenCalledTimes(3)
  })

  it('shows the empty state when the list cannot be loaded', async () => {
    api.listScheduledTasks.mockRejectedValue(new Error('db closed'))
    const wrapper = await mountPanel()
    expect(wrapper.find('.empty-state').exists()).toBe(true)
  })
})

describe('scheduleText', () => {
  it('describes every schedule kind', () => {
    expect(describeSchedule({ kind: 'hourly', minute: 5 }, translate)).toBe('scheduledTask.kind.hourly :05')
    expect(describeSchedule({ kind: 'daily', time: '09:30' }, translate)).toBe('scheduledTask.kind.daily 09:30')
    expect(describeSchedule({ kind: 'cron', expression: '0 8 * * *' }, translate)).toBe('0 8 * * *')
    expect(describeSchedule({ kind: 'once', at: '2026-12-07 02:00' }, translate)).toBe('scheduledTask.kind.once 2026-12-07 02:00')
  })

  it('strips the Electron IPC prefix from error messages', () => {
    expect(ipcErrorMessage(new Error("Error invoking remote method 'x': Error: Name is required"))).toBe('Name is required')
    expect(ipcErrorMessage('plain')).toBe('plain')
  })
})
