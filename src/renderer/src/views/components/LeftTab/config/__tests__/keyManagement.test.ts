import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VNode } from 'vue'
import KeyManagement from '../keyManagement.vue'

interface ConfirmOptions {
  title: string
  content: VNode
  onOk: () => Promise<unknown>
}

interface PanelVm {
  createForm: { label: string; password: string; privateKey: string; publicKey: string; username: string }
  validationErrors: { label: string; password: string; privateKey: string }
}

const mocks = vi.hoisted(() => ({
  confirm: vi.fn<(options: ConfirmOptions) => void>(),
  success: vi.fn(),
  error: vi.fn(),
  focus: vi.fn(),
  getKeyChainList: vi.fn(),
  getKeyChainInfo: vi.fn(),
  createKeyChain: vi.fn(),
  updateKeyChain: vi.fn()
}))

vi.mock('ant-design-vue', () => ({
  Modal: { confirm: mocks.confirm },
  message: { success: mocks.success, error: mocks.error }
}))

vi.mock('@/locales', () => ({
  default: { global: { t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) } }
}))

vi.mock('@/utils/eventBus', () => ({
  default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() }
}))

const credentials = [
  { key_chain_id: 1, chain_name: 'deploy-key', chain_type: 'ED25519', username: '', host_count: 3 },
  { key_chain_id: 2, chain_name: 'shared-root', chain_type: 'PASSWORD', username: 'root', host_count: 0 },
  { key_chain_id: 3, chain_name: 'legacy', chain_type: '', username: '', host_count: 0 }
]

const slotStub = { template: '<div><slot /></div>' }

const createWrapper = () =>
  mount(KeyManagement, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-input': { template: '<div class="a-input"><slot name="prefix" /><slot name="suffix" /></div>', methods: { focus: mocks.focus } },
        'a-button': { template: '<button class="a-button"><slot name="icon" /><slot /></button>' },
        'a-form': slotStub,
        'a-form-item': slotStub,
        'a-radio-group': { name: 'ARadioGroup', props: ['value'], emits: ['update:value'], template: '<div><slot /></div>' },
        'a-radio-button': slotStub,
        'a-input-password': true,
        'a-textarea': true,
        KeyContextMenu: { name: 'KeyContextMenu', template: '<div class="key-context-menu" />' },
        EmptyState: { name: 'EmptyState', props: ['title'], template: '<div class="empty-state"><slot name="icon" /><slot /></div>' }
      }
    }
  })

