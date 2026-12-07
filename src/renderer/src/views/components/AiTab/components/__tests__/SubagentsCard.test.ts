import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { SubagentInfo } from '@shared/ExtensionMessage'

import SubagentsCard from '../SubagentsCard.vue'

const global = {
  mocks: { $t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) },
  stubs: {
    ExportOutlined: true,
    RightOutlined: true,
    'a-button': { template: '<button class="open" @click="$emit(\'click\')"><slot /></button>', emits: ['click'] }
  }
}

const done: SubagentInfo = { taskId: 't1', host: '10.0.0.1', task: 'check disk', status: 'success', durationMs: 42_000 }
const running: SubagentInfo = { taskId: 't2', host: '10.0.0.2', task: 'check memory', status: 'running' }
const conversation = (...texts: string[]) => ({
  messages: [{ ts: 1, type: 'say', say: 'text', text: 'task' }, ...texts.map((text) => ({ ts: 2, type: 'say', say: 'command', text }))],
  nextCursor: null,
  hasMore: false
})

describe('SubagentsCard', () => {
  const getPage = vi.fn()

  beforeEach(() => {
    getPage.mockReset()
    getPage.mockResolvedValue(conversation('df -h'))
    ;(window as unknown as { api: unknown }).api = { chatermGetChatermMessagesPage: getPage }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const rows = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('.subagent-row')
  const stepTexts = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('.subagent-step').map((step) => step.text())

  it('lists every subagent with its host, task, status and run time', () => {
    const wrapper = mount(SubagentsCard, { props: { agents: [done, running] }, global })

    expect(wrapper.find('.subagents-title-text').text()).toBe('ai.subagentsTitle:{"count":2}')
    expect(rows(wrapper).map((row) => row.find('.subagent-host').text())).toEqual(['10.0.0.1', '10.0.0.2'])
    expect(rows(wrapper)[0].find('.subagent-task').text()).toBe('check disk')
    expect(rows(wrapper)[0].find('.subagent-duration').text()).toBe('42s')
    expect(wrapper.find('.subagents-progress').text()).toBe('1/2')
    // The status is an icon; its name is there for hover and screen readers.
    expect(rows(wrapper)[0].find('.subagent-status').classes()).toContain('status-success')
    expect(rows(wrapper)[0].find('.subagent-status').attributes('title')).toBe('ai.subagentStatus.success')
    expect(rows(wrapper)[1].find('.subagent-duration').exists()).toBe(false)
    expect(rows(wrapper)[1].find('.subagent-status').classes()).toContain('status-running')
    expect(rows(wrapper)[1].find('.subagent-status').attributes('aria-label')).toBe('ai.subagentStatus.running')
    expect(wrapper.find('.subagent-body').exists()).toBe(false)
    expect(getPage).not.toHaveBeenCalled()
  })

  it('loads and shows the steps of a subagent when its row is expanded, and hides them again', async () => {
    let answer: (page: unknown) => void = () => undefined
    getPage.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const wrapper = mount(SubagentsCard, { props: { agents: [done, running] }, global })

    await rows(wrapper)[0].trigger('click')
    expect(wrapper.find('.subagent-empty').text()).toBe('ai.subagentLoading')
    answer(conversation('df -h'))
    await flushPromises()

    expect(getPage).toHaveBeenCalledWith({ taskId: 't1', limit: 200, beforeCursor: null })
    expect(wrapper.find('.subagent-task-full').text()).toBe('check disk')
    expect(stepTexts(wrapper)).toEqual(['df -h'])
    expect(wrapper.find('.subagent-step').classes()).toContain('step-command')
    expect(wrapper.find('.subagent-empty').exists()).toBe(false)
    expect(wrapper.findAll('.subagent')[0].classes()).toContain('expanded')
    expect(wrapper.findAll('.subagent')[1].classes()).not.toContain('expanded')

    await rows(wrapper)[0].trigger('click')
    expect(wrapper.find('.subagent-body').exists()).toBe(false)
  })

  it('says so when a subagent has done nothing yet, or its steps cannot be read', async () => {
    getPage.mockResolvedValueOnce(conversation())
    const wrapper = mount(SubagentsCard, { props: { agents: [done, { ...done, taskId: 't3', host: '10.0.0.3' }] }, global })

    await rows(wrapper)[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.subagent-empty').text()).toBe('ai.subagentNoSteps')

    getPage.mockRejectedValueOnce(new Error('db closed'))
    await rows(wrapper)[1].trigger('click')
    await flushPromises()
    expect(wrapper.find('.subagent-empty').text()).toBe('ai.subagentLoadFailed')
  })

  it('shows one subagent at a time and ignores an answer that arrives for a row no longer open', async () => {
    let answerFirst: (page: unknown) => void = () => undefined
    getPage.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve))).mockResolvedValueOnce(conversation('free -m'))
    const wrapper = mount(SubagentsCard, { props: { agents: [done, { ...done, taskId: 't3', host: '10.0.0.3' }] }, global })

    await rows(wrapper)[0].trigger('click')
    await rows(wrapper)[1].trigger('click')
    await flushPromises()
    answerFirst(conversation('df -h'))
    await flushPromises()

    expect(wrapper.findAll('.subagent-body')).toHaveLength(1)
    expect(stepTexts(wrapper)).toEqual(['free -m'])
  })

  it('ignores a failure that arrives for a row no longer open', async () => {
    let failFirst: (error: Error) => void = () => undefined
    getPage.mockReturnValueOnce(new Promise((_resolve, reject) => (failFirst = reject)))
    const wrapper = mount(SubagentsCard, { props: { agents: [done] }, global })

    await rows(wrapper)[0].trigger('click')
    await rows(wrapper)[0].trigger('click')
    failFirst(new Error('db closed'))
    await flushPromises()
    await rows(wrapper)[0].trigger('click')
    await flushPromises()

    expect(wrapper.find('.subagent-empty').exists()).toBe(false)
    expect(stepTexts(wrapper)).toEqual(['df -h'])
  })

  it('keeps reading the steps of a running subagent, and reads them a last time when it finishes', async () => {
    vi.useFakeTimers()
    const wrapper = mount(SubagentsCard, { props: { agents: [running] }, global })

    await rows(wrapper)[0].trigger('click')
    await flushPromises()
    expect(getPage).toHaveBeenCalledTimes(1)

    getPage.mockResolvedValue(conversation('df -h', 'free -m'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(getPage).toHaveBeenCalledTimes(2)
    expect(stepTexts(wrapper)).toEqual(['df -h', 'free -m'])

    getPage.mockResolvedValue(conversation('df -h', 'free -m', 'uptime'))
    await wrapper.setProps({ agents: [{ ...running, status: 'success', durationMs: 5000 }] })
    await flushPromises()
    expect(getPage).toHaveBeenCalledTimes(3)
    expect(stepTexts(wrapper)).toHaveLength(3)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(getPage).toHaveBeenCalledTimes(3)
  })

  it('shows a queued subagent as unfinished and follows it until it is stopped', async () => {
    vi.useFakeTimers()
    const queued: SubagentInfo = { taskId: 't4', host: '10.0.0.4', task: 'check load', status: 'queued' }
    getPage.mockResolvedValue(conversation())
    const wrapper = mount(SubagentsCard, { props: { agents: [done, queued] }, global })

    expect(wrapper.find('.subagents-progress').text()).toBe('1/2')
    expect(rows(wrapper)[1].find('.subagent-status').classes()).toContain('status-queued')
    expect(rows(wrapper)[1].find('.subagent-status').attributes('title')).toBe('ai.subagentStatus.queued')

    await rows(wrapper)[1].trigger('click')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(2000)
    expect(getPage).toHaveBeenCalledTimes(2)

    // Starting does not end the refresh; being stopped without ever running does.
    await wrapper.setProps({ agents: [done, { ...queued, status: 'running' }] })
    await vi.advanceTimersByTimeAsync(2000)
    expect(getPage).toHaveBeenCalledTimes(3)

    await wrapper.setProps({ agents: [done, { ...queued, status: 'cancelled' }] })
    await flushPromises()
    expect(getPage).toHaveBeenCalledTimes(4)
    expect(wrapper.find('.subagents-progress').text()).toBe('2/2')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(getPage).toHaveBeenCalledTimes(4)
  })

  it('stops reading when the row is collapsed or the card goes away', async () => {
    vi.useFakeTimers()
    const wrapper = mount(SubagentsCard, { props: { agents: [running, { ...running, taskId: 't4', host: '10.0.0.4' }] }, global })

    await rows(wrapper)[0].trigger('click')
    await rows(wrapper)[0].trigger('click')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(getPage).toHaveBeenCalledTimes(1)

    await rows(wrapper)[1].trigger('click')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(getPage).toHaveBeenCalledTimes(2)
  })

  it('does not read again when a subagent other than the open one finishes', async () => {
    const wrapper = mount(SubagentsCard, { props: { agents: [done, running] }, global })

    await rows(wrapper)[0].trigger('click')
    await flushPromises()
    await wrapper.setProps({ agents: [done, { ...running, status: 'failed', durationMs: 1000 }] })
    await flushPromises()

    expect(getPage).toHaveBeenCalledTimes(1)
  })

  it('asks to open the full conversation of a subagent', async () => {
    const wrapper = mount(SubagentsCard, { props: { agents: [done] }, global })

    await rows(wrapper)[0].trigger('click')
    await flushPromises()
    await wrapper.find('.open').trigger('click')

    expect(wrapper.emitted('open')).toEqual([[done]])
  })
})
