import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import FileChangesSummary from '../FileChangesSummary.vue'
import FileChangeCard from '../FileChangeCard.vue'

const global = {
  mocks: { $t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) },
  stubs: { FileTextOutlined: true, DiffOutlined: true }
}

const edited = { path: '/etc/app.conf', host: '10.0.0.1', isNew: false, added: 1, removed: 1, diff: '@@ -1,1 +1,1 @@\n-port=80\n+port=8080\n host=a' }
const unknown = { path: 'notes.txt', isNew: true }

describe('FileChangeCard', () => {
  it('shows path, host and line counts, and colors the diff once expanded', async () => {
    const wrapper = mount(FileChangeCard, { props: { change: edited }, global })

    expect(wrapper.find('.file-change-path').text()).toBe('/etc/app.conf')
    expect(wrapper.find('.file-change-host').text()).toBe('10.0.0.1')
    expect(wrapper.find('.file-change-added').text()).toBe('+1')
    expect(wrapper.find('.file-change-removed').text()).toBe('-1')
    expect(wrapper.find('.file-change-new').exists()).toBe(false)
    expect(wrapper.find('.file-change-body').exists()).toBe(false)

    await wrapper.find('.file-change-header').trigger('click')

    const classes = wrapper.findAll('.file-change-diff span').map((line) => line.classes()[0])
    expect(classes).toEqual(['diff-hunk', 'diff-removed', 'diff-added', 'diff-context'])
  })

  it('marks new files and says so when there is no diff to show', async () => {
    const wrapper = mount(FileChangeCard, { props: { change: unknown }, global })

    expect(wrapper.find('.file-change-new').exists()).toBe(true)
    expect(wrapper.find('.file-change-host').exists()).toBe(false)
    expect(wrapper.find('.file-change-added').exists()).toBe(false)
    expect(wrapper.find('.file-change-removed').exists()).toBe(false)

    await wrapper.find('.file-change-header').trigger('click')

    expect(wrapper.find('.file-change-diff').exists()).toBe(false)
    expect(wrapper.find('.file-change-no-diff').text()).toBe('ai.fileChangeNoDiff')
  })
})

describe('FileChangesSummary', () => {
  it('renders nothing without changes', () => {
    const wrapper = mount(FileChangesSummary, { props: { changes: [] }, global })
    expect(wrapper.find('.file-changes-summary').exists()).toBe(false)
  })

  it('shows totals and lists every change once expanded', async () => {
    const wrapper = mount(FileChangesSummary, { props: { changes: [edited, unknown] }, global })

    expect(wrapper.find('.file-changes-count').text()).toBe('ai.fileChangesSummary:{"count":2}')
    expect(wrapper.find('.file-changes-added').text()).toBe('+1')
    expect(wrapper.find('.file-changes-removed').text()).toBe('-1')
    expect(wrapper.findAllComponents(FileChangeCard)).toHaveLength(0)

    await wrapper.find('.file-changes-summary-header').trigger('click')

    expect(wrapper.findAllComponents(FileChangeCard)).toHaveLength(2)
  })
})
