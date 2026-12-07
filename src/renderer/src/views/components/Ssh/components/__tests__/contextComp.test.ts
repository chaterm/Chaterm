import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ContextComp from '../contextComp.vue'

vi.mock('@/utils/shortcuts', () => ({
  getCopyShortcut: vi.fn().mockResolvedValue('Ctrl+C'),
  getPasteShortcut: vi.fn().mockResolvedValue('Ctrl+V'),
  getCloseShortcut: vi.fn().mockResolvedValue('Ctrl+W'),
  getSearchShortcut: vi.fn().mockResolvedValue('Ctrl+F'),
  getFileManagerShortcut: vi.fn().mockResolvedValue('Ctrl+M'),
  getNewTabShortcut: vi.fn().mockResolvedValue('Ctrl+T')
}))

vi.mock('@/services/shortcutService', () => ({
  shortcutService: { getShortcuts: vi.fn(() => null), formatShortcut: vi.fn() }
}))

vi.mock('@/utils/eventBus', () => ({ default: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } }))

// The menu item stub renders its label and forwards the click, so a test can
// find an entry by its translation key.
const mountMenu = (props: Record<string, unknown> = {}) =>
  mount(ContextComp, {
    props: { termInstance: {}, copyText: '', terminalId: 'conn-1', ...props },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        'v-contextmenu-item': { template: '<div class="menu-item" @click="$emit(\'click\')"><slot /></div>', emits: ['click'] },
        'v-contextmenu-submenu': { template: '<div><slot /></div>' }
      }
    }
  })

const findItem = (wrapper: ReturnType<typeof mountMenu>, label: string) => wrapper.findAll('.menu-item').find((item) => item.text().startsWith(label))

describe('contextComp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['term.selectAll', 'selectAll'],
    ['term.exportScrollback', 'exportScrollback'],
    ['term.startSessionLog', 'toggleSessionLog']
  ])('always offers %s and forwards it as %s', async (label, action) => {
    const wrapper = mountMenu()

    await findItem(wrapper, label)!.trigger('click')

    expect(wrapper.emitted('contextAct')).toEqual([[action]])
  })

  it('offers the selection actions only while text is selected', async () => {
    const withoutSelection = mountMenu({ copyText: 'stale text', hasSelection: false })
    expect(findItem(withoutSelection, 'term.explainSelection')).toBeUndefined()
    expect(findItem(withoutSelection, 'term.saveSelectionAsSnippet')).toBeUndefined()

    const wrapper = mountMenu({ copyText: 'kubectl get pods', hasSelection: true })
    await findItem(wrapper, 'term.explainSelection')!.trigger('click')
    await findItem(wrapper, 'term.saveSelectionAsSnippet')!.trigger('click')

    expect(wrapper.emitted('contextAct')).toEqual([['explainSelection'], ['saveSelectionAsSnippet']])
    // The selection is a command, not a path.
    expect(findItem(wrapper, 'term.downloadSelectedPath')).toBeUndefined()
  })

  it('offers the download action when the selection is a path', async () => {
    const wrapper = mountMenu({ copyText: '/var/log/nginx/error.log', hasSelection: true })

    await findItem(wrapper, 'term.downloadSelectedPath')!.trigger('click')

    expect(wrapper.emitted('contextAct')).toEqual([['downloadSelectedPath']])
  })

  it('hides the download action where downloading is not possible', () => {
    const wrapper = mountMenu({ copyText: '/var/log/nginx/error.log', hasSelection: true, allowDownload: false })

    expect(findItem(wrapper, 'term.downloadSelectedPath')).toBeUndefined()
  })

  it('labels the session log entry by the recording state', () => {
    expect(findItem(mountMenu({ isRecording: true }), 'term.stopSessionLog')).toBeDefined()
    expect(findItem(mountMenu({ isRecording: true }), 'term.startSessionLog')).toBeUndefined()
  })
})
