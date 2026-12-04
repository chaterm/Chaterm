import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { Button, Input, Select } from 'ant-design-vue'
import { useQuickCommandPrivacyStore } from '@/store/quickCommandPrivacyStore'
import { executeScript } from '@views/components/Ssh/utils/commandScript'
import Snippets from '../snippets.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@views/components/Ssh/utils/commandScript', () => ({ executeScript: vi.fn() }))
vi.mock('@views/components/Ssh/utils/termInputManager', () => ({ inputManager: { globalSend: vi.fn() } }))

const group = { id: 1, uuid: 'group-1', group_name: 'Grouped commands' }
const command = { id: 1, uuid: 'script-1', snippet_name: 'Example task', snippet_content: 'echo demo-first\necho demo-second' }
const groupedCommand = { id: 2, uuid: 'script-2', snippet_name: 'Other task', snippet_content: 'echo grouped', group_uuid: group.uuid }
const userSnippetOperation = vi.fn(({ operation }: { operation: string }) =>
  Promise.resolve({ data: operation === 'list' ? { snippets: [command, groupedCommand] } : { groups: [group] } })
)

const mountPanel = (pinia = createPinia()) =>
  mount(Snippets, {
    props: { getActiveDockTerminalTabId: () => 'test-terminal', panelVisible: true },
    global: {
      plugins: [pinia],
      mocks: { $t: (key: string) => key },
      components: { 'a-button': Button, 'a-input': Input, 'a-select': Select, 'a-select-option': Select.Option },
      stubs: {
        'a-tooltip': { template: '<div><slot /></div>' },
        'v-contextmenu': { template: '<div><slot /></div>', methods: { show: vi.fn(), hide: vi.fn() } },
        'v-contextmenu-item': { template: '<button><slot /></button>' }
      }
    }
  })

describe('quick command sidebar privacy', () => {
  let wrapper: ReturnType<typeof mountPanel>

  const togglePrivacy = async () => {
    const store = useQuickCommandPrivacyStore()
    store.enabled = !store.enabled
    await flushPromises()
  }
  const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label)!
  const openEditor = async () => {
    await wrapper.get('.snippet-item:not(.group-folder)').trigger('contextmenu')
    await button('common.edit').trigger('click')
  }
  const textarea = () => wrapper.find<HTMLTextAreaElement>('textarea')

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubGlobal('api', { userSnippetOperation })
    wrapper = mountPanel()
    await flushPromises()
  })

  afterEach(() => {
    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('toggles labeled masking for normal, grouped and content search results', async () => {
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(wrapper.get('.snippet-preview').text()).toBe(command.snippet_content)

    await togglePrivacy()
    expect(wrapper.get('.snippet-preview').text()).toBe('******')
    expect(wrapper.text()).toContain(command.snippet_name)
    expect(wrapper.html()).not.toContain('demo-first')
    expect(userSnippetOperation).toHaveBeenCalledTimes(2)

    await wrapper.get('.group-folder').trigger('click')
    expect(wrapper.get('.snippet-preview').text()).toBe('******')
    expect(wrapper.html()).not.toContain(groupedCommand.snippet_content)

    await wrapper.get('.anticon-search').trigger('click')
    await wrapper.get('.search-input input').setValue('demo-second')
    expect(wrapper.get('.snippet-preview').text()).toBe('******')
    expect(wrapper.text()).toContain(command.snippet_name)
    expect(wrapper.text()).not.toContain(groupedCommand.snippet_name)

    await togglePrivacy()
    expect(wrapper.get('.snippet-preview').text()).toBe(command.snippet_content)
  })

  it('reveals an existing script only on request and resets after collapse or a new edit', async () => {
    await togglePrivacy()
    await openEditor()
    expect(wrapper.get('.command-privacy-placeholder').text()).toContain('******')
    expect(textarea().exists()).toBe(false)
    expect(wrapper.find('.line-numbers').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('demo-first')

    await button('quickCommand.revealCommand').trigger('click')
    expect(textarea().element.value).toBe(command.snippet_content)
    await wrapper.setProps({ panelVisible: false })
    await wrapper.setProps({ panelVisible: true })
    expect(textarea().exists()).toBe(false)

    await button('quickCommand.revealCommand').trigger('click')
    await button('common.cancel').trigger('click')
    await openEditor()
    expect(textarea().exists()).toBe(false)

    await togglePrivacy()
    expect(textarea().element.value).toBe(command.snippet_content)
    await togglePrivacy()
    expect(textarea().exists()).toBe(false)
  })

  it('renames while hidden and creates a new script without substituting the mask', async () => {
    await togglePrivacy()
    await openEditor()
    await wrapper.get('input[placeholder="quickCommand.scriptName"]').setValue('Renamed task')
    await button('common.ok').trigger('click')
    await flushPromises()
    expect(userSnippetOperation).toHaveBeenCalledWith({
      operation: 'update',
      params: expect.objectContaining({ snippet_name: 'Renamed task', snippet_content: command.snippet_content })
    })

    await wrapper.get('.header-icon').trigger('click')
    await wrapper.get('input[placeholder="quickCommand.scriptName"]').setValue('New task')
    await textarea().setValue('echo new')
    await button('common.ok').trigger('click')
    await flushPromises()
    expect(userSnippetOperation).toHaveBeenCalledWith({
      operation: 'create',
      params: expect.objectContaining({ snippet_name: 'New task', snippet_content: 'echo new' })
    })
    expect(wrapper.get('.snippet-preview').text()).toBe('******')
  })

  it('passes the unmasked script to run and paste in privacy mode', async () => {
    await togglePrivacy()
    const [run, paste] = wrapper.get('.snippet-actions').findAll('.action-btn')
    await run.trigger('click')
    await paste.trigger('click')
    expect(executeScript).toHaveBeenNthCalledWith(1, command.snippet_content, expect.objectContaining({ write: expect.any(Function) }), true)
    expect(executeScript).toHaveBeenNthCalledWith(2, command.snippet_content, expect.objectContaining({ write: expect.any(Function) }), false)
  })
})
