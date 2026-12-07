import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import FileChangesSummary from '../FileChangesSummary.vue'
import FileChangeCard from '../FileChangeCard.vue'

const global = {
  mocks: { $t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) },
  stubs: {
    FileTextOutlined: true,
    DiffOutlined: true,
    'a-popconfirm': { template: '<span class="popconfirm" @click="$emit(\'confirm\')"><slot /></span>', emits: ['confirm'] },
    'a-button': { template: '<button :disabled="disabled"><slot /></button>', props: ['disabled'] }
  }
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

  it('keeps the file name apart from its directory, so the name survives a narrow row', () => {
    const wrapper = mount(FileChangeCard, { props: { change: edited }, global })

    expect(wrapper.find('.file-change-dir').text()).toBe('/etc/')
    expect(wrapper.find('.file-change-name').text()).toBe('app.conf')
    expect(wrapper.find('.file-change-path').attributes('title')).toBe('/etc/app.conf')
    expect(
      mount(FileChangeCard, { props: { change: unknown }, global })
        .find('.file-change-dir')
        .text()
    ).toBe('')
  })

  it('leaves out the removed count of a new file, which is always zero', () => {
    const created = mount(FileChangeCard, { props: { change: { path: 'a.txt', isNew: true, added: 3, removed: 0 } }, global })

    expect(created.find('.file-change-added').text()).toBe('+3')
    expect(created.find('.file-change-removed').exists()).toBe(false)
  })

  it('shows whether the diff is open', async () => {
    const wrapper = mount(FileChangeCard, { props: { change: edited }, global })

    expect(wrapper.find('.file-change-card').classes()).not.toContain('expanded')
    await wrapper.find('.file-change-header').trigger('click')
    expect(wrapper.find('.file-change-card').classes()).toContain('expanded')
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

describe('FileChangeCard undo', () => {
  const undoable = { ...edited, backup: { id: 'b1', existed: true, checksum: '1 2' } }

  it('offers undo for a change with a backup and emits revert once confirmed', async () => {
    const wrapper = mount(FileChangeCard, { props: { change: undoable, revertible: true }, global })

    expect(wrapper.find('.file-change-reverted').exists()).toBe(false)
    await wrapper.find('.popconfirm').trigger('click')

    expect(wrapper.emitted('revert')).toHaveLength(1)
    // Clicking undo must not toggle the diff.
    expect(wrapper.find('.file-change-body').exists()).toBe(false)
  })

  it('disables undo while the agent is working', () => {
    const wrapper = mount(FileChangeCard, { props: { change: undoable, revertible: true, disabled: true }, global })

    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it.each([
    ['there is no backup', { change: edited, revertible: true }],
    ['the card is not tied to a chat message', { change: undoable }]
  ])('offers no undo when %s', (_name, props) => {
    const wrapper = mount(FileChangeCard, { props, global })

    expect(wrapper.find('.popconfirm').exists()).toBe(false)
  })

  it('marks a change that was undone', () => {
    const wrapper = mount(FileChangeCard, { props: { change: { ...undoable, reverted: true }, revertible: true }, global })

    expect(wrapper.find('.file-change-reverted').text()).toBe('ai.fileChangeReverted')
    expect(wrapper.find('.file-change-card').classes()).toContain('reverted')
    expect(wrapper.find('.popconfirm').exists()).toBe(false)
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
