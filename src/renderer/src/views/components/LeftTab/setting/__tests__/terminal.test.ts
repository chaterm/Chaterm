import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import TerminalComponent from '../terminal.vue'
import { message } from 'ant-design-vue'
import { userConfigStore } from '@/services/userConfigStoreService'
import eventBus from '@/utils/eventBus'
import { TERMINAL_RUNTIME_CONFIG_CHANGED_EVENT } from '@/utils/terminalRuntimeConfig'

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

describe('Terminal Settings Component', () => {
  let wrapper: VueWrapper<any>
  let pinia: ReturnType<typeof createPinia>

  const createWrapper = () =>
    mount(TerminalComponent, {
      global: {
        plugins: [pinia],
        mocks: {
          $t: (key: string) => key
        },
        stubs: {
          'a-card': { template: '<div><slot /></div>' },
          'a-form': { template: '<form><slot /></form>' },
          'a-form-item': { template: '<div><slot name="label" /><slot /></div>' },
          'a-select': { template: '<div><slot /></div>' },
          'a-auto-complete': { template: '<input />' },
          'a-select-option': { template: '<div><slot /></div>' },
          'a-input-number': { template: '<input />' },
          'a-switch': { name: 'ASwitch', props: ['checked'], emits: ['update:checked', 'change'], template: '<button />' },
          'a-button': { template: '<button><slot /></button>' },
          'a-modal': { template: '<div><slot /></div>' },
          'a-table': { template: '<div><slot /></div>' },
          'a-input': { template: '<input />' }
        }
      }
    })

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
    ;(globalThis as any).window = (globalThis as any).window || {}
    ;(globalThis as any).window.api = {
      getPlatform: vi.fn().mockResolvedValue('darwin'),
      getKeyChainSelect: vi.fn().mockResolvedValue({ data: { keyChain: [] } }),
      listKeys: vi.fn().mockResolvedValue({ keys: [] }),
      removeKey: vi.fn().mockResolvedValue(undefined),
      getKeyChainInfo: vi.fn().mockResolvedValue({}),
      addKey: vi.fn().mockResolvedValue(undefined),
      agentEnableAndConfigure: vi.fn().mockResolvedValue({ success: true })
    }

    mockGetConfig.mockResolvedValue({
      fontSize: 12,
      fontFamily: 'Menlo',
      scrollBack: 1000,
      cursorStyle: 'block'
    })
    mockSaveConfig.mockResolvedValue(undefined)
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('loads cursorBlink, lineHeight, and localEchoEnabled from saved config', async () => {
    mockGetConfig.mockResolvedValue({
      fontSize: 12,
      fontFamily: 'Menlo',
      scrollBack: 1000,
      cursorStyle: 'underline',
      cursorBlink: false,
      lineHeight: 1.8,
      localEchoEnabled: true
    })

    wrapper = createWrapper()
    await nextTick()
    await nextTick()

    const vm = wrapper.vm as any
    expect(vm.userConfig.cursorStyle).toBe('underline')
    expect(vm.userConfig.cursorBlink).toBe(false)
    expect(vm.userConfig.lineHeight).toBe(1.8)
    expect(vm.userConfig.localEchoEnabled).toBe(true)
  })

  it('falls back to defaults when cursorBlink, lineHeight, and localEchoEnabled are missing', async () => {
    mockGetConfig.mockResolvedValue({
      fontSize: 12,
      fontFamily: 'Menlo',
      scrollBack: 1000,
      cursorStyle: 'bar'
    })

    wrapper = createWrapper()
    await nextTick()
    await nextTick()

    const vm = wrapper.vm as any
    expect(vm.userConfig.cursorBlink).toBe(true)
    expect(vm.userConfig.lineHeight).toBe(1)
    expect(vm.userConfig.localEchoEnabled).toBe(false)
  })

  it('saveConfig persists cursorBlink, lineHeight, and localEchoEnabled', async () => {
    wrapper = createWrapper()
    await nextTick()
    await nextTick()

    vi.mocked(userConfigStore.saveConfig).mockClear()

    const vm = wrapper.vm as any
    vm.userConfig.cursorBlink = false
    vm.userConfig.lineHeight = 2.2
    vm.userConfig.localEchoEnabled = true

    await vm.saveConfig()

    expect(userConfigStore.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        cursorBlink: false,
        lineHeight: 2.2,
        localEchoEnabled: true
      })
    )
  })

  it('defaults the status bar and notifications to on and automatic session logs to off', async () => {
    wrapper = createWrapper()
    await nextTick()
    await nextTick()

    const vm = wrapper.vm as any
    expect(vm.userConfig.terminalStatusBar).toBe(true)
    expect(vm.userConfig.terminalNotification).toBe(true)
    expect(vm.userConfig.sessionLogAuto).toBe(false)
  })

  it('loads and saves the status bar, notification and session log settings', async () => {
    mockGetConfig.mockResolvedValue({
      fontSize: 12,
      fontFamily: 'Menlo',
      scrollBack: 1000,
      cursorStyle: 'bar',
      terminalStatusBar: false,
      terminalNotification: false,
      sessionLogAuto: true
    })

    wrapper = createWrapper()
    await nextTick()
    await nextTick()

    const vm = wrapper.vm as any
    expect(vm.userConfig.terminalStatusBar).toBe(false)
    expect(vm.userConfig.terminalNotification).toBe(false)
    expect(vm.userConfig.sessionLogAuto).toBe(true)

    vi.mocked(userConfigStore.saveConfig).mockClear()
    vm.userConfig.terminalStatusBar = true
    await vm.saveConfig()

    expect(userConfigStore.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ terminalStatusBar: true, terminalNotification: false, sessionLogAuto: true })
    )
  })

  it('defaults copyOnSelect and multilinePasteConfirm to on, and loads a stored off', async () => {
    wrapper = createWrapper()
    await nextTick()
    await nextTick()
    expect(wrapper.vm.userConfig.copyOnSelect).toBe(true)
    expect(wrapper.vm.userConfig.multilinePasteConfirm).toBe(true)
    wrapper.unmount()

    mockGetConfig.mockResolvedValue({ fontSize: 12, copyOnSelect: false, multilinePasteConfirm: false })
    wrapper = createWrapper()
    await nextTick()
    await nextTick()
    expect(wrapper.vm.userConfig.copyOnSelect).toBe(false)
    expect(wrapper.vm.userConfig.multilinePasteConfirm).toBe(false)
  })

  it('saves copyOnSelect and multilinePasteConfirm when their switches are toggled', async () => {
    wrapper = createWrapper()
    await nextTick()
    await nextTick()
    vi.mocked(userConfigStore.saveConfig).mockClear()

    // Only the two v-model switches listen to update:checked; the others use @change.
    for (const item of wrapper.findAllComponents({ name: 'ASwitch' })) {
      await item.vm.$emit('update:checked', false)
    }
    await nextTick()

    expect(wrapper.vm.userConfig.copyOnSelect).toBe(false)
    expect(wrapper.vm.userConfig.multilinePasteConfirm).toBe(false)
    expect(userConfigStore.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ copyOnSelect: false, multilinePasteConfirm: false }))
  })

  it('mirrors a paste confirmation change made from the terminal', async () => {
    wrapper = createWrapper()
    // Listeners are registered only after the initial config load settles.
    await new Promise((resolve) => setTimeout(resolve, 10))

    const onCalls = vi.mocked(eventBus.on).mock.calls as unknown as Array<[string, (changed: Record<string, unknown>) => void]>
    const handler = onCalls.find(([event]) => event === TERMINAL_RUNTIME_CONFIG_CHANGED_EVENT)![1]

    handler({ fontSize: 14 })
    expect(wrapper.vm.userConfig.multilinePasteConfirm).toBe(true)

    handler({ multilinePasteConfirm: false })
    expect(wrapper.vm.userConfig.multilinePasteConfirm).toBe(false)

    wrapper.unmount()
    expect(eventBus.off).toHaveBeenCalledWith(TERMINAL_RUNTIME_CONFIG_CHANGED_EVENT, handler)
  })

  it('does not save the form defaults after the initial load fails', async () => {
    mockGetConfig.mockRejectedValueOnce(new Error('read failed'))
    wrapper = createWrapper()
    await new Promise((resolve) => setTimeout(resolve, 10))

    const vm = wrapper.vm as any
    vm.userConfig.cursorBlink = false
    await nextTick()
    await vm.saveConfig()

    expect(userConfigStore.saveConfig).not.toHaveBeenCalled()
  })

  it('handleCursorBlinkChange updates local state', async () => {
    wrapper = createWrapper()
    await nextTick()

    const vm = wrapper.vm as any
    vm.handleCursorBlinkChange(false)

    expect(vm.userConfig.cursorBlink).toBe(false)
  })

  it('handleLocalEchoEnabledChange updates local state', async () => {
    wrapper = createWrapper()
    await nextTick()

    const vm = wrapper.vm as any
    vm.handleLocalEchoEnabledChange(true)

    expect(vm.userConfig.localEchoEnabled).toBe(true)
  })

  describe('scrollback field', () => {
    const mountLoaded = async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
      vi.mocked(userConfigStore.saveConfig).mockClear()
      return wrapper.vm as any
    }

    const scrollBackInput = () => wrapper.find('input[max="100000"]')

    it('shows the stored scrollback', async () => {
      mockGetConfig.mockResolvedValue({ fontSize: 12, fontFamily: 'Menlo', scrollBack: 5000, cursorStyle: 'block' })

      const vm = await mountLoaded()

      expect(vm.scrollBackDraft).toBe(5000)
    })

    it('does not save the number while it is still being typed', async () => {
      const vm = await mountLoaded()

      vm.scrollBackDraft = 5
      await nextTick()
      vm.scrollBackDraft = 50
      await nextTick()

      expect(vm.userConfig.scrollBack).toBe(1000)
      expect(userConfigStore.saveConfig).not.toHaveBeenCalled()
    })

    it('saves the typed number once when the field loses focus', async () => {
      await mountLoaded()

      // The input component reports every keystroke through v-model.
      const field = wrapper.findComponent('input[max="100000"]') as unknown as VueWrapper
      field.vm.$emit('update:value', 5)
      await nextTick()
      field.vm.$emit('update:value', 5000)
      await nextTick()
      await scrollBackInput().trigger('blur')

      expect(userConfigStore.saveConfig).toHaveBeenCalledTimes(1)
      expect(userConfigStore.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ scrollBack: 5000 }))
    })

    it('saves the typed number on Enter', async () => {
      const vm = await mountLoaded()

      vm.scrollBackDraft = 20000
      await nextTick()
      await scrollBackInput().trigger('press-enter')

      expect(userConfigStore.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ scrollBack: 20000 }))
    })

    it.each([null, 0, 1.5, 100001])('restores the saved scrollback when the field holds %s', async (invalid) => {
      const vm = await mountLoaded()

      vm.scrollBackDraft = invalid
      await nextTick()
      await scrollBackInput().trigger('blur')

      expect(vm.scrollBackDraft).toBe(1000)
      expect(vm.userConfig.scrollBack).toBe(1000)
      expect(userConfigStore.saveConfig).not.toHaveBeenCalled()
    })
  })

  it('supports Intel One Mono and arbitrary installed font family names', async () => {
    mockGetConfig.mockResolvedValue({
      fontSize: 12,
      fontFamily: 'Intel One Mono',
      scrollBack: 1000,
      cursorStyle: 'block'
    })

    wrapper = createWrapper()
    await nextTick()
    await nextTick()

    const vm = wrapper.vm as any
    expect(vm.userConfig.fontFamily).toBe('Intel One Mono')
    expect(vm.fontFamilyOptions).toContainEqual({ value: 'Intel One Mono', label: 'Intel One Mono' })
    expect(vm.filterFontOption('intel', { value: 'Intel One Mono', label: 'Intel One Mono' })).toBe(true)
    expect(vm.filterFontOption('custom', { value: 'Intel One Mono', label: 'Intel One Mono' })).toBe(false)

    vi.mocked(userConfigStore.saveConfig).mockClear()
    vm.userConfig.fontFamily = 'My Local Mono'
    await vm.saveConfig()
    expect(userConfigStore.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ fontFamily: 'My Local Mono' }))
  })

  describe('platform default font', () => {
    const loadFontFamily = async (navigatorPlatform: string, savedConfig: Record<string, unknown> | null) => {
      vi.spyOn(navigator, 'platform', 'get').mockReturnValue(navigatorPlatform)
      mockGetConfig.mockResolvedValue(savedConfig)
      wrapper = createWrapper()
      await flushPromises()
      return (wrapper.vm as any).userConfig.fontFamily
    }

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('shows Consolas on Windows for the stored Menlo default and for a blank value', async () => {
      expect(await loadFontFamily('Win32', { fontSize: 12, fontFamily: 'Menlo', scrollBack: 1000 })).toBe('Consolas')
      wrapper.unmount()
      expect(await loadFontFamily('Win32', { fontSize: 12, scrollBack: 1000 })).toBe('Consolas')
    })

    it('keeps a font the user chose on Windows', async () => {
      expect(await loadFontFamily('Win32', { fontSize: 12, fontFamily: 'Fira Code', scrollBack: 1000 })).toBe('Fira Code')
    })

    it('keeps Menlo on macOS', async () => {
      expect(await loadFontFamily('MacIntel', { fontSize: 12, fontFamily: 'Menlo', scrollBack: 1000 })).toBe('Menlo')
    })

    it('picks the same platform default when no config is stored', async () => {
      expect(await loadFontFamily('Win32', null)).toBe('Consolas')
      wrapper.unmount()
      expect(await loadFontFamily('MacIntel', null)).toBe('Menlo')
    })
  })

  it('lists every font while the field still holds a known font', async () => {
    wrapper = createWrapper()
    await flushPromises()

    const vm = wrapper.vm as any
    const consolas = { value: 'Consolas', label: 'Consolas' }
    expect(vm.filterFontOption('Menlo', consolas)).toBe(true)
    expect(vm.filterFontOption('menl', consolas)).toBe(false)
    expect(vm.filterFontOption('cons', consolas)).toBe(true)
  })

  it('reports adding a key to the SSH agent, and a failed add, as toasts', async () => {
    wrapper = createWrapper()
    await flushPromises()
    const vm = wrapper.vm as any

    vm.keyChainData = 'key-1'
    await vm.addKey()
    await flushPromises()
    expect(message.success).toHaveBeenCalledWith('user.addSuccess')
    expect(JSON.parse(vm.userConfig.sshAgentsMap)).toEqual(['key-1'])
    expect(vm.keyChainData).toBeNull()

    ;(window.api.addKey as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('agent not running'))
    vm.keyChainData = 'key-2'
    await vm.addKey()
    await flushPromises()
    expect(message.error).toHaveBeenCalledWith('user.addFailed')
    expect(vm.keyChainData).toBeNull()
  })
})
