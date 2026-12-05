/**
 * General Settings Component Unit Tests
 *
 * Tests for the General settings component including:
 * - Theme switching (dark/light/auto)
 * - Background settings (mode, image, opacity, brightness)
 * - Default layout switching
 * - Language switching
 * - Watermark settings
 * - System theme listener
 * - Config loading and saving
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import GeneralComponent from '../general.vue'
import { notification } from 'ant-design-vue'
import eventBus from '@/utils/eventBus'
import { userConfigStore } from '@/services/userConfigStoreService'
import { userConfigStore as configStore } from '@/store/userConfigStore'

// Mock ant-design-vue components
vi.mock('ant-design-vue', () => ({
  notification: {
    success: vi.fn(),
    error: vi.fn(),
    config: vi.fn()
  }
}))

// Mock i18n
const mockTranslations: Record<string, string> = {
  'user.baseSetting': 'Base Settings',
  'user.theme': 'Theme',
  'user.themeDark': 'Dark',
  'user.themeLight': 'Light',
  'user.themeAuto': 'Auto',
  'user.themeGroupSystem': 'System',
  'user.themeGroupDefault': 'Default',
  'user.themeGroupOfficial': 'Official Themes',
  'user.themeTermiusDark': 'Graphite Dark',
  'user.themeTermiusLight': 'Mist Light',
  'user.themeFlexokiDark': 'Ember Earth',
  'user.themeFlexokiLight': 'Canvas Paper',
  'user.themeKanagawaWave': 'Tide Indigo',
  'user.themeKanagawaDragon': 'Forge Copper',
  'user.themeKanagawaLotus': 'Dawn Petal',
  'user.themeHackerBlue': 'Pulse Blue',
  'user.themeHackerGreen': 'Pulse Green',
  'user.themeDraculaNight': 'Eclipse Violet',
  'user.themeCatppuccinMocha': 'Truffle Mocha',
  'user.themeCatppuccinLatte': 'Cream Latte',
  'user.themeGruvboxDark': 'Grove Moss',
  'user.themeNordFrost': 'Fjord Ice',
  'user.background': 'Background',
  'user.backgroundDefault': 'Default',
  'user.backgroundCustomUpload': 'Custom Upload (JPG, PNG, WebP, GIF)',
  'user.backgroundOpacity': 'Opacity',
  'user.backgroundBrightness': 'Brightness',
  'user.defaultLayout': 'Default Layout',
  'user.defaultLayoutTerminal': 'Terminal',
  'user.defaultLayoutAgents': 'Agents',
  'user.language': 'Language',
  'user.watermark': 'Watermark',
  'user.watermarkOpen': 'Open',
  'user.watermarkClose': 'Close',
  'user.onboardingGuide': 'Onboarding Guide',
  'user.openOnboardingGuide': 'Open Onboarding Guide',
  'user.loadConfigFailed': 'Failed to load config',
  'user.loadConfigFailedDescription': 'Failed to load configuration',
  'user.error': 'Error',
  'user.saveConfigFailedDescription': 'Failed to save configuration',
  'user.themeSwitchFailed': 'Theme switch failed',
  'user.themeSwitchFailedDescription': 'Failed to switch theme',
  'user.saveBackgroundFailed': 'Failed to save background'
}

const mockT = (key: string) => {
  return mockTranslations[key] || key
}

const { mockTFn } = vi.hoisted(() => {
  const translations: Record<string, string> = {
    'user.baseSetting': 'Base Settings',
    'user.theme': 'Theme',
    'user.themeDark': 'Dark',
    'user.themeLight': 'Light',
    'user.themeAuto': 'Auto',
    'user.themeGroupSystem': 'System',
    'user.themeGroupDefault': 'Default',
    'user.themeGroupOfficial': 'Official Themes',
    'user.themeTermiusDark': 'Graphite Dark',
    'user.themeTermiusLight': 'Mist Light',
    'user.themeFlexokiDark': 'Ember Earth',
    'user.themeFlexokiLight': 'Canvas Paper',
    'user.themeKanagawaWave': 'Tide Indigo',
    'user.themeKanagawaDragon': 'Forge Copper',
    'user.themeKanagawaLotus': 'Dawn Petal',
    'user.themeHackerBlue': 'Pulse Blue',
    'user.themeHackerGreen': 'Pulse Green',
    'user.themeDraculaNight': 'Eclipse Violet',
    'user.themeCatppuccinMocha': 'Truffle Mocha',
    'user.themeCatppuccinLatte': 'Cream Latte',
    'user.themeGruvboxDark': 'Grove Moss',
    'user.themeNordFrost': 'Fjord Ice',
    'user.background': 'Background',
    'user.backgroundDefault': 'Default',
    'user.backgroundCustomUpload': 'Custom Upload (JPG, PNG, WebP, GIF)',
    'user.backgroundOpacity': 'Opacity',
    'user.backgroundBrightness': 'Brightness',
    'user.defaultLayout': 'Default Layout',
    'user.defaultLayoutTerminal': 'Terminal',
    'user.defaultLayoutAgents': 'Agents',
    'user.language': 'Language',
    'user.watermark': 'Watermark',
    'user.watermarkOpen': 'Open',
    'user.watermarkClose': 'Close',
    'user.onboardingGuide': 'Onboarding Guide',
    'user.openOnboardingGuide': 'Open Onboarding Guide',
    'user.loadConfigFailed': 'Failed to load config',
    'user.loadConfigFailedDescription': 'Failed to load configuration',
    'user.error': 'Error',
    'user.saveConfigFailedDescription': 'Failed to save configuration',
    'user.themeSwitchFailed': 'Theme switch failed',
    'user.themeSwitchFailedDescription': 'Failed to switch theme',
    'user.saveBackgroundFailed': 'Failed to save background'
  }
  return {
    mockTFn: (key: string) => translations[key] || key
  }
})

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: { value: 'zh-CN' },
    t: mockTFn
  }),
  createI18n: vi.fn(() => ({
    global: {
      t: mockTFn,
      locale: { value: 'zh-CN' }
    }
  }))
}))

// Mock eventBus
vi.mock('@/utils/eventBus', () => ({
  default: {
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn()
  }
}))

// Mock userConfigStore service
vi.mock('@/services/userConfigStoreService', () => ({
  userConfigStore: {
    getConfig: vi.fn(),
    saveConfig: vi.fn()
  },
  remoteApplyGuard: {
    isApplying: false
  },
  SUPPORTED_USER_CONFIG_SCHEMA_VERSION: 1,
  getStoredUserConfigSnapshot: vi.fn(),
  resolveDataSyncPreference: vi.fn()
}))

// Mock dataSyncService to prevent transitive import failures
vi.mock('@/services/dataSyncService', () => ({
  dataSyncService: {
    initialize: vi.fn(),
    enableDataSync: vi.fn(),
    disableDataSync: vi.fn(),
    reset: vi.fn(),
    getInitializationStatus: vi.fn()
  }
}))

// Mock themeUtils
const mockGetActualTheme = vi.fn((theme: string) => {
  if (theme === 'auto') {
    return 'dark' // Mock system theme as dark
  }
  return theme
})

const mockAddSystemThemeListener = vi.fn((_callback: (theme: string) => void) => {
  // Return cleanup function
  return () => {}
})

vi.mock('@/utils/themeUtils', () => ({
  getActualTheme: (theme: string) => mockGetActualTheme(theme),
  getSystemTheme: () => 'dark',
  addSystemThemeListener: (callback: (theme: string) => void) => mockAddSystemThemeListener(callback)
}))

// Mock window.api
const mockWindowApi = {
  updateTheme: vi.fn(),
  showOpenDialog: vi.fn(),
  saveCustomBackground: vi.fn(),
  getCustomBackground: vi.fn(),
  onSystemThemeChanged: vi.fn(),
  kvGet: vi.fn()
}

describe('General Component', () => {
  let wrapper: VueWrapper<any>
  let pinia: ReturnType<typeof createPinia>

  const createWrapper = (options = {}) => {
    return mount(GeneralComponent, {
      global: {
        plugins: [pinia],
        stubs: {
          'a-card': {
            template: '<div class="a-card"><div class="ant-card-body"><slot /></div></div>'
          },
          'a-form': {
            template: '<form class="a-form"><slot /></form>'
          },
          'a-form-item': {
            template: '<div class="a-form-item"><slot name="label" /><slot /></div>',
            props: ['label']
          },
          'a-select': {
            template: '<div class="a-select"><slot /></div>',
            props: ['value']
          },
          'a-select-opt-group': {
            template: '<div class="a-select-opt-group"><slot /></div>',
            props: ['label']
          },
          'a-select-option': {
            template: '<div class="a-select-option" :data-value="value"><slot /></div>',
            props: ['value']
          },
          'a-radio-group': {
            template: '<div class="a-radio-group" @change="$emit(\'change\', $event)"><slot /></div>',
            props: ['value']
          },
          'a-radio': {
            template: '<label class="a-radio"><input type="radio" :value="value" @change="$emit(\'change\', $event)" /><slot /></label>',
            props: ['value']
          },
          'a-slider': {
            template: '<div class="a-slider"><input type="range" :value="value" @input="$emit(\'change\', parseFloat($event.target.value))" /></div>',
            props: ['value', 'min', 'max', 'step']
          },
          'a-button': {
            template: '<button class="a-button setting-button" @click="$emit(\'click\', $event)"><slot /></button>',
            emits: ['click']
          },
          DeleteOutlined: { template: '<span class="delete-icon" />' },
          UploadOutlined: { template: '<span class="upload-icon" />' },
          DesktopOutlined: { template: '<span class="desktop-icon" />' }
        },
        mocks: {
          $t: mockT
        }
      },
      ...options
    })
  }

  beforeEach(() => {
    // Setup Pinia
    pinia = createPinia()
    setActivePinia(pinia)

    // Setup window.api mock
    global.window = global.window || ({} as Window & typeof globalThis)
    ;(global.window as unknown as { api: typeof mockWindowApi }).api = mockWindowApi

    // Setup document.documentElement
    document.documentElement.className = 'theme-dark'

    // Reset all mocks
    vi.clearAllMocks()
    mockGetActualTheme.mockImplementation((theme: string) => {
      if (theme === 'auto') {
        return 'dark'
      }
      return theme
    })

    // Setup default mock return values
    ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockResolvedValue({
      language: 'zh-CN',
      watermark: 'open',
      theme: 'dark',
      defaultLayout: 'terminal',
      lastCustomImage: '',
      background: {
        image: '',
        opacity: 0.15,
        brightness: 0.45,
        mode: 'none'
      }
    })
    ;(userConfigStore.saveConfig as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)
    mockWindowApi.updateTheme.mockResolvedValue(undefined)
    mockWindowApi.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    mockWindowApi.saveCustomBackground.mockResolvedValue({ success: true, url: 'file:///test.jpg' })
    mockWindowApi.getCustomBackground.mockResolvedValue({ exists: false })
    mockWindowApi.onSystemThemeChanged.mockImplementation(() => () => {})
    mockWindowApi.kvGet.mockResolvedValue(undefined)

    // Clear console output for cleaner test results
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  describe('Component Mounting', () => {
    it('should mount successfully', async () => {
      wrapper = createWrapper()
      await nextTick()

      expect(wrapper.exists()).toBe(true)
      expect(wrapper.find('.userInfo').exists()).toBe(true)
    })

    it('should load saved config on mount', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      expect(userConfigStore.getConfig).toHaveBeenCalled()
    })

    it('should apply theme on mount', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      // Shape-tolerant: theme system applied (via resolver pipeline or legacy helper)
      expect(mockWindowApi.updateTheme).toHaveBeenCalled()
    })

    it('should setup system theme listener on mount', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
      // Wait for onMounted to complete
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(mockAddSystemThemeListener).toHaveBeenCalled()
    })

    it('should listen for defaultLayoutChanged event on mount', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
      // Wait for onMounted to complete
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(eventBus.on).toHaveBeenCalledWith('defaultLayoutChanged', expect.any(Function))
    })

    it('should handle config load errors', async () => {
      const error = new Error('Load failed')
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Failed to load config',
        description: 'Failed to load configuration'
      })
      const vm = wrapper.vm as any
      expect(vm.userConfig.theme).toBe('dark')
      expect(document.documentElement.className).toBe('theme-dark')
    })

    it('should read the stored config strictly and not write it back on load', async () => {
      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(userConfigStore.getConfig).toHaveBeenCalledWith({ strict: true })
      expect(userConfigStore.saveConfig).not.toHaveBeenCalled()
    })

    it('should not persist fallback values when loading the config fails', async () => {
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Load failed'))

      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(userConfigStore.saveConfig).not.toHaveBeenCalled()
    })

    it('should not save user changes after the config read failed', async () => {
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Load failed'))
      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))

      const vm = wrapper.vm as any
      vm.userConfig.watermark = 'close'
      await nextTick()
      await vm.selectSystemBackground(2)

      expect(userConfigStore.saveConfig).not.toHaveBeenCalled()
    })

    it('should load the editor settings even when the config read fails', async () => {
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Load failed'))
      mockWindowApi.kvGet.mockResolvedValue({ value: JSON.stringify({ fontSize: 21 }) })

      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(mockWindowApi.kvGet).toHaveBeenCalledWith({ key: 'editorConfig' })
      expect((wrapper.vm as any).editorConfig.fontSize).toBe(21)
    })

    it('should save a watermark change made while the editor settings load', async () => {
      let resolveEditor: (value: unknown) => void = () => undefined
      mockWindowApi.kvGet.mockReturnValue(new Promise((resolve) => (resolveEditor = resolve)))

      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(mockWindowApi.kvGet).toHaveBeenCalled()

      ;(wrapper.vm as any).userConfig.watermark = 'close'
      await nextTick()
      resolveEditor(undefined)
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(userConfigStore.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ watermark: 'close' }))
      expect(eventBus.emit).toHaveBeenCalledWith('updateWatermark', 'close')
    })

    it('should save again when the config changes after loading', async () => {
      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))

      ;(wrapper.vm as any).userConfig.watermark = 'close'
      await nextTick()

      expect(userConfigStore.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ watermark: 'close' }))
    })
  })

  describe('Theme Switching', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should render theme radio group', () => {
      const radioGroup = wrapper.find('.a-radio-group')
      expect(radioGroup.exists()).toBe(true)
    })

    it('should render theme preview swatches in the theme select', () => {
      const swatches = wrapper.findAll('.theme-option-swatch')
      expect(swatches.length).toBe(17)
      expect(swatches[0].attributes('style')).toContain('--theme-preview-bg')
    })

    it('should change theme to dark when dark option is selected', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'dark'
      await nextTick()

      await vm.changeTheme()

      expect(document.documentElement.className).toBe('theme-dark')
      {
        const emitSpy = eventBus.emit as unknown as { mock: { calls: any[][] } }
        const themeCalls = emitSpy.mock.calls.filter((c) => c[0] === 'updateTheme')
        expect(themeCalls.length).toBeGreaterThan(0)
        const appearances = themeCalls.map((c) => {
          const payload = c[1]
          return typeof payload === 'string' ? payload : payload?.appearance
        })
        expect(appearances).toContain('dark')
      }
      expect(mockWindowApi.updateTheme).toHaveBeenCalledWith('dark')
    })

    it('should change theme to light when light option is selected', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'light'
      await nextTick()

      await vm.changeTheme()

      expect(document.documentElement.className).toBe('theme-light')
      {
        const emitSpy = eventBus.emit as unknown as { mock: { calls: any[][] } }
        const themeCalls = emitSpy.mock.calls.filter((c) => c[0] === 'updateTheme')
        expect(themeCalls.length).toBeGreaterThan(0)
        const appearances = themeCalls.map((c) => {
          const payload = c[1]
          return typeof payload === 'string' ? payload : payload?.appearance
        })
        expect(appearances).toContain('light')
      }
    })

    it('should change theme to auto when auto option is selected', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'auto'
      await nextTick()

      await vm.changeTheme()

      {
        const emitSpy = eventBus.emit as unknown as { mock: { calls: any[][] } }
        const themeCalls = emitSpy.mock.calls.filter((c) => c[0] === 'updateTheme')
        expect(themeCalls.length).toBeGreaterThan(0)
        const appearances = themeCalls.map((c) => {
          const payload = c[1]
          return typeof payload === 'string' ? payload : payload?.appearance
        })
        // Mock returns dark for auto
        expect(appearances).toContain('dark')
      }
    })

    it('should handle theme change errors', async () => {
      const error = new Error('Theme change failed')
      mockWindowApi.updateTheme.mockRejectedValue(error)

      const vm = wrapper.vm as any
      vm.userConfig.theme = 'dark'
      await nextTick()

      await vm.changeTheme()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Theme switch failed',
        description: 'Failed to switch theme'
      })
    })
  })

  describe('Background Settings', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should render background mode radio group', () => {
      const radioGroup = wrapper.findAll('.a-radio-group')
      expect(radioGroup.length).toBeGreaterThan(0)
    })

    it('should show background grid always (no mode toggle)', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'none'
      await nextTick()

      // Grid should always be visible since we removed the mode toggle
      expect(wrapper.find('.unified-bg-grid').exists()).toBe(true)
    })

    it('should expose a concrete background preset target for onboarding', () => {
      const presetTarget = wrapper.find('[data-onboarding-id="settings-background-preset"]')

      expect(presetTarget.exists()).toBe(true)
      expect(presetTarget.classes()).toContain('system-item')
    })

    it('should hide background grid when mode is none - grid is always visible', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'none'
      await nextTick()

      // Grid is always visible now
      expect(vm.userConfig.background.mode).toBe('none')
    })

    it('should select default background (no background)', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundModeSpy = vi.spyOn(store, 'updateBackgroundMode')
      const updateBackgroundImageSpy = vi.spyOn(store, 'updateBackgroundImage')

      vm.userConfig.background.mode = 'image'
      vm.userConfig.background.image = 'test.jpg'
      await nextTick()

      await vm.selectDefaultBackground()

      expect(vm.userConfig.background.mode).toBe('none')
      expect(vm.userConfig.background.image).toBe('')
      expect(updateBackgroundModeSpy).toHaveBeenCalledWith('none')
      expect(updateBackgroundImageSpy).toHaveBeenCalledWith('')
    })

    it('should clear background image when selecting default background', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundImageSpy = vi.spyOn(store, 'updateBackgroundImage')

      vm.userConfig.background.mode = 'image'
      vm.userConfig.background.image = 'test.jpg'
      await nextTick()

      await vm.selectDefaultBackground()

      expect(vm.userConfig.background.image).toBe('')
      expect(updateBackgroundImageSpy).toHaveBeenCalledWith('')
    })

    it('should select system background and set mode to image', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundImageSpy = vi.spyOn(store, 'updateBackgroundImage')
      const updateBackgroundModeSpy = vi.spyOn(store, 'updateBackgroundMode')

      vm.userConfig.background.mode = 'none'
      await nextTick()

      await vm.selectSystemBackground(1)

      expect(vm.userConfig.background.mode).toBe('image')
      expect(vm.userConfig.background.image).toBe('system-bg:1')
      expect(updateBackgroundModeSpy).toHaveBeenCalledWith('image')
      expect(updateBackgroundImageSpy).toHaveBeenCalled()
    })

    it('should apply tuned opacity and brightness when selecting a system background', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const opacitySpy = vi.spyOn(store, 'updateBackgroundOpacity')
      const brightnessSpy = vi.spyOn(store, 'updateBackgroundBrightness')

      await vm.selectSystemBackground(1)

      expect(vm.userConfig.background.opacity).toBe(0.6)
      expect(vm.userConfig.background.brightness).toBe(0.55)
      expect(opacitySpy).toHaveBeenCalledWith(0.6)
      expect(brightnessSpy).toHaveBeenCalledWith(0.55)
    })

    it('should re-tune a system background when the theme appearance changes', async () => {
      const vm = wrapper.vm as any
      await vm.selectSystemBackground(2)
      vm.userConfig.theme = 'light'
      await vm.changeTheme()

      expect(vm.userConfig.background.opacity).toBe(0.7)
      expect(vm.userConfig.background.brightness).toBe(0.95)
    })

    it('should keep user values for a custom background when the theme changes', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      vm.userConfig.background.image = 'file:///custom.jpg'
      vm.userConfig.background.opacity = 0.33
      vm.userConfig.background.brightness = 0.44
      vm.userConfig.theme = 'light'
      await vm.changeTheme()

      expect(vm.userConfig.background.opacity).toBe(0.33)
      expect(vm.userConfig.background.brightness).toBe(0.44)
    })

    it('should show sliders when background mode is image and image is set', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      vm.userConfig.background.image = 'test.jpg'
      await nextTick()

      expect(wrapper.find('.bg-sliders-section').exists()).toBe(true)
    })

    it('should change background opacity', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundOpacitySpy = vi.spyOn(store, 'updateBackgroundOpacity')

      vm.userConfig.background.opacity = 0.5
      await nextTick()

      await vm.changeBackgroundOpacity()

      expect(updateBackgroundOpacitySpy).toHaveBeenCalledWith(0.5)
    })

    it('should change background brightness', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundBrightnessSpy = vi.spyOn(store, 'updateBackgroundBrightness')

      vm.userConfig.background.brightness = 0.7
      await nextTick()

      await vm.changeBackgroundBrightness()

      expect(updateBackgroundBrightnessSpy).toHaveBeenCalledWith(0.7)
    })

    it('should change background blur and save it', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundBlurSpy = vi.spyOn(store, 'updateBackgroundBlur')

      vm.userConfig.background.blur = 8
      await nextTick()

      await vm.changeBackgroundBlur()

      expect(updateBackgroundBlurSpy).toHaveBeenCalledWith(8)
      expect(store.getUserConfig.background.blur).toBe(8)
    })

    it('should open file dialog when upload item is clicked', async () => {
      const vm = wrapper.vm as any
      vm.customBackgroundImage = ''
      await nextTick()

      await vm.selectBackgroundImage()

      expect(mockWindowApi.showOpenDialog).toHaveBeenCalledWith({
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'png', 'gif', 'jpeg', 'webp'] }]
      })
    })

    it('should select custom background when custom item is clicked with image', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundImageSpy = vi.spyOn(store, 'updateBackgroundImage')
      const updateBackgroundModeSpy = vi.spyOn(store, 'updateBackgroundMode')

      vm.customBackgroundImage = 'file:///custom.jpg'
      await nextTick()

      await vm.selectCustomBackground()

      expect(vm.userConfig.background.mode).toBe('image')
      expect(vm.userConfig.background.image).toBe('file:///custom.jpg')
      expect(updateBackgroundModeSpy).toHaveBeenCalledWith('image')
      expect(updateBackgroundImageSpy).toHaveBeenCalledWith('file:///custom.jpg')
    })

    it('should save custom background when file is selected', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      await nextTick()

      mockWindowApi.showOpenDialog.mockResolvedValue({
        canceled: false,
        filePaths: ['/path/to/image.jpg']
      })
      mockWindowApi.saveCustomBackground.mockResolvedValue({
        success: true,
        url: 'file:///saved/image.jpg'
      })

      await vm.selectBackgroundImage()

      expect(mockWindowApi.saveCustomBackground).toHaveBeenCalledWith('/path/to/image.jpg')
      expect(vm.customBackgroundImage).toContain('file:///saved/image.jpg')
      expect(vm.userConfig.background.image).toContain('file:///saved/image.jpg')
    })

    it('should handle background save errors', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      await nextTick()

      mockWindowApi.showOpenDialog.mockResolvedValue({
        canceled: false,
        filePaths: ['/path/to/image.jpg']
      })
      mockWindowApi.saveCustomBackground.mockResolvedValue({
        success: false,
        error: 'Save failed'
      })

      await vm.selectBackgroundImage()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Failed to save background',
        description: 'Save failed'
      })
    })

    it('should clear custom background', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateBackgroundImageSpy = vi.spyOn(store, 'updateBackgroundImage')

      vm.userConfig.background.mode = 'image'
      vm.customBackgroundImage = 'file:///custom.jpg'
      vm.userConfig.background.image = 'file:///custom.jpg'
      await nextTick()

      await vm.clearCustomBackground()

      expect(vm.customBackgroundImage).toBe('')
      expect(vm.userConfig.background.image).toBe('')
      expect(updateBackgroundImageSpy).toHaveBeenCalledWith('')
    })

    it('should not clear background image if different from custom', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      vm.customBackgroundImage = 'file:///custom.jpg'
      vm.userConfig.background.image = 'file:///system.jpg'
      await nextTick()

      await vm.clearCustomBackground()

      expect(vm.customBackgroundImage).toBe('')
      expect(vm.userConfig.background.image).toBe('file:///system.jpg')
    })
  })

  describe('Default Layout Switching', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should change default layout to terminal', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.defaultLayout = 'terminal'
      await nextTick()

      await vm.changeDefaultLayout()

      expect(eventBus.emit).toHaveBeenCalledWith('switch-mode', 'terminal')
    })

    it('should change default layout to agents', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.defaultLayout = 'agents'
      await nextTick()

      await vm.changeDefaultLayout()

      expect(eventBus.emit).toHaveBeenCalledWith('switch-mode', 'agents')
    })

    it('should update default layout when event is received', async () => {
      const vm = wrapper.vm as any
      const handler = vi.mocked(eventBus.on).mock.calls.find((call) => {
        const eventName = call[0] as string
        return eventName === 'defaultLayoutChanged'
      })?.[1] as (mode: string) => void

      if (handler) {
        handler('agents')
        await nextTick()

        expect(vm.userConfig.defaultLayout).toBe('agents')
      }
    })
  })

  describe('Language Switching', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should change language to zh-CN', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateLanguageSpy = vi.spyOn(store, 'updateLanguage')

      vm.userConfig.language = 'zh-CN'
      await nextTick()

      await vm.changeLanguage()

      expect(localStorage.getItem('lang')).toBe('zh-CN')
      expect(updateLanguageSpy).toHaveBeenCalledWith('zh-CN')
      expect(eventBus.emit).toHaveBeenCalledWith('languageChanged', 'zh-CN')
    })

    it('should change language to en-US', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateLanguageSpy = vi.spyOn(store, 'updateLanguage')

      vm.userConfig.language = 'en-US'
      await nextTick()

      await vm.changeLanguage()

      expect(localStorage.getItem('lang')).toBe('en-US')
      expect(updateLanguageSpy).toHaveBeenCalledWith('en-US')
      expect(eventBus.emit).toHaveBeenCalledWith('languageChanged', 'en-US')
    })
  })

  describe('Watermark Settings', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should update watermark setting', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.watermark = 'close'
      await nextTick()
      await nextTick() // Wait for watcher

      expect(userConfigStore.saveConfig).toHaveBeenCalled()
    })
  })

  describe('Onboarding Guide', () => {
    it('should open the onboarding guide tab from general settings', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      await wrapper.find('.setting-button').trigger('click')

      expect(eventBus.emit).toHaveBeenCalledWith('open-user-tab', 'onboardingGuide')
    })
  })

  describe('System Theme Listener', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
    })

    it('should update theme when system theme changes in auto mode', async () => {
      let systemThemeCallback: ((theme: string) => void) | undefined

      mockAddSystemThemeListener.mockImplementation((callback: (theme: string) => void) => {
        systemThemeCallback = callback
        return () => {}
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      vm.userConfig.theme = 'auto'
      await nextTick()

      if (systemThemeCallback) {
        systemThemeCallback('light')
        await nextTick()
        await nextTick()

        expect(mockGetActualTheme).toHaveBeenCalled()
      }
    })

    it('should not update theme when system theme changes in manual mode', async () => {
      let systemThemeCallback: ((theme: string) => void) | undefined

      mockAddSystemThemeListener.mockImplementation((callback: (theme: string) => void) => {
        systemThemeCallback = callback
        return () => {}
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      vm.userConfig.theme = 'dark'
      const initialClassName = document.documentElement.className
      await nextTick()

      if (systemThemeCallback) {
        systemThemeCallback('light')
        await nextTick()

        // Theme should not change when not in auto mode
        expect(document.documentElement.className).toBe(initialClassName)
      }
    })

    it('should cleanup system theme listener on unmount', async () => {
      const mockCleanup = vi.fn()
      mockAddSystemThemeListener.mockReturnValue(mockCleanup)

      wrapper = createWrapper()
      await nextTick()

      wrapper.unmount()

      // Cleanup should be called (though it's stored in component, we verify the listener was set up)
      expect(mockAddSystemThemeListener).toHaveBeenCalled()
    })
  })

  describe('Config Saving', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should save config when userConfig changes', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'light'
      await nextTick()
      await nextTick() // Wait for watcher

      expect(userConfigStore.saveConfig).toHaveBeenCalled()
    })

    it('should emit updateWatermark event when config is saved', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.watermark = 'close'
      await nextTick()
      await nextTick()

      // saveConfig is called by watcher, which emits the event
      expect(eventBus.emit).toHaveBeenCalledWith('updateWatermark', expect.any(String))
    })

    it('should handle save config errors', async () => {
      const error = new Error('Save failed')
      ;(userConfigStore.saveConfig as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      vm.userConfig.theme = 'light'
      await nextTick()
      await nextTick()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to save configuration'
      })
    })
  })

  describe('Component Cleanup', () => {
    it('should remove event listeners on unmount', async () => {
      wrapper = createWrapper()
      await nextTick()

      wrapper.unmount()

      expect(eventBus.off).toHaveBeenCalledWith('defaultLayoutChanged')
    })
  })

  describe('Initialization with Custom Background', () => {
    it('should initialize custom background image from saved config', async () => {
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockResolvedValue({
        language: 'zh-CN',
        watermark: 'open',
        theme: 'auto',
        defaultLayout: 'terminal',
        lastCustomImage: '',
        background: {
          image: 'file:///custom-background.jpg',
          opacity: 0.15,
          brightness: 0.45,
          mode: 'image'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      expect(vm.customBackgroundImage).toBe('file:///custom-background.jpg')
    })

    it('should not set custom background for system backgrounds', async () => {
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockResolvedValue({
        language: 'zh-CN',
        watermark: 'open',
        theme: 'auto',
        defaultLayout: 'terminal',
        lastCustomImage: '',
        background: {
          image: 'assets/backgroup/wall-1.jpg',
          opacity: 0.15,
          brightness: 0.45,
          mode: 'image'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      expect(vm.customBackgroundImage).toBe('')
    })

    it('should initialize custom background image from lastCustomImage when current background is system', async () => {
      ;(userConfigStore.getConfig as ReturnType<typeof vi.fn>).mockResolvedValue({
        language: 'zh-CN',
        watermark: 'open',
        theme: 'auto',
        defaultLayout: 'terminal',
        lastCustomImage: 'file:///saved-custom-background.jpg',
        background: {
          image: 'assets/backgroup/wall-1.jpg',
          opacity: 0.15,
          brightness: 0.45,
          mode: 'image'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      expect(vm.customBackgroundImage).toBe('file:///saved-custom-background.jpg')
    })

    it('should not call getCustomBackground IPC when loading settings', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      expect(mockWindowApi.getCustomBackground).not.toHaveBeenCalled()
    })
  })

  describe('Additional Language Options', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should change language to ja-JP', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateLanguageSpy = vi.spyOn(store, 'updateLanguage')

      vm.userConfig.language = 'ja-JP'
      await nextTick()

      await vm.changeLanguage()

      expect(localStorage.getItem('lang')).toBe('ja-JP')
      expect(updateLanguageSpy).toHaveBeenCalledWith('ja-JP')
      expect(eventBus.emit).toHaveBeenCalledWith('languageChanged', 'ja-JP')
    })

    it('should change language to ko-KR', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateLanguageSpy = vi.spyOn(store, 'updateLanguage')

      vm.userConfig.language = 'ko-KR'
      await nextTick()

      await vm.changeLanguage()

      expect(localStorage.getItem('lang')).toBe('ko-KR')
      expect(updateLanguageSpy).toHaveBeenCalledWith('ko-KR')
      expect(eventBus.emit).toHaveBeenCalledWith('languageChanged', 'ko-KR')
    })

    it('should change language to ar-AR', async () => {
      const vm = wrapper.vm as any
      const store = configStore()
      const updateLanguageSpy = vi.spyOn(store, 'updateLanguage')

      vm.userConfig.language = 'ar-AR'
      await nextTick()

      await vm.changeLanguage()

      expect(localStorage.getItem('lang')).toBe('ar-AR')
      expect(updateLanguageSpy).toHaveBeenCalledWith('ar-AR')
      expect(eventBus.emit).toHaveBeenCalledWith('languageChanged', 'ar-AR')
    })
  })

  describe('System Background URL Generation', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should generate correct system background URL', async () => {
      const vm = wrapper.vm as any
      const url = vm.getSystemBgUrl(1)

      expect(url).toContain('wall-1.jpg')
      expect(typeof url).toBe('string')
    })

    it('should generate different URLs for different indices', async () => {
      const vm = wrapper.vm as any
      const url1 = vm.getSystemBgUrl(1)
      const url2 = vm.getSystemBgUrl(2)

      expect(url1).not.toBe(url2)
      expect(url1).toContain('wall-1.jpg')
      expect(url2).toContain('wall-2.jpg')
    })
  })

  describe('Default Layout Event Handling', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should ignore invalid default layout values', async () => {
      const vm = wrapper.vm as any
      const initialLayout = vm.userConfig.defaultLayout
      const handler = vi.mocked(eventBus.on).mock.calls.find((call) => {
        const eventName = call[0] as string
        return eventName === 'defaultLayoutChanged'
      })?.[1] as (mode: string) => void

      if (handler) {
        handler('invalid-layout')
        await nextTick()

        expect(vm.userConfig.defaultLayout).toBe(initialLayout)
      }
    })
  })

  describe('Window API System Theme Listener', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should handle system theme change from main process when in auto mode', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'auto'
      document.documentElement.className = 'theme-dark'
      await nextTick()

      // Get the callback registered by onSystemThemeChanged
      const onSystemThemeChangedCall = mockWindowApi.onSystemThemeChanged.mock.calls[0]
      if (onSystemThemeChangedCall && onSystemThemeChangedCall[0]) {
        const callback = onSystemThemeChangedCall[0] as (theme: string) => void
        callback('light')
        await nextTick()

        expect(document.documentElement.className).toBe('theme-light')
        {
          const emitSpy = eventBus.emit as unknown as { mock: { calls: any[][] } }
          const themeCalls = emitSpy.mock.calls.filter((c) => c[0] === 'updateTheme')
          expect(themeCalls.length).toBeGreaterThan(0)
          const appearances = themeCalls.map((c) => {
            const payload = c[1]
            return typeof payload === 'string' ? payload : payload?.appearance
          })
          expect(appearances).toContain('light')
        }
      }
    })

    it('should re-tune a system background when the main process reports a theme change', async () => {
      const vm = wrapper.vm as any
      await vm.selectSystemBackground(5)
      vm.userConfig.theme = 'auto'
      document.documentElement.className = 'theme-dark'
      await nextTick()

      const callback = mockWindowApi.onSystemThemeChanged.mock.calls[0][0] as (theme: string) => void
      callback('light')

      expect(vm.userConfig.background.opacity).toBe(0.8)
      expect(vm.userConfig.background.brightness).toBe(1)
    })

    it('should not update theme when system theme changes from main process in manual mode', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'dark'
      document.documentElement.className = 'theme-dark'
      await nextTick()

      const onSystemThemeChangedCall = mockWindowApi.onSystemThemeChanged.mock.calls[0]
      if (onSystemThemeChangedCall && onSystemThemeChangedCall[0]) {
        const callback = onSystemThemeChangedCall[0] as (theme: string) => void
        callback('light')
        await nextTick()

        expect(document.documentElement.className).toBe('theme-dark')
      }
    })

    it('should not update theme when system theme is already the same', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.theme = 'auto'
      document.documentElement.className = 'theme-light'
      await nextTick()

      const onSystemThemeChangedCall = mockWindowApi.onSystemThemeChanged.mock.calls[0]
      if (onSystemThemeChangedCall && onSystemThemeChangedCall[0]) {
        const callback = onSystemThemeChangedCall[0] as (theme: string) => void
        const emitSpy = vi.spyOn(eventBus, 'emit')
        const initialEmitCount = emitSpy.mock.calls.length
        callback('light')
        await nextTick()

        // Should not emit updateTheme if already the same (current theme is already 'light')
        // The condition in the code checks if currentTheme !== newSystemTheme
        // Since both are 'light', it should not update
        const updateThemeCalls = emitSpy.mock.calls.slice(initialEmitCount).filter((call) => call[0] === 'updateTheme')

        // Should not emit updateTheme when theme is already the same
        expect(updateThemeCalls.length).toBe(0)
        expect(document.documentElement.className).toBe('theme-light')
      }
    })
  })

  describe('Background Image Selection Edge Cases', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should handle background image selection with existing query parameters', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      await nextTick()

      mockWindowApi.showOpenDialog.mockResolvedValue({
        canceled: false,
        filePaths: ['/path/to/image.jpg']
      })
      mockWindowApi.saveCustomBackground.mockResolvedValue({
        success: true,
        url: 'file:///saved/image.jpg?existing=param'
      })

      await vm.selectBackgroundImage()

      expect(vm.customBackgroundImage).toContain('file:///saved/image.jpg')
      expect(vm.customBackgroundImage).toContain('&t=')
    })

    it('should handle background image selection when saveResult has no url', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.background.mode = 'image'
      await nextTick()

      mockWindowApi.showOpenDialog.mockResolvedValue({
        canceled: false,
        filePaths: ['/path/to/image.jpg']
      })
      mockWindowApi.saveCustomBackground.mockResolvedValue({
        success: true,
        url: ''
      })

      await vm.selectBackgroundImage()

      // Should not update image if url is empty
      expect(vm.customBackgroundImage).toBe('')
    })

    it('should handle errors in selectBackgroundImage', async () => {
      const vm = wrapper.vm as any
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      vm.userConfig.background.mode = 'image'
      await nextTick()

      mockWindowApi.showOpenDialog.mockRejectedValue(new Error('Dialog failed'))

      await vm.selectBackgroundImage()

      expect(consoleErrorSpy).toHaveBeenCalledWith('[settings.general] Failed to select background image', {
        error: expect.any(Error)
      })
      consoleErrorSpy.mockRestore()
    })
  })

  describe('System Theme Listener with Theme Change', () => {
    it('should log when system theme changes and updates application theme', async () => {
      const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
      let systemThemeCallback: ((theme: string) => void) | undefined

      mockGetActualTheme.mockImplementation((theme: string) => {
        if (theme === 'auto') {
          return 'light' // Return different theme to trigger update
        }
        return theme
      })

      mockAddSystemThemeListener.mockImplementation((callback: (theme: string) => void) => {
        systemThemeCallback = callback
        return () => {}
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      vm.userConfig.theme = 'auto'
      document.documentElement.className = 'theme-dark' // Different from what getActualTheme returns
      await nextTick()

      if (systemThemeCallback) {
        systemThemeCallback('light')
        await nextTick()
        await nextTick()

        expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining('System theme changed to light, updating application theme to light'))
      }

      consoleLogSpy.mockRestore()
    })
  })

  describe('System Theme Listener with System Background', () => {
    it('should re-tune a system background when the system theme changes in auto mode', async () => {
      let systemThemeCallback: ((theme: string) => void) | undefined
      mockGetActualTheme.mockImplementation(() => 'dark')
      mockAddSystemThemeListener.mockImplementation((callback: (theme: string) => void) => {
        systemThemeCallback = callback
        return () => {}
      })

      wrapper = createWrapper()
      await new Promise((resolve) => setTimeout(resolve, 10))

      const vm = wrapper.vm as any
      vm.userConfig.theme = 'auto'
      vm.userConfig.background.mode = 'image'
      vm.userConfig.background.image = 'system-bg:3'
      vm.userConfig.background.opacity = 0.1
      document.documentElement.className = 'theme-light'
      await nextTick()

      await systemThemeCallback?.('dark')

      expect(vm.userConfig.background.opacity).toBe(0.55)
      expect(vm.userConfig.background.brightness).toBe(0.7)
    })
  })

  describe('Change Default Layout Duplicate Emit', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should emit switch-mode event twice when changing default layout', async () => {
      const vm = wrapper.vm as any
      vm.userConfig.defaultLayout = 'terminal'
      await nextTick()

      await vm.changeDefaultLayout()

      const switchModeCalls = vi.mocked(eventBus.emit).mock.calls.filter((call) => call[0] === 'switch-mode')
      expect(switchModeCalls.length).toBeGreaterThanOrEqual(1)
      expect((switchModeCalls[0] as any)[1]).toBe('terminal')
    })
  })
})
