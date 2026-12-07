import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { message, notification } from 'ant-design-vue'
import TerminalComponent from '../terminal.vue'
import { userConfigStore } from '@/services/userConfigStoreService'

const { mockGetConfig, mockSaveConfig } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockSaveConfig: vi.fn()
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}))

vi.mock('ant-design-vue', () => ({
  message: {
    success: vi.fn(),
    error: vi.fn()
  },
  notification: {
    success: vi.fn(),
    error: vi.fn()
  }
}))

vi.mock('@/utils/eventBus', () => ({
  default: {
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn()
  }
}))

vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: {
    getConfig: mockGetConfig,
    saveConfig: mockSaveConfig
  },
  remoteApplyGuard: {
    isApplying: false
  }
}))

Object.defineProperty(globalThis, 'createRendererLogger', {
  value: vi.fn(() => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  })),
  writable: true
})

const color = (r: number, g: number, b: number) =>
  `<dict><key>Blue Component</key><real>${b}</real><key>Green Component</key><real>${g}</real><key>Red Component</key><real>${r}</real></dict>`

const itermFile = (name: string, content: string) => {
  const file = new File([content], name)
  // jsdom's File has no text(); the component only needs this one method.
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) })
  return file
}

const validItermColors = () => {
  const entries = Array.from({ length: 16 }, (_, i) => `<key>Ansi ${i} Color</key>${color(i / 15, 0, 0)}`)
  entries.push(`<key>Background Color</key>${color(0, 0, 0)}`, `<key>Foreground Color</key>${color(1, 1, 1)}`)
  return `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>${entries.join('')}</dict></plist>`
}

describe('Terminal settings: appearance', () => {
  let wrapper: VueWrapper<any>

  const createWrapper = async () => {
    wrapper = mount(TerminalComponent, {
      global: {
        plugins: [createPinia()],
        mocks: { $t: (key: string) => key },
        stubs: {
          'a-card': { template: '<div><slot /></div>' },
          'a-form': { template: '<form><slot /></form>' },
          'a-form-item': { template: '<div><slot name="label" /><slot /></div>' },
          'a-select': { template: '<div><slot /></div>' },
          'a-auto-complete': { template: '<input />' },
          'a-select-option': { template: '<div><slot /></div>' },
          'a-input-number': { template: '<input />' },
          'a-switch': { template: '<button />' },
          'a-button': { template: '<button><slot /></button>' },
          'a-modal': { template: '<div><slot /></div>' },
          'a-table': { template: '<div><slot /></div>' },
          'a-input': { template: '<input />' }
        }
      }
    })
    await flushPromises()
    vi.mocked(userConfigStore.saveConfig).mockClear()
    return wrapper
  }

  const chooseFile = async (file: File) => {
    const input = wrapper.find('input.terminal-scheme-file')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    ;(globalThis as any).window.api = {
      getPlatform: vi.fn().mockResolvedValue('darwin'),
      getKeyChainSelect: vi.fn().mockResolvedValue({ data: { keyChain: [] } }),
      listKeys: vi.fn().mockResolvedValue({ keys: [] }),
      agentEnableAndConfigure: vi.fn().mockResolvedValue({ success: true })
    }
    mockGetConfig.mockResolvedValue({ fontSize: 12, fontFamily: 'Menlo', scrollBack: 1000, cursorStyle: 'block' })
    mockSaveConfig.mockResolvedValue(undefined)
  })

  afterEach(() => {
    wrapper?.unmount()
  })

  it('uses defaults for a config saved before the appearance settings existed', async () => {
    await createWrapper()

    expect(wrapper.vm.userConfig.terminalPadding).toBe(8)
    expect(wrapper.vm.userConfig.contrastProtection).toBe(true)
    expect(wrapper.vm.userConfig.terminalColorScheme).toBe('')
    expect(wrapper.vm.userConfig.customTerminalSchemes).toEqual([])
  })

  it('loads the saved appearance settings and clamps an out-of-range padding', async () => {
    mockGetConfig.mockResolvedValue({ terminalPadding: 99, contrastProtection: false, terminalColorScheme: 'one-dark' })
    await createWrapper()

    expect(wrapper.vm.userConfig.terminalPadding).toBe(24)
    expect(wrapper.vm.userConfig.contrastProtection).toBe(false)
    expect(wrapper.vm.userConfig.terminalColorScheme).toBe('one-dark')
  })

  it('saves the padding, contrast protection and color scheme', async () => {
    await createWrapper()

    wrapper.vm.userConfig.terminalPadding = 12
    wrapper.vm.userConfig.terminalColorScheme = 'solarized-dark'
    wrapper.vm.handleContrastProtectionChange(false)
    await flushPromises()

    expect(userConfigStore.saveConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ terminalPadding: 12, contrastProtection: false, terminalColorScheme: 'solarized-dark', customTerminalSchemes: [] })
    )
  })

  it('lists the built-in schemes after the follow-app option', async () => {
    await createWrapper()

    const text = wrapper.text()
    expect(text).toContain('user.terminalColorSchemeFollowApp')
    expect(text).toContain('Solarized Dark')
    expect(text).toContain('One Dark')
  })

  it('opens the file picker from the import button', async () => {
    await createWrapper()
    const click = vi.spyOn(wrapper.find('input.terminal-scheme-file').element as HTMLInputElement, 'click')

    await wrapper.find('.terminal-scheme-import').trigger('click')

    expect(click).toHaveBeenCalled()
  })

  it('imports an iTerm2 file as a new scheme, selects it and saves it', async () => {
    await createWrapper()

    await chooseFile(itermFile('Tomorrow Night.itermcolors', validItermColors()))

    const schemes = wrapper.vm.userConfig.customTerminalSchemes
    expect(schemes).toHaveLength(1)
    expect(schemes[0].name).toBe('Tomorrow Night')
    expect(schemes[0].colors.background).toBe('#000000')
    expect(wrapper.vm.userConfig.terminalColorScheme).toBe(schemes[0].id)
    expect(wrapper.text()).toContain('Tomorrow Night')
    expect(userConfigStore.saveConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ terminalColorScheme: schemes[0].id, customTerminalSchemes: [expect.objectContaining({ name: 'Tomorrow Night' })] })
    )
  })

  it('reports an invalid file and leaves the config unchanged', async () => {
    await createWrapper()

    await chooseFile(itermFile('broken.itermcolors', 'not a plist'))

    expect(message.error).toHaveBeenCalledWith('user.terminalColorSchemeImportFailed')
    expect(wrapper.vm.userConfig.customTerminalSchemes).toEqual([])
    expect(wrapper.vm.userConfig.terminalColorScheme).toBe('')
  })

  it('ignores a change event without a file', async () => {
    await createWrapper()

    await wrapper.find('input.terminal-scheme-file').trigger('change')
    await flushPromises()

    expect(wrapper.vm.userConfig.customTerminalSchemes).toEqual([])
    expect(notification.error).not.toHaveBeenCalled()
  })

  it('offers removal only for an imported scheme and falls back to the app theme after removing it', async () => {
    await createWrapper()
    expect(wrapper.find('.terminal-scheme-remove').exists()).toBe(false)

    await chooseFile(itermFile('Mine.itermcolors', validItermColors()))
    await wrapper.find('.terminal-scheme-remove').trigger('click')

    expect(wrapper.vm.userConfig.customTerminalSchemes).toEqual([])
    expect(wrapper.vm.userConfig.terminalColorScheme).toBe('')
    expect(wrapper.find('.terminal-scheme-remove').exists()).toBe(false)
  })
})
