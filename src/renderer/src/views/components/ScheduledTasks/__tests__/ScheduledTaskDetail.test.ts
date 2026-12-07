import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Modal, message, notification } from 'ant-design-vue'

import ScheduledTaskDetail from '../ScheduledTaskDetail.vue'
import eventBus from '@/utils/eventBus'

vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn() },
  notification: { success: vi.fn(), error: vi.fn() }
}))

const translate = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: translate }) }))

const getGlobalStateMock = vi.hoisted(() => vi.fn())
vi.mock('@renderer/agent/storage/state', () => ({ getGlobalState: getGlobalStateMock }))

const api = {
  listScheduledTasks: vi.fn(),
  listScheduledTaskRuns: vi.fn(),
  saveScheduledTask: vi.fn(),
  deleteScheduledTask: vi.fn(),
  runScheduledTaskNow: vi.fn(),
  getUserHosts: vi.fn()
}

const host = { host: 'web-01', uuid: 'asset-1', connection: 'personal', assetType: 'person' }

const task = (overrides: Record<string, unknown> = {}) => ({
  id: 'task-1',
  name: 'Disk check',
  prompt: 'Check disk usage',
  hosts: [host],
  schedule: { kind: 'weekly', weekday: 1, time: '08:00' },
  enabled: true,
  allowWrites: false,
  modelName: undefined,
  timeoutMinutes: 15,
  createdAt: 1,
  updatedAt: 1,
  nextRunAt: 1_800_000_000_000,
  lastRun: null,
  ...overrides
})

const run = (overrides: Record<string, unknown> = {}) => ({
  id: 'run-1',
  scheduledTaskId: 'task-1',
  chatTaskId: 'chat-1',
  status: 'success',
  startedAt: 1_700_000_000_000,
  finishedAt: 1_700_000_042_000,
  error: null,
  blockedCommands: [],
  ...overrides
})

const mountDetail = async (taskId = 'task-1') => {
  const wrapper = mount(ScheduledTaskDetail, {
    props: { taskId },
    global: {
      mocks: { $t: translate },
      stubs: {
        // The click listener falls through to the native button, so the stub must not emit it again.
        'a-button': { template: '<button :disabled="disabled"><slot /></button>', props: ['disabled'] },
        'a-form': { template: '<div><slot /></div>' },
        'a-form-item': { template: '<div><slot /></div>' },
        'a-input': { name: 'InputStub', template: '<div />' },
        'a-textarea': { template: '<div />' },
        'a-select': { name: 'SelectStub', template: '<div />', props: ['options'] },
        'a-input-number': { template: '<div />' },
        'a-switch': {
          template: '<input type="checkbox" :checked="checked" @change="$emit(\'change\', $event.target.checked)" />',
          props: ['checked'],
          emits: ['change', 'update:checked']
        }
      }
    }
  })
  await flushPromises()
  return wrapper
}