describe('credential management', () => {
  let wrapper: ReturnType<typeof createWrapper>

  const cards = () => wrapper.findAll('.keychain-card')
  const names = () => cards().map((card) => card.find('.keychain-name').text())
  const filter = (index: number) => wrapper.findAll('.view-filter')[index]

  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.getKeyChainList.mockResolvedValue({ data: { keyChain: credentials } })
    mocks.getKeyChainInfo.mockImplementation(async ({ id }: { id: number }) => ({ ...credentials[id - 1], public_key: 'root', passphrase: 'pw' }))
    mocks.createKeyChain.mockResolvedValue({ data: { message: 'success' } })
    mocks.updateKeyChain.mockResolvedValue({ data: { message: 'success' } })
    vi.stubGlobal('api', {
      getKeyChainList: mocks.getKeyChainList,
      getKeyChainInfo: mocks.getKeyChainInfo,
      createKeyChain: mocks.createKeyChain,
      updateKeyChain: mocks.updateKeyChain,
      log: vi.fn()
    })
    wrapper = createWrapper()
    await flushPromises()
  })

  afterEach(() => {
    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('summarises each credential and how many hosts use it', () => {
    expect(cards().map((card) => card.find('.keychain-type').text())).toEqual([
      'keyChain.keyCredential · ED25519',
      'keyChain.passwordCredential · root',
      'keyChain.keyCredential'
    ])
    expect(cards().map((card) => card.find('.keychain-usage').text())).toEqual([
      'keyChain.hostCount:{"count":3}',
      'keyChain.unused',
      'keyChain.unused'
    ])
    expect(cards()[0].find('.key-glyph').exists()).toBe(true)
    expect(cards()[1].find('.key-glyph').exists()).toBe(false)
    expect(cards()[1].findComponent({ name: 'LockOutlined' }).exists()).toBe(true)
  })

  it('filters by credential type', async () => {
    expect(filter(0).classes()).toContain('active')

    await filter(1).trigger('click')
    expect(names()).toEqual(['shared-root'])

    await filter(2).trigger('click')
    expect(names()).toEqual(['deploy-key', 'legacy'])
  })

  it('searches by name or login user and highlights the match', async () => {
    const vm = wrapper.vm as unknown as { searchValue: string }
    vm.searchValue = 'DEPLOY'
    await flushPromises()
    expect(names()).toEqual(['deploy-key'])
    expect(cards()[0].find('mark').text()).toBe('deploy')

    vm.searchValue = 'root'
    await flushPromises()
    expect(names()).toEqual(['shared-root'])

    vm.searchValue = 'nothing-matches'
    await flushPromises()
    const empty = wrapper.findComponent({ name: 'EmptyState' })
    expect(empty.props('title')).toBe('common.noSearchResults')
    expect(empty.find('.a-button').exists()).toBe(false)
  })

  it('offers to create a credential when there are none', async () => {
    mocks.getKeyChainList.mockResolvedValue({ data: { keyChain: [] } })
    wrapper.unmount()
    wrapper = createWrapper()
    await flushPromises()

    expect(wrapper.find('.view-filters').exists()).toBe(false)
    const empty = wrapper.findComponent({ name: 'EmptyState' })
    expect(empty.props('title')).toBe('keyChain.noCredentials')

    await empty.find('.a-button').trigger('click')
    expect(wrapper.find('.right-section').exists()).toBe(true)
    expect(wrapper.find('.panel-title').text()).toBe('keyChain.newCredential')

    await wrapper.find('.panel-close').trigger('click')
    expect(wrapper.find('.right-section').exists()).toBe(false)
  })

  it('opens the editor from a click, from Enter and from the edit button, and marks the open card', async () => {
    await cards()[1].trigger('click')
    await flushPromises()
    expect(mocks.getKeyChainInfo).toHaveBeenLastCalledWith({ id: 2 })
    expect(wrapper.find('.right-section').exists()).toBe(true)
    expect(cards()[1].classes()).toContain('active')
    expect(cards()[0].classes()).not.toContain('active')

    await cards()[0].trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(mocks.getKeyChainInfo).toHaveBeenLastCalledWith({ id: 1 })

    await cards()[2].find('.edit-button').trigger('click')
    await flushPromises()
    expect(mocks.getKeyChainInfo).toHaveBeenLastCalledWith({ id: 3 })
    expect(mocks.getKeyChainInfo).toHaveBeenCalledTimes(3)
  })

  it('warns in the delete confirmation only when hosts use the credential', async () => {
    const paragraphs = () => (mocks.confirm.mock.calls.at(-1)![0].content.children as VNode[]).map((node) => node.children)

    await cards()[0].find('.delete-button').trigger('click')
    expect(paragraphs()).toEqual(['keyChain.deleteConfirmContent:{"name":"deploy-key"}', 'keyChain.deleteInUseWarning:{"count":3}'])

    await cards()[1].find('.delete-button').trigger('click')
    expect(paragraphs()).toEqual(['keyChain.deleteConfirmContent:{"name":"shared-root"}'])
    expect(mocks.getKeyChainInfo).not.toHaveBeenCalled()
  })

  it('moves focus between cards with the arrow keys', async () => {
    const positions = [
      { top: 0, left: 0 },
      { top: 0, left: 300 },
      { top: 100, left: 0 }
    ]
    cards().forEach((card, index) => {
      card.element.getBoundingClientRect = () => positions[index] as DOMRect
    })

    await cards()[0].trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cards()[1].element)

    await cards()[1].trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cards()[2].element)

    await cards()[2].trigger('keydown', { key: 'ArrowDown' })
    await cards()[2].trigger('keydown', { key: 'a' })
    await cards()[2].find('.edit-button').trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(cards()[2].element)
  })

  it('focuses the search on Cmd/Ctrl+F only', async () => {
    const container = wrapper.find('.keychain-config-container')
    expect(wrapper.find('.search-shortcut').text()).toMatch(/F$/)

    await container.trigger('keydown', { key: 'f' })
    expect(mocks.focus).not.toHaveBeenCalled()

    await container.trigger('keydown', { key: 'f', ctrlKey: true })
    expect(mocks.focus).toHaveBeenCalledOnce()
  })

  it('closes the context menu with Escape and stops listening after unmount', async () => {
    await cards()[0].trigger('contextmenu')
    expect(wrapper.find('.key-context-menu').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()
    expect(wrapper.find('.key-context-menu').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('.key-context-menu').exists()).toBe(false)

    const removeListener = vi.spyOn(document, 'removeEventListener')
    wrapper.unmount()
    expect(removeListener).toHaveBeenCalledWith('keydown', expect.any(Function))
    removeListener.mockRestore()
    wrapper = createWrapper()
  })

  it('imports a dropped or picked private key file and reports the result in the app language', async () => {
    await wrapper.find('.credential-toolbar .a-button').trigger('click')
    wrapper.findComponent({ name: 'ARadioGroup' }).vm.$emit('update:value', 'KEY')
    await flushPromises()

    const file = new File(['-----BEGIN OPENSSH PRIVATE KEY-----'], 'id_ed25519')
    const area = wrapper.find('.drag-drop-area')
    await area.trigger('dragenter')
    expect(area.classes()).toContain('drag-over')
    await area.trigger('drop', { dataTransfer: { files: [file] } })
    await vi.waitFor(() => expect(mocks.success).toHaveBeenCalledWith('keyChain.keyFileImported'))
    expect(area.classes()).not.toContain('drag-over')

    mocks.success.mockClear()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')
    await vi.waitFor(() => expect(mocks.success).toHaveBeenCalledWith('keyChain.keyFileImported'))
  })

  it('reports a key file that cannot be read', async () => {
    await wrapper.find('.credential-toolbar .a-button').trigger('click')
    wrapper.findComponent({ name: 'ARadioGroup' }).vm.$emit('update:value', 'KEY')
    await flushPromises()

    const read = vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)
    })
    const file = new File(['x'], 'broken.pem')

    await wrapper.find('.drag-drop-area').trigger('drop', { dataTransfer: { files: [file] } })
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')

    expect(mocks.error).toHaveBeenCalledTimes(2)
    expect(mocks.error).toHaveBeenLastCalledWith('keyChain.readFileFailed')
    read.mockRestore()
  })

  describe('credential panel', () => {
    const vm = () => wrapper.vm as unknown as PanelVm
    const openNew = () => wrapper.find('.credential-toolbar .a-button').trigger('click')
    const submit = async () => {
      await wrapper.find('.connect-button').trigger('click')
      await flushPromises()
    }

    it('focuses the name and reports missing required fields next to them', async () => {
      await openNew()
      await flushPromises()
      expect(mocks.focus).toHaveBeenCalledOnce()

      await submit()
      expect(vm().validationErrors.label).toBe('common.pleaseInputLabel')
      expect(vm().validationErrors.password).toBe('keyChain.pleaseInputPassword')
      expect(mocks.error).not.toHaveBeenCalled()
      expect(mocks.createKeyChain).not.toHaveBeenCalled()

      vm().createForm.password = 'pw'
      await flushPromises()
      expect(vm().validationErrors.password).toBe('')

      wrapper.findComponent({ name: 'ARadioGroup' }).vm.$emit('update:value', 'KEY')
      await flushPromises()
      await submit()
      expect(vm().validationErrors.privateKey).toBe('common.pleaseInputPrivateKey')

      vm().createForm.privateKey = '-----BEGIN RSA PRIVATE KEY-----'
      await flushPromises()
      expect(vm().validationErrors.privateKey).toBe('')
    })

    it('explains the selected type and shows the type and fingerprint of an entered key', async () => {
      await openNew()
      expect(wrapper.find('.credential-type-hint').text()).toBe('keyChain.passwordCredentialHint')

      wrapper.findComponent({ name: 'ARadioGroup' }).vm.$emit('update:value', 'KEY')
      await flushPromises()
      expect(wrapper.find('.credential-type-hint').text()).toBe('keyChain.keyCredentialHint')
      expect(wrapper.find('.key-summary').exists()).toBe(false)

      // "ssh-ed25519" framed as an SSH string: a 4-byte length followed by the name.
      const blob = btoa(String.fromCharCode(0, 0, 0, 11) + 'ssh-ed25519')
      vm().createForm.publicKey = `ssh-ed25519 ${blob}`
      await vi.waitFor(() => expect(wrapper.find('.key-summary-type').text()).toBe('ED25519'))
      expect(wrapper.find('.key-summary-fingerprint').text()).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/)

      vm().createForm.publicKey = ''
      await vi.waitFor(() => expect(wrapper.find('.key-summary').exists()).toBe(false))
    })

    it('creates a password credential once, even when submitted twice', async () => {
      let finish: (value: unknown) => void = () => {}
      mocks.createKeyChain.mockReturnValue(new Promise((resolve) => (finish = resolve)))
      await openNew()
      Object.assign(vm().createForm, { label: 'prod-root', username: 'root', password: 'pw' })

      await submit()
      await submit()
      expect(mocks.createKeyChain).toHaveBeenCalledOnce()
      expect(mocks.createKeyChain).toHaveBeenCalledWith({
        form: { chain_name: 'prod-root', private_key: '', public_key: 'root', chain_type: 'PASSWORD', passphrase: 'pw' }
      })

      finish({ data: { message: 'success' } })
      await flushPromises()
      expect(mocks.success).toHaveBeenCalledWith('keyChain.createCredentialSuccess')
      expect(wrapper.find('.right-section').exists()).toBe(false)
    })

    it('saves an edited credential with Enter from a text field only', async () => {
      await cards()[0].trigger('click')
      await flushPromises()
      vm().createForm.privateKey = '-----BEGIN RSA PRIVATE KEY-----'

      await wrapper.find('.drag-drop-area').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(mocks.updateKeyChain).not.toHaveBeenCalled()

      await wrapper.find('input[type="file"]').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(mocks.updateKeyChain).toHaveBeenCalledOnce()
      expect(mocks.success).toHaveBeenCalledWith('common.saveSuccess')
    })

    it('closes with Escape, asking first when there are unsaved edits', async () => {
      await openNew()
      await wrapper.find('.right-section').trigger('keydown', { key: 'Escape' })
      expect(mocks.confirm).not.toHaveBeenCalled()
      expect(wrapper.find('.right-section').exists()).toBe(false)

      await openNew()
      vm().createForm.label = 'draft'
      await wrapper.find('.right-section').trigger('keydown', { key: 'Escape' })
      expect(wrapper.find('.right-section').exists()).toBe(true)
      const options = mocks.confirm.mock.calls[0][0]
      expect(options.title).toBe('common.unsavedChangesTitle')

      await options.onOk()
      await flushPromises()
      expect(wrapper.find('.right-section').exists()).toBe(false)
    })
  })
})