describe('ScheduledTaskDetail', () => {
  const emitted: Array<[string, unknown]> = []
  const record = (type: string) => (payload: unknown) => emitted.push([type, payload])
  const handlers = {
    openUserTab: record('openUserTab'),
    itemTabClosed: record('itemTabClosed'),
    scheduledTasksChanged: record('scheduledTasksChanged')
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    emitted.length = 0
    for (const [type, handler] of Object.entries(handlers)) eventBus.on(type, handler)
    ;(window as unknown as { api: typeof api }).api = api
    api.listScheduledTasks.mockResolvedValue([task()])
    api.listScheduledTaskRuns.mockResolvedValue([])
    api.getUserHosts.mockResolvedValue({
      data: {
        personal: [{ label: 'web-01', uuid: 'asset-1', connection: 'personal', assetType: 'person' }],
        jumpservers: [
          {
            label: 'bastion-a',
            uuid: 'bastion-1',
            connection: 'jumpserver',
            children: [
              { label: '10.0.0.5', title: 'db-primary', uuid: 'child-1', connection: 'jumpserver', organizationUuid: 'bastion-1' },
              { label: '10.0.0.5', title: '10.0.0.5', uuid: 'child-2', connection: 'jumpserver', organizationUuid: 'bastion-1' },
              { label: '10.0.0.9', uuid: 'child-3', connection: 'jumpserver', selectable: false }
            ]
          },
          { uuid: 'bastion-2', connection: 'jumpserver' }
        ]
      }
    })
    getGlobalStateMock.mockResolvedValue([
      { name: 'model-a', checked: true },
      { name: 'model-b', checked: false }
    ])
    api.saveScheduledTask.mockResolvedValue('task-1')
    api.deleteScheduledTask.mockResolvedValue(undefined)
    api.runScheduledTaskNow.mockResolvedValue(undefined)
  })

  afterEach(() => {
    for (const [type, handler] of Object.entries(handlers)) eventBus.off(type, handler)
    vi.useRealTimers()
  })

  it('shows the run history with status, duration, error and refused commands, and keeps it fresh', async () => {
    api.listScheduledTaskRuns.mockResolvedValue([
      run({ id: 'run-2', status: 'failed', finishedAt: null, error: 'ssh_con_failed: refused', blockedCommands: ['rm -rf /tmp/x'] }),
      run()
    ])
    const wrapper = await mountDetail()
    const rows = wrapper.findAll('.run-row')

    expect(wrapper.find('h3').text()).toBe('Disk check')
    expect(wrapper.find('.task-mode-tag').classes()).not.toContain('is-write')
    expect(rows).toHaveLength(2)
    expect(rows[0].find('.run-status').classes()).toContain('is-failed')
    expect(rows[0].find('.run-duration').exists()).toBe(false)
    expect(rows[0].find('.run-error').text()).toBe('ssh_con_failed: refused')
    expect(rows[0].find('.run-blocked').text()).toContain('rm -rf /tmp/x')
    expect(rows[1].find('.run-duration').text()).toBe('42s')
    expect(rows[1].find('.run-error').exists()).toBe(false)
    expect(wrapper.find('.no-runs').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(15_000)
    expect(api.listScheduledTaskRuns).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api.listScheduledTaskRuns).toHaveBeenCalledTimes(2)
  })

  it('says so when a task has not run, has no next run, or is running', async () => {
    api.listScheduledTasks.mockResolvedValue([task({ nextRunAt: null, allowWrites: true })])
    const wrapper = await mountDetail()

    expect(wrapper.find('.no-runs').exists()).toBe(true)
    expect(wrapper.find('.next-run').text()).toContain('-')
    expect(wrapper.find('.task-mode-tag').classes()).toContain('is-write')

    api.listScheduledTaskRuns.mockResolvedValue([run({ status: 'running', finishedAt: null })])
    const running = await mountDetail()
    expect(running.find('.run-now-btn').attributes('disabled')).toBeDefined()
  })

  it('keeps working when the task, hosts or models cannot be loaded', async () => {
    api.listScheduledTasks.mockRejectedValue(new Error('db closed'))
    api.getUserHosts.mockRejectedValue(new Error('offline'))
    getGlobalStateMock.mockRejectedValue(new Error('no storage'))

    const wrapper = await mountDetail()
    expect(wrapper.find('.save-btn').exists()).toBe(true)

    api.listScheduledTasks.mockResolvedValue([])
    const missing = await mountDetail('gone')
    expect(missing.find('.run-row').exists()).toBe(false)
  })

  it.each([
    [{ kind: 'hourly', minute: 15 }],
    [{ kind: 'daily', time: '07:45' }],
    [{ kind: 'weekly', weekday: 3, time: '22:00' }],
    [{ kind: 'cron', expression: '0 8 * * 1-5' }],
    [{ kind: 'once', at: '2026-12-07 02:00' }]
  ])('saves an existing task with schedule %j unchanged', async (schedule) => {
    api.listScheduledTasks.mockResolvedValue([task({ schedule, hosts: [{ ...host, uuid: 'gone', host: 'old-host' }] })])
    const wrapper = await mountDetail()

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveScheduledTask).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Disk check', schedule, allowWrites: false, hosts: [expect.objectContaining({ uuid: 'gone' })] }),
      'task-1'
    )
    expect(emitted).toEqual([['scheduledTasksChanged', undefined]])
  })

  it('creates a task with defaults, then swaps the new-task tab for the saved task', async () => {
    api.saveScheduledTask.mockResolvedValue('task-9')
    const wrapper = await mountDetail('')
    expect(wrapper.find('.run-now-btn').exists()).toBe(false)
    expect(wrapper.find('.run-history').exists()).toBe(false)

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveScheduledTask).toHaveBeenCalledWith(
      {
        name: '',
        prompt: '',
        hosts: [],
        schedule: { kind: 'daily', time: '08:00' },
        enabled: true,
        allowWrites: false,
        modelName: undefined,
        timeoutMinutes: 15
      },
      undefined
    )
    expect(emitted).toEqual([
      ['scheduledTasksChanged', undefined],
      ['itemTabClosed', { content: 'scheduledTaskDetail', itemId: '' }],
      ['openUserTab', { key: 'scheduledTaskDetail', title: '', props: { itemId: 'task-9' } }]
    ])
  })

  it('saves the run time typed for a one-time task', async () => {
    api.listScheduledTasks.mockResolvedValue([task({ schedule: { kind: 'once', at: '2026-12-07 02:00' } })])
    const wrapper = await mountDetail()

    const runTimeInput = wrapper.findAllComponents({ name: 'InputStub' }).find((input) => input.classes().includes('schedule-at-input'))
    runTimeInput?.vm.$emit('update:value', '2026-12-08 03:30')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveScheduledTask).toHaveBeenCalledWith(expect.objectContaining({ schedule: { kind: 'once', at: '2026-12-08 03:30' } }), 'task-1')
  })

  it('offers the templates on the new-task form only; one fills the name, prompt and schedule', async () => {
    expect((await mountDetail()).find('.task-templates').exists()).toBe(false)
    const wrapper = await mountDetail('')
    const templates = wrapper.findAll('.template-btn')
    expect(templates.map((button) => button.text())).toContain('scheduledTask.templates.certExpiry.name')

    await templates[templates.length - 1].trigger('click')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveScheduledTask).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'scheduledTask.templates.certExpiry.name',
        prompt: 'scheduledTask.templates.certExpiry.prompt',
        schedule: { kind: 'weekly', weekday: 1, time: '09:00' },
        hosts: [],
        allowWrites: false
      }),
      undefined
    )
  })

  it('shows the reason when saving fails', async () => {
    api.saveScheduledTask.mockRejectedValueOnce(new Error("Error invoking remote method 'scheduled-tasks:save': Error: Name is required"))
    const wrapper = await mountDetail('')

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(notification.error).toHaveBeenCalledWith(expect.objectContaining({ description: 'Name is required' }))
    expect(emitted).toEqual([])
  })

  it('offers personal hosts, selectable assets grouped by bastion, and the enabled models', async () => {
    const wrapper = await mountDetail('')
    const optionsOf = (className: string) =>
      wrapper
        .findAllComponents({ name: 'SelectStub' })
        .find((select) => select.classes().includes(className))
        ?.props('options')

    expect(optionsOf('task-hosts-select')).toEqual([
      { value: 'asset-1', label: 'web-01' },
      {
        label: 'bastion-a',
        options: [
          { value: 'child-1', label: '10.0.0.5 (db-primary)' },
          { value: 'child-2', label: '10.0.0.5' }
        ]
      }
    ])
    expect(optionsOf('task-model-select')).toEqual([{ value: 'model-a', label: 'model-a' }])
  })

  it('saves an asset behind a bastion with its bastion id, plus the chosen model and time limit', async () => {
    const bastionHost = { host: '10.0.0.5', uuid: 'child-1', connection: 'jumpserver', organizationUuid: 'bastion-1' }
    api.listScheduledTasks.mockResolvedValue([task({ hosts: [bastionHost], modelName: 'model-a', timeoutMinutes: 45 })])
    const wrapper = await mountDetail()

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(api.saveScheduledTask).toHaveBeenCalledWith(
      expect.objectContaining({ hosts: [bastionHost], modelName: 'model-a', timeoutMinutes: 45 }),
      'task-1'
    )
  })

  it('turns writes on only after the confirmation, and off without one', async () => {
    const wrapper = await mountDetail('')

    await wrapper.find('.allow-writes-switch').setValue(true)
    expect(Modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'scheduledTask.allowWritesConfirmTitle', okType: 'danger' }))

    // Until the dialog is confirmed the task stays read-only.
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
    expect(api.saveScheduledTask).toHaveBeenLastCalledWith(expect.objectContaining({ allowWrites: false }), undefined)

    vi.mocked(Modal.confirm).mock.calls[0][0].onOk?.()
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
    expect(api.saveScheduledTask).toHaveBeenLastCalledWith(expect.objectContaining({ allowWrites: true }), undefined)

    vi.mocked(Modal.confirm).mockClear()
    await wrapper.find('.allow-writes-switch').setValue(false)
    expect(Modal.confirm).not.toHaveBeenCalled()
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
    expect(api.saveScheduledTask).toHaveBeenLastCalledWith(expect.objectContaining({ allowWrites: false }), undefined)
  })

  it('runs a task now and reports failures', async () => {
    const wrapper = await mountDetail()

    await wrapper.find('.run-now-btn').trigger('click')
    await flushPromises()
    expect(api.runScheduledTaskNow).toHaveBeenCalledWith('task-1')
    expect(message.success).toHaveBeenCalledWith('scheduledTask.runStarted', 3)
    expect(emitted).toEqual([['scheduledTasksChanged', undefined]])

    api.runScheduledTaskNow.mockRejectedValueOnce('This task is already running')
    await wrapper.find('.run-now-btn').trigger('click')
    await flushPromises()
    expect(notification.error).toHaveBeenCalledWith(expect.objectContaining({ description: 'This task is already running' }))
  })

  it('deletes a task only after confirmation, closes its tab, and reports failures', async () => {
    const wrapper = await mountDetail()

    await wrapper.find('.delete-btn').trigger('click')
    expect(api.deleteScheduledTask).not.toHaveBeenCalled()

    const { onOk } = vi.mocked(Modal.confirm).mock.calls[0][0]
    await onOk?.()
    expect(api.deleteScheduledTask).toHaveBeenCalledWith('task-1')
    expect(emitted).toEqual([
      ['scheduledTasksChanged', undefined],
      ['itemTabClosed', { content: 'scheduledTaskDetail', itemId: 'task-1' }]
    ])

    api.deleteScheduledTask.mockRejectedValueOnce(new Error('locked'))
    await onOk?.()
    expect(notification.error).toHaveBeenCalledWith(expect.objectContaining({ description: 'locked' }))
  })
})
