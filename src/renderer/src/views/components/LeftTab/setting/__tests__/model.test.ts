/**
 * Model Settings Component Unit Tests
 *
 * Tests for the Model settings component including:
 * - Component rendering
 * - Model list loading and display
 * - Model selection/deselection
 * - Custom model removal
 * - Add model switch
 * - API provider configurations (LiteLLM, OpenAI, Bedrock, DeepSeek, Ollama)
 * - Configuration saving and loading
 * - Model validation (Check)
 * - Save new model (Save)
 * - Error handling
 * - Model sorting
 * - Guest user handling
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import ModelComponent from '../model.vue'
import { message, notification } from 'ant-design-vue'
import eventBus from '@/utils/eventBus'
import { updateGlobalState, getGlobalState, getSecret, storeSecret, getAllExtensionState } from '@renderer/agent/storage/state'
import { getUser } from '@api/user/user'

// Mock ant-design-vue components
vi.mock('ant-design-vue', () => ({
  message: {
    success: vi.fn()
  },
  notification: {
    success: vi.fn(),
    error: vi.fn()
  }
}))

// Mock i18n
const mockTranslations: Record<string, string> = {
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'user.check': 'Check',
  'user.modelNames': 'Model Names',
  'user.addModel': 'Add Model',
  'user.apiConfiguration': 'API Configuration',
  'user.liteLlmBaseUrl': 'LiteLLM Base URL',
  'user.liteLlmBaseUrlPh': 'Enter LiteLLM base URL',
  'user.liteLlmApiKey': 'LiteLLM API Key',
  'user.liteLlmApiKeyPh': 'Enter LiteLLM API key',
  'user.liteLlmApiKeyDescribe': 'LiteLLM API key description',
  'user.openAiBaseUrl': 'OpenAI Base URL',
  'user.openAiBaseUrlPh': 'Enter OpenAI base URL',
  'user.openAiApiKey': 'OpenAI API Key',
  'user.openAiApiKeyPh': 'Enter OpenAI API key',
  'user.openAiApiKeyDescribe': 'OpenAI API key description',
  'user.awsAccessKey': 'AWS Access Key',
  'user.awsAccessKeyPh': 'Enter AWS access key',
  'user.awsSecretKey': 'AWS Secret Key',
  'user.awsSecretKeyPh': 'Enter AWS secret key',
  'user.awsSessionToken': 'AWS Session Token',
  'user.awsSessionTokenPh': 'Enter AWS session token',
  'user.awsRegion': 'AWS Region',
  'user.awsRegionPh': 'Select AWS region',
  'user.apiProviderDescribe': 'API provider description',
  'user.awsEndpointSelected': 'Use VPC Endpoint',
  'user.awsBedrockEndpointPh': 'Enter VPC endpoint URL',
  'user.awsUseCrossRegionInference': 'Use Cross Region Inference',
  'user.deepSeekApiKey': 'DeepSeek API Key',
  'user.deepSeekApiKeyPh': 'Enter DeepSeek API key',
  'user.deepSeekApiKeyDescribe': 'DeepSeek API key description',
  'user.ollamaBaseUrl': 'Ollama Base URL',
  'user.ollamaBaseUrlPh': 'Enter Ollama base URL',
  'user.ollamaBaseUrlDescribe': 'Ollama base URL description',
  'user.model': 'Model',
  'user.error': 'Error',
  'user.checkModelConfigFailMessage': 'Configuration check failed',
  'user.checkModelConfigFailDescription': 'Please fill in all required fields',
  'user.checkSuccessMessage': 'Check successful',
  'user.checkSuccessDescription': 'API configuration is valid',
  'user.checkFailMessage': 'Check failed',
  'user.checkFailDescriptionDefault': 'API configuration is invalid',
  'user.addModelExistError': 'Model already exists',
  'user.addModelExistUseDisplayName': 'Model already exists, enter another display name',
  'user.addModelSuccess': 'Model added successfully',
  'user.saveBedrockConfigFailed': 'Failed to save Bedrock configuration',
  'user.saveLiteLlmConfigFailed': 'Failed to save LiteLLM configuration',
  'user.saveDeepSeekConfigFailed': 'Failed to save DeepSeek configuration',
  'user.saveOpenAiConfigFailed': 'Failed to save OpenAI configuration',
  'user.saveOllamaConfigFailed': 'Failed to save Ollama configuration'
}

const mockT = (key: string) => {
  return mockTranslations[key] || key
}

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: mockT
  })
}))

vi.mock('@/locales', () => ({
  default: {
    global: {
      t: (key: string) => mockTranslations[key] || key
    }
  }
}))

// Mock storage functions
vi.mock('@renderer/agent/storage/state', () => ({
  updateGlobalState: vi.fn(),
  getGlobalState: vi.fn(),
  getSecret: vi.fn(),
  storeSecret: vi.fn(),
  getAllExtensionState: vi.fn()
}))

// Mock eventBus
vi.mock('@/utils/eventBus', () => ({
  default: {
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn()
  }
}))

// Mock getUser API
vi.mock('@api/user/user', () => ({
  getUser: vi.fn()
}))

// Mock window.api
const mockWindowApi = {
  validateApiKey: vi.fn(),
  fetchProviderModels: vi.fn()
}

describe('Model Component', () => {
  let wrapper: VueWrapper<any>
  let pinia: ReturnType<typeof createPinia>

  const createWrapper = (options = {}) => {
    return mount(ModelComponent, {
      global: {
        plugins: [pinia],
        stubs: {
          'a-card': {
            template: '<div class="a-card"><div class="ant-card-body"><slot /></div></div>'
          },
          'a-checkbox': {
            template: '<label class="a-checkbox"><input type="checkbox" :checked="checked" @change="$emit(\'change\', $event)" /><slot /></label>',
            props: ['checked']
          },
          'a-switch': {
            template: '<input type="checkbox" class="a-switch" :checked="checked" @change="$emit(\'update:checked\', $event.target.checked)" />',
            props: ['checked']
          },
          'a-form-item': {
            template: '<div class="a-form-item"><slot name="label" /><slot /></div>',
            props: ['label', 'label-col', 'wrapper-col']
          },
          'a-input': {
            template: '<input class="a-input" :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
            props: ['value', 'placeholder', 'size', 'type']
          },
          'a-auto-complete': {
            template:
              '<div class="a-auto-complete" :data-options="(options || []).map((o) => o.value).join(\',\')" :data-filter-option="String(filterOption)"><input :value="value" @input="$emit(\'update:value\', $event.target.value)" /></div>',
            props: ['value', 'options', 'filterOption', 'size']
          },
          'a-input-password': {
            template: '<input type="password" class="a-input-password" :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
            props: ['value', 'placeholder']
          },
          'a-input-number': {
            template: '<input class="a-input-number" :value="value" @input="$emit(\'update:value\', Number($event.target.value))" />',
            props: ['value', 'placeholder', 'min', 'step']
          },
          'a-select': {
            template: '<select class="a-select" :value="value" @change="$emit(\'update:value\', $event.target.value)"><slot /></select>',
            props: ['value', 'options', 'placeholder', 'size', 'show-search']
          },
          'a-button': {
            template: '<button class="a-button" :class="{ loading }" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
            props: ['type', 'size', 'loading', 'disabled']
          }
        },
        mocks: {
          $t: mockT
        }
      },
      ...options
    })
  }

  const waitForMountedAsync = async () => {
    await flushPromises()
    await nextTick()
    await flushPromises()
    await nextTick()
  }

  beforeEach(() => {
    // Setup Pinia
    pinia = createPinia()
    setActivePinia(pinia)
    vi.stubEnv('RENDERER_DEPLOY_STATUS', '1')

    // Setup window.api mock
    global.window = global.window || ({} as Window & typeof globalThis)
    ;(global.window as unknown as { api: typeof mockWindowApi }).api = mockWindowApi

    // Setup localStorage
    localStorage.clear()
    localStorage.setItem('login-skipped', 'false')

    // Reset all mocks
    vi.clearAllMocks()

    // Setup default mock return values
    ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
      const defaults: Record<string, unknown> = {
        modelOptions: [],
        awsRegion: 'us-east-1',
        awsUseCrossRegionInference: false,
        awsBedrockEndpoint: '',
        awsEndpointSelected: false,
        liteLlmBaseUrl: '',
        openAiBaseUrl: 'https://api.openai.com/v1',
        ollamaBaseUrl: 'http://localhost:11434',
        ollamaModelId: ''
      }
      return defaults[key] || null
    })
    ;(getSecret as ReturnType<typeof vi.fn>).mockResolvedValue('')
    ;(storeSecret as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)
    ;(updateGlobalState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)
    ;(getAllExtensionState as ReturnType<typeof vi.fn>).mockResolvedValue({ apiConfiguration: {} })
    ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        models: ['gpt-4', 'gpt-3.5-turbo'],
        llmGatewayAddr: 'https://api.example.com',
        key: 'default-api-key'
      }
    })
    mockWindowApi.validateApiKey.mockResolvedValue({ isValid: true })
    mockWindowApi.fetchProviderModels.mockResolvedValue({ models: [] })

    // Clear console output for cleaner test results
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    localStorage.clear()
  })

  describe('Component Mounting', () => {
    it('should mount successfully', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick() // Wait for onMounted

      expect(wrapper.exists()).toBe(true)
      expect(wrapper.find('.section-header').exists()).toBe(true)
    })

    it('should load saved configuration on mount', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'awsRegion') return 'us-west-2'
        if (key === 'openAiBaseUrl') return 'https://custom.openai.com/v1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        if (key === 'modelOptions') return []
        return null
      })
      ;(getSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'awsAccessKey') return 'test-access-key'
        if (key === 'openAiApiKey') return 'test-openai-key'
        return ''
      })

      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()

      expect(getGlobalState).toHaveBeenCalled()
      expect(getSecret).toHaveBeenCalled()
    })

    it('should load model options on mount', async () => {
      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()

      expect(getUser).toHaveBeenCalled()
      expect(getGlobalState).toHaveBeenCalledWith('modelOptions')
    })

    it('should handle config load errors', async () => {
      const error = new Error('Load failed')
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to load saved configuration'
      })
    })

    it('should keep public model settings editable when deploy status is disabled', async () => {
      vi.stubEnv('RENDERER_DEPLOY_STATUS', '0')

      const state: Record<string, unknown> = {
        modelOptions: [{ id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }],
        enterpriseModelConfigs: [{ modelName: 'enterprise-gpt', provider: 'openai' }],
        enterpriseModelPluginActive: true,
        awsRegion: 'us-east-1',
        awsUseCrossRegionInference: false,
        awsBedrockEndpoint: '',
        awsEndpointSelected: false,
        liteLlmBaseUrl: '',
        openAiBaseUrl: 'https://api.openai.com/v1',
        ollamaBaseUrl: 'http://localhost:11434',
        ollamaModelId: ''
      }

      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => state[key] ?? null)
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string, value: unknown) => {
        state[key] = value
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4'],
          subscriptionModels: ['gpt-4'],
          enterpriseModelConfigs: [{ modelName: 'enterprise-gpt', provider: 'openai' }],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const addModelSwitch = wrapper.find('.a-switch')
      expect((addModelSwitch.element as HTMLInputElement).disabled).toBe(false)
      expect(wrapper.text()).toContain('gpt-4')
      expect(wrapper.vm.openAiBaseUrl).toBe('https://api.openai.com/v1')
      expect(updateGlobalState).toHaveBeenCalledWith('enterpriseModelConfigs', [])
      expect(updateGlobalState).toHaveBeenCalledWith('enterpriseModelPluginActive', false)
    })
  })

  describe('Model List Display', () => {
    beforeEach(async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [
            { id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' },
            { id: 'custom-1', name: 'custom-model', checked: false, type: 'custom', apiProvider: 'openai' }
          ]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()
    })

    it('should display model list', () => {
      const modelList = wrapper.find('.model-list')
      expect(modelList.exists()).toBe(true)
    })

    it('should render model items', () => {
      const modelItems = wrapper.findAll('.model-item')
      expect(modelItems.length).toBeGreaterThan(0)
    })

    it('should display model names correctly', () => {
      const modelItems = wrapper.findAll('.model-item')
      expect(modelItems.length).toBeGreaterThan(0)
    })

    it('should show thinking icon for Thinking models', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4-Thinking', checked: true, type: 'standard', apiProvider: 'default' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4-Thinking'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()

      const thinkingIcon = wrapper.find('.thinking-icon')
      expect(thinkingIcon.exists()).toBe(true)
    })

    it('should display remove button for checked custom models', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'custom-1', name: 'custom-model', checked: true, type: 'custom', apiProvider: 'openai' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: [],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()

      const removeButton = wrapper.find('.remove-button')
      expect(removeButton.exists()).toBe(true)
    })

    it('should save context and output limits for a model', async () => {
      const vm = wrapper.vm as any
      const model = vm.modelOptions.find((item: any) => item.id === 'custom-1')
      expect(model).toBeDefined()

      vm.toggleModelLimits(model)
      await nextTick()
      expect(wrapper.find('.model-limits-actions').text()).toContain('Save')
      expect(wrapper.find('.model-limits-actions').text()).toContain('Cancel')
      vm.editingContextWindow = 1_000_000
      vm.editingMaxTokens = 32_768
      await vm.saveModelLimits(model)

      expect(model.contextWindow).toBe(1_000_000)
      expect(model.maxTokens).toBe(32_768)
      expect(updateGlobalState).toHaveBeenCalledWith(
        'modelOptions',
        expect.arrayContaining([expect.objectContaining({ id: 'custom-1', contextWindow: 1_000_000, maxTokens: 32_768 })])
      )
      expect(updateGlobalState).toHaveBeenCalledWith('modelLimits', {
        'custom-model': { contextWindow: 1_000_000, maxTokens: 32_768 }
      })
    })

    it('restores persisted limits when model options do not contain them', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'custom-1', name: 'custom-model', checked: true, type: 'custom', apiProvider: 'openai' }]
        }
        if (key === 'modelLimits') {
          return { 'custom-model': { contextWindow: 1_000_000, maxTokens: 32_768 } }
        }
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { models: [] } })

      wrapper = createWrapper()
      await waitForMountedAsync()

      const model = (wrapper.vm as any).modelOptions.find((item: any) => item.id === 'custom-1')
      expect(model).toMatchObject({ contextWindow: 1_000_000, maxTokens: 32_768 })
    })

    it('edits and clears the limits of distributed models without saving changes to the plugin model list', async () => {
      const state: Record<string, unknown> = {
        enterpriseModelConfigs: [{ modelName: 'managed-model', provider: 'openai' }],
        modelOptions: [
          { id: 'enterprise:openai:managed-model', name: 'managed-model', checked: true, type: 'standard', apiProvider: 'openai' },
          { id: 'local', name: 'local-model', checked: true, type: 'custom', apiProvider: 'openai' }
        ],
        modelLimits: { 'another-model': { maxTokens: 512 } }
      }
      vi.mocked(getGlobalState).mockImplementation(async (key) => state[key])
      vi.mocked(updateGlobalState).mockImplementation(async (key, value) => {
        state[key] = value
      })

      wrapper = createWrapper()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      const model = vm.modelOptions.find((item: any) => item.name === 'managed-model')
      expect(wrapper.findAll('.configure-button')).toHaveLength(1)
      expect((wrapper.find('.a-switch').element as HTMLInputElement).disabled).toBe(true)
      await wrapper.find('.configure-button').trigger('click')
      await flushPromises()
      vm.editingContextWindow = 64_000
      vm.editingMaxTokens = 2_048
      await vm.saveModelLimits(model)

      expect(state.modelLimits).toEqual({ 'another-model': { maxTokens: 512 }, 'managed-model': { contextWindow: 64_000, maxTokens: 2_048 } })
      expect(updateGlobalState).not.toHaveBeenCalledWith('modelOptions', expect.anything())

      await vm.toggleModelLimits(model)
      expect(vm.editingContextWindow).toBe(64_000)
      expect(vm.editingMaxTokens).toBe(2_048)
      vm.editingContextWindow = undefined
      vm.editingMaxTokens = undefined
      await vm.saveModelLimits(model)

      expect(state.modelLimits).toEqual({ 'another-model': { maxTokens: 512 } })
    })

    it('should not display remove button for standard models', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }]
        }
        return null
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const removeButton = wrapper.find('.remove-button')
      expect(removeButton.exists()).toBe(false)
    })
  })

  describe('Model Selection', () => {
    beforeEach(async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4', checked: false, type: 'standard', apiProvider: 'default' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()
    })

    it('should handle model checkbox change', async () => {
      const vm = wrapper.vm as any
      // Find the actual model from modelOptions
      const model = vm.modelOptions.find((m: any) => m.id === 'gpt-4')
      if (model) {
        model.checked = true
        await vm.handleModelChange(model)
        await nextTick()

        expect(updateGlobalState).toHaveBeenCalledWith('modelOptions', expect.any(Array))
        expect(eventBus.emit).toHaveBeenCalledWith('SettingModelOptionsChanged')
      }
    })

    it('should save model options when model is changed', async () => {
      const vm = wrapper.vm as any
      // Find the actual model from modelOptions
      const model = vm.modelOptions.find((m: any) => m.id === 'gpt-4')
      if (model) {
        model.checked = true
        await vm.handleModelChange(model)
        await nextTick()

        expect(updateGlobalState).toHaveBeenCalled()
      }
    })
  })

  describe('Model Removal', () => {
    beforeEach(async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'custom-1', name: 'custom-model', checked: true, type: 'custom', apiProvider: 'openai' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: [],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      // Wait for async operations in onMounted
      await waitForMountedAsync()
    })

    it('should remove custom model when remove button is clicked', async () => {
      const vm = wrapper.vm as any
      // Find the actual model from modelOptions
      const model = vm.modelOptions.find((m: any) => m.id === 'custom-1')
      if (model) {
        await vm.removeModel(model)
        await nextTick()

        expect(updateGlobalState).toHaveBeenCalled()
        expect(eventBus.emit).toHaveBeenCalledWith('SettingModelOptionsChanged')
      }
    })

    it('should not remove standard models', async () => {
      const vm = wrapper.vm as any
      const model = { id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }

      const initialLength = vm.modelOptions.length
      await vm.removeModel(model)
      await nextTick()

      expect(vm.modelOptions.length).toBe(initialLength)
    })
  })

  describe('Add Model Switch', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should toggle add model section when switch is clicked', async () => {
      const vm = wrapper.vm as any
      expect(vm.addModelSwitch).toBe(false)

      vm.addModelSwitch = true
      await nextTick()

      expect(wrapper.find('.api-provider-header').exists()).toBe(true)
    })

    it('should hide API configuration when switch is off', async () => {
      const vm = wrapper.vm as any
      vm.addModelSwitch = false
      await nextTick()

      const apiConfig = wrapper.find('.api-provider-header')
      expect(apiConfig.exists()).toBe(false)
    })
  })

  describe('LiteLLM Configuration', () => {
    beforeEach(async () => {
      const vm = wrapper.vm as any
      vm.addModelSwitch = true
      await nextTick()
    })

    it('should render LiteLLM configuration section', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.addModelSwitch = true
      await nextTick()

      const headers = wrapper.findAll('.api-provider-header')
      expect(headers.length).toBeGreaterThan(0)
    })

    it('should save LiteLLM configuration', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'

      await vm.saveLiteLlmConfig()

      expect(updateGlobalState).toHaveBeenCalledWith('liteLlmBaseUrl', 'https://litellm.example.com')
      expect(storeSecret).toHaveBeenCalledWith('liteLlmApiKey', 'test-key')
    })

    it('should handle LiteLLM config save errors', async () => {
      wrapper = createWrapper()
      const error = new Error('Save failed')
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      await vm.saveLiteLlmConfig()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to save LiteLLM configuration'
      })
    })

    it('should validate LiteLLM configuration before check', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = ''
      vm.liteLlmApiKey = ''
      vm.liteLlmModelId = ''

      await vm.handleCheck('litellm')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Configuration check failed',
        description: 'Please fill in all required fields',
        duration: 3
      })
      expect(mockWindowApi.validateApiKey).not.toHaveBeenCalled()
    })

    it('should check LiteLLM configuration when valid', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'

      await vm.handleCheck('litellm')

      expect(mockWindowApi.validateApiKey).toHaveBeenCalled()
    })
  })

  describe('OpenAI Configuration', () => {
    it('should save OpenAI configuration', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.openAiBaseUrl = 'https://custom.openai.com/v1'
      vm.openAiApiKey = 'test-key'
      vm.openAiModelId = 'gpt-4'

      await vm.saveOpenAiConfig()

      expect(updateGlobalState).toHaveBeenCalledWith('openAiBaseUrl', 'https://custom.openai.com/v1')
      expect(storeSecret).toHaveBeenCalledWith('openAiApiKey', 'test-key')
    })

    it('should handle OpenAI config save errors', async () => {
      wrapper = createWrapper()
      const error = new Error('Save failed')
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      await vm.saveOpenAiConfig()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to save OpenAI configuration'
      })
    })

    it('should validate OpenAI configuration before check', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.openAiBaseUrl = ''
      vm.openAiApiKey = ''
      vm.openAiModelId = ''

      await vm.handleCheck('openai')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Configuration check failed',
        description: 'Please fill in all required fields',
        duration: 3
      })
    })
  })

  describe('Bedrock Configuration', () => {
    it('should save Bedrock configuration', async () => {
      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      vm.awsAccessKey = 'test-access-key'
      vm.awsSecretKey = 'test-secret-key'
      vm.awsSessionToken = 'test-session-token'
      vm.awsRegion = 'us-west-2'
      vm.awsUseCrossRegionInference = true
      vm.awsBedrockEndpoint = 'https://bedrock.example.com'
      vm.awsEndpointSelected = true

      await vm.saveBedrockConfig()

      expect(updateGlobalState).toHaveBeenCalledWith('awsRegion', 'us-west-2')
      expect(updateGlobalState).toHaveBeenCalledWith('awsUseCrossRegionInference', true)
      expect(updateGlobalState).toHaveBeenCalledWith('awsBedrockEndpoint', 'https://bedrock.example.com')
      expect(updateGlobalState).toHaveBeenCalledWith('awsEndpointSelected', true)
      expect(storeSecret).toHaveBeenCalledWith('awsAccessKey', 'test-access-key')
      expect(storeSecret).toHaveBeenCalledWith('awsSecretKey', 'test-secret-key')
      expect(storeSecret).toHaveBeenCalledWith('awsSessionToken', 'test-session-token')
    })

    it('should handle Bedrock config save errors', async () => {
      wrapper = createWrapper()
      const error = new Error('Save failed')
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      await vm.saveBedrockConfig()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to save Bedrock configuration'
      })
    })

    it('should validate Bedrock configuration before check', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.awsModelId = ''
      vm.awsAccessKey = ''
      vm.awsSecretKey = ''
      vm.awsRegion = ''

      await vm.handleCheck('bedrock')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Configuration check failed',
        description: 'Please fill in all required fields',
        duration: 3
      })
    })
  })

  describe('DeepSeek Configuration', () => {
    it('should save DeepSeek configuration', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.deepSeekApiKey = 'test-key'
      vm.deepSeekModelId = 'deepseek-chat'

      await vm.saveDeepSeekConfig()

      expect(storeSecret).toHaveBeenCalledWith('deepSeekApiKey', 'test-key')
    })

    it('should handle DeepSeek config save errors', async () => {
      wrapper = createWrapper()
      const error = new Error('Save failed')
      ;(storeSecret as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      await vm.saveDeepSeekConfig()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to save DeepSeek configuration'
      })
    })

    it('should validate DeepSeek configuration before check', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.deepSeekApiKey = ''
      vm.deepSeekModelId = ''

      await vm.handleCheck('deepseek')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Configuration check failed',
        description: 'Please fill in all required fields',
        duration: 3
      })
    })
  })

  describe('Ollama Configuration', () => {
    it('should save Ollama configuration', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.ollamaBaseUrl = 'http://localhost:11434'
      vm.ollamaModelId = 'llama2'

      await vm.saveOllamaConfig()

      expect(updateGlobalState).toHaveBeenCalledWith('ollamaBaseUrl', 'http://localhost:11434')
      expect(updateGlobalState).toHaveBeenCalledWith('ollamaModelId', 'llama2')
    })

    it('should handle Ollama config save errors', async () => {
      wrapper = createWrapper()
      const error = new Error('Save failed')
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      await vm.saveOllamaConfig()

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Failed to save Ollama configuration'
      })
    })

    it('should validate Ollama configuration before check', async () => {
      wrapper = createWrapper()
      const vm = wrapper.vm as any
      vm.ollamaBaseUrl = ''
      vm.ollamaModelId = ''

      await vm.handleCheck('ollama')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Configuration check failed',
        description: 'Please fill in all required fields',
        duration: 3
      })
    })
  })

  describe('Model Validation (Check)', () => {
    beforeEach(async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()
    })

    it('should show success notification when validation succeeds', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'
      mockWindowApi.validateApiKey.mockResolvedValue({ isValid: true })

      await vm.handleCheck('litellm')

      expect(notification.success).toHaveBeenCalledWith({
        message: 'Check successful',
        description: 'API configuration is valid',
        duration: 3
      })
    })

    it('should show error notification when validation fails', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'
      mockWindowApi.validateApiKey.mockResolvedValue({ isValid: false, error: 'Invalid API key' })

      await vm.handleCheck('litellm')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Check failed',
        description: 'Invalid API key',
        duration: 3
      })
    })

    it('should handle validation errors', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'
      const error = new Error('Network error')
      mockWindowApi.validateApiKey.mockRejectedValue(error)

      await vm.handleCheck('litellm')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Check failed',
        description: expect.stringContaining('Network error'),
        duration: 3
      })
    })

    it('should reset loading state after validation', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'
      mockWindowApi.validateApiKey.mockResolvedValue({ isValid: true })

      await vm.handleCheck('litellm')
      await nextTick()

      expect(vm.checkLoadingLiteLLM).toBe(false)
    })
  })

  describe('Fetch Models', () => {
    // Order matches the fetch buttons in the template.
    const providers = [
      {
        provider: 'litellm',
        fields: { liteLlmBaseUrl: 'https://litellm.example.com', liteLlmApiKey: 'k', liteLlmModelId: 'gpt-4' },
        payload: { liteLlmBaseUrl: 'https://litellm.example.com', liteLlmApiKey: 'k', liteLlmModelId: 'gpt-4' },
        modelsRef: 'liteLlmModels',
        loadingRef: 'fetchLoadingLiteLLM'
      },
      {
        provider: 'openai',
        fields: { openAiBaseUrl: 'https://relay.example.com/v1', openAiApiKey: 'k', openAiModelId: 'gpt-5.5' },
        payload: { openAiBaseUrl: 'https://relay.example.com/v1', openAiApiKey: 'k', openAiModelId: 'gpt-5.5' },
        modelsRef: 'openAiModels',
        loadingRef: 'fetchLoadingOpenAI'
      },
      {
        provider: 'bedrock',
        fields: { awsAccessKey: 'ak', awsSecretKey: 'sk', awsRegion: 'us-west-2', awsModelId: 'claude' },
        payload: { awsAccessKey: 'ak', awsSecretKey: 'sk', awsRegion: 'us-west-2', awsModelId: 'claude' },
        modelsRef: 'bedrockModels',
        loadingRef: 'fetchLoadingBedrock'
      },
      {
        provider: 'deepseek',
        fields: { deepSeekApiKey: 'k', deepSeekModelId: 'deepseek-chat' },
        payload: { deepSeekApiKey: 'k', apiModelId: 'deepseek-chat' },
        modelsRef: 'deepSeekModels',
        loadingRef: 'fetchLoadingDeepSeek'
      },
      {
        provider: 'anthropic',
        fields: { anthropicApiKey: 'k', anthropicBaseUrl: 'https://anthropic.example.com', anthropicModelId: 'claude-sonnet-4' },
        payload: { anthropicApiKey: 'k', anthropicBaseUrl: 'https://anthropic.example.com', anthropicModelId: 'claude-sonnet-4' },
        modelsRef: 'anthropicModels',
        loadingRef: 'fetchLoadingAnthropic'
      },
      {
        provider: 'ollama',
        fields: { ollamaBaseUrl: 'http://localhost:11434', ollamaModelId: 'llama3' },
        payload: { ollamaBaseUrl: 'http://localhost:11434', ollamaModelId: 'llama3' },
        modelsRef: 'ollamaModels',
        loadingRef: 'fetchLoadingOllama'
      }
    ] as const

    beforeEach(async () => {
      wrapper = createWrapper()
      await waitForMountedAsync()
    })

    it.each(providers)('sends the $provider configuration and stores the returned models', async (p) => {
      const vm = wrapper.vm as any
      Object.assign(vm, p.fields)
      mockWindowApi.fetchProviderModels.mockResolvedValue({ models: ['model-a', 'model-b'] })

      await vm.handleFetchModels(p.provider)

      expect(mockWindowApi.fetchProviderModels).toHaveBeenCalledWith({ apiProvider: p.provider, ...p.payload })
      expect(vm[p.modelsRef]).toEqual(['model-a', 'model-b'])
      expect(vm[p.loadingRef]).toBe(false)
      expect(message.success).toHaveBeenCalledWith('user.fetchModelsSuccessMessage', 3)
    })

    it('lists installed Ollama models with their size and the memory used by loaded ones', async () => {
      const vm = wrapper.vm as any
      vm.addModelSwitch = true
      mockWindowApi.fetchProviderModels.mockResolvedValue({
        models: ['llama3.1:8b', 'qwen2.5:7b'],
        details: [
          { name: 'llama3.1:8b', sizeBytes: 500 * 1024 ** 2 },
          { name: 'qwen2.5:7b', sizeBytes: 4.5 * 1024 ** 3, parameterSize: '7.6B', quantization: 'Q4_K_M', loadedBytes: 6 * 1024 ** 3 }
        ]
      })

      await vm.handleFetchModels('ollama')
      await nextTick()

      const rows = wrapper.findAll('.local-model-detail-row')
      expect(rows).toHaveLength(2)
      expect(rows[0].find('.local-model-meta').text()).toBe('500 MB')
      expect(rows[0].find('.local-model-loaded').exists()).toBe(false)
      expect(rows[1].find('.local-model-meta').text()).toBe('7.6B · Q4_K_M · 4.5 GB')
      expect(rows[1].find('.local-model-loaded').exists()).toBe(true)
    })

    it('hides the installed model list when the provider returns no details', async () => {
      const vm = wrapper.vm as any
      vm.addModelSwitch = true
      mockWindowApi.fetchProviderModels.mockResolvedValue({ models: ['llama3.1:8b'] })

      await vm.handleFetchModels('ollama')
      await nextTick()

      expect(wrapper.find('.local-model-details').exists()).toBe(false)
    })

    it('shows the provider error and keeps the previous list', async () => {
      const vm = wrapper.vm as any
      vm.anthropicModels = ['kept']
      mockWindowApi.fetchProviderModels.mockResolvedValue({ models: [], error: 'Model listing is not supported for this provider' })

      await vm.handleFetchModels('anthropic')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'user.fetchModelsFailMessage',
        description: 'Model listing is not supported for this provider',
        duration: 3
      })
      expect(vm.anthropicModels).toEqual(['kept'])
      expect(vm.fetchLoadingAnthropic).toBe(false)
    })

    it('strips invisible characters from a pasted API key', async () => {
      const vm = wrapper.vm as any

      vm.openAiApiKey = '\uFEFFsk-test\u200B'
      await nextTick()

      expect(vm.openAiApiKey).toBe('sk-test')
    })

    it('lists models after the API key changed and reports why a rejected key failed', async () => {
      const vm = wrapper.vm as any
      vm.anthropicApiKey = 'sk-new'
      mockWindowApi.fetchProviderModels.mockResolvedValue({ models: [], error: '401 invalid x-api-key' })

      await vm.refreshModelsForKey('anthropic')

      expect(mockWindowApi.fetchProviderModels).toHaveBeenCalledWith(expect.objectContaining({ apiProvider: 'anthropic', anthropicApiKey: 'sk-new' }))
      expect(notification.error).toHaveBeenCalledWith(expect.objectContaining({ description: '401 invalid x-api-key' }))

      // A successful refresh fills the list without a toast
      vi.mocked(message.success).mockClear()
      mockWindowApi.fetchProviderModels.mockResolvedValue({ models: ['claude-a'] })
      await vm.refreshModelsForKey('anthropic')
      expect(vm.anthropicModels).toEqual(['claude-a'])
      expect(message.success).not.toHaveBeenCalled()
    })

    it('does not list models when the key is unchanged, empty or the base URL is missing', async () => {
      const vm = wrapper.vm as any
      mockWindowApi.fetchProviderModels.mockClear()

      vm.deepSeekApiKey = 'sk-same'
      vm.keyAtFocus = 'sk-same'
      await vm.refreshModelsForKey('deepseek')

      vm.keyAtFocus = ''
      vm.anthropicApiKey = ''
      await vm.refreshModelsForKey('anthropic')

      vm.liteLlmApiKey = 'sk-new'
      vm.liteLlmBaseUrl = ''
      await vm.refreshModelsForKey('litellm')

      expect(mockWindowApi.fetchProviderModels).not.toHaveBeenCalled()
    })

    it('reports an IPC rejection and resets loading', async () => {
      const vm = wrapper.vm as any
      mockWindowApi.fetchProviderModels.mockRejectedValue(new Error('IPC failed'))

      await vm.handleFetchModels('openai')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'user.fetchModelsFailMessage',
        description: expect.stringContaining('IPC failed'),
        duration: 3
      })
      expect(vm.fetchLoadingOpenAI).toBe(false)
    })

    it('shows loading on the active provider while the request is pending', async () => {
      const vm = wrapper.vm as any
      let resolve!: (value: { models: string[] }) => void
      mockWindowApi.fetchProviderModels.mockReturnValue(new Promise((r) => (resolve = r)))

      const pending = vm.handleFetchModels('deepseek')
      expect(vm.fetchLoadingDeepSeek).toBe(true)
      expect(vm.fetchLoadingAnthropic).toBe(false)

      resolve({ models: [] })
      await pending
      expect(vm.fetchLoadingDeepSeek).toBe(false)
    })

    it('renders a fetch button per provider that triggers its own fetch', async () => {
      const vm = wrapper.vm as any
      vm.addModelSwitch = true
      await nextTick()

      const buttons = wrapper.findAll('.fetch-btn')
      expect(buttons).toHaveLength(providers.length)

      for (const [index, p] of providers.entries()) {
        mockWindowApi.fetchProviderModels.mockClear()
        await buttons[index].trigger('click')
        await flushPromises()
        expect(mockWindowApi.fetchProviderModels).toHaveBeenCalledWith(expect.objectContaining({ apiProvider: p.provider }))
      }
    })

    it('feeds each provider its own fetched models through a filterable auto-complete', async () => {
      const vm = wrapper.vm as any
      vm.addModelSwitch = true
      for (const p of providers) {
        mockWindowApi.fetchProviderModels.mockResolvedValueOnce({ models: [`${p.provider}-a`, `${p.provider}-b`] })
        await vm.handleFetchModels(p.provider)
      }
      await nextTick()

      const inputs = wrapper.findAll('.a-auto-complete')
      expect(inputs).toHaveLength(providers.length)
      providers.forEach((p, index) => {
        expect(inputs[index].attributes('data-filter-option')).toBe('true')
        expect(inputs[index].attributes('data-options')).toBe(`${p.provider}-a,${p.provider}-b`)
      })
    })
  })

  describe('Save New Model', () => {
    beforeEach(async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return []
        }
        return null
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockClear()
      ;(storeSecret as ReturnType<typeof vi.fn>).mockClear()
      ;(notification.error as ReturnType<typeof vi.fn>).mockClear()
      ;(notification.success as ReturnType<typeof vi.fn>).mockClear()
    })

    it('should save new model when all fields are valid', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'

      await vm.handleSave('litellm')

      expect(updateGlobalState).toHaveBeenCalledWith('modelOptions', expect.any(Array))
      expect(notification.success).toHaveBeenCalledWith({
        message: 'Success',
        description: 'Model added successfully',
        duration: 3
      })
    })

    it('should not save model when model ID is empty', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmModelId = ''
      await nextTick()
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockClear()
      ;(notification.error as ReturnType<typeof vi.fn>).mockClear()

      await vm.handleSave('litellm')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Configuration check failed',
        description: 'Please fill in all required fields',
        duration: 3
      })
      expect(updateGlobalState).not.toHaveBeenCalledWith('modelOptions', expect.any(Array))
    })

    it('should not save model when model already exists', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4', checked: true, type: 'custom', apiProvider: 'litellm' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: [],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'

      await vm.handleSave('litellm')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Model already exists, enter another display name',
        duration: 3
      })
    })

    it('does not suggest a display name for providers without per-model endpoints', async () => {
      const vm = wrapper.vm as any
      vm.modelOptions = [{ id: 'deepseek-chat', name: 'deepseek-chat', checked: true, type: 'custom', apiProvider: 'deepseek' }]
      vm.deepSeekApiKey = 'test-key'
      vm.deepSeekModelId = 'deepseek-chat'

      await vm.handleSave('deepseek')

      expect(notification.error).toHaveBeenCalledWith({
        message: 'Error',
        description: 'Model already exists',
        duration: 3
      })
    })

    it('should save configuration before adding model', async () => {
      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'gpt-4'

      await vm.handleSave('litellm')

      expect(updateGlobalState).toHaveBeenCalledWith('liteLlmBaseUrl', 'https://litellm.example.com')
      expect(storeSecret).toHaveBeenCalledWith('liteLlmApiKey', 'test-key')
    })

    it('should sort models after adding new model', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      vm.liteLlmBaseUrl = 'https://litellm.example.com'
      vm.liteLlmApiKey = 'test-key'
      vm.liteLlmModelId = 'custom-model'

      await vm.handleSave('litellm')
      await nextTick()

      const modelOptions = vm.modelOptions
      // After sorting, standard models should come first
      const standardIndex = modelOptions.findIndex((m: any) => m.type === 'standard')
      const customIndex = modelOptions.findIndex((m: any) => m.type === 'custom')
      expect(standardIndex).toBeLessThan(customIndex)
    })
  })

  describe('Model Sorting', () => {
    it('should sort Thinking models first', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [
            { id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' },
            { id: 'gpt-4-thinking', name: 'gpt-4-Thinking', checked: true, type: 'standard', apiProvider: 'default' }
          ]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4', 'gpt-4-Thinking'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      vm.sortModelOptions()

      const modelOptions = vm.modelOptions
      if (modelOptions.length > 0) {
        const thinkingIndex = modelOptions.findIndex((m: any) => m.name.includes('Thinking'))
        const regularIndex = modelOptions.findIndex((m: any) => !m.name.includes('Thinking'))
        if (thinkingIndex !== -1 && regularIndex !== -1) {
          expect(thinkingIndex).toBeLessThan(regularIndex)
        }
      }
    })

    it('should sort standard models before custom models', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [
            { id: 'custom-1', name: 'custom-model', checked: true, type: 'custom', apiProvider: 'openai' },
            { id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }
          ]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      vm.sortModelOptions()

      const modelOptions = vm.modelOptions
      if (modelOptions.length > 0) {
        const standardIndex = modelOptions.findIndex((m: any) => m.type === 'standard')
        const customIndex = modelOptions.findIndex((m: any) => m.type === 'custom')
        if (standardIndex !== -1 && customIndex !== -1) {
          expect(standardIndex).toBeLessThan(customIndex)
        }
      }
    })
  })

  describe('Guest User Handling', () => {
    beforeEach(() => {
      localStorage.setItem('login-skipped', 'true')
    })

    it('should only load custom models for guest users', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [
            { id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' },
            { id: 'custom-1', name: 'custom-model', checked: true, type: 'custom', apiProvider: 'openai' }
          ]
        }
        return null
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      const standardModels = vm.modelOptions.filter((m: any) => m.type === 'standard')
      expect(standardModels.length).toBe(0)
    })

    it('should not call getUser for guest users', async () => {
      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      expect(getUser).not.toHaveBeenCalled()
    })
  })

  describe('Model Options Loading', () => {
    it('should merge default models with saved models', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4', 'gpt-3.5-turbo'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      expect(vm.modelOptions.length).toBeGreaterThan(0)
    })

    it('should reuse cached model options without fetching user', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [
            { id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' },
            { id: 'old-model', name: 'old-model', checked: true, type: 'standard', apiProvider: 'default' }
          ]
        }
        return null
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      const oldModel = vm.modelOptions.find((m: any) => m.name === 'old-model')
      expect(oldModel).toBeDefined()
      expect(getUser).not.toHaveBeenCalled()
    })

    it('should reuse cached locked model names', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'locked-model', name: 'locked-model', checked: true, type: 'standard', apiProvider: 'default' }]
        }
        if (key === 'defaultLockedModelNames') return ['locked-model']
        return null
      })

      wrapper = createWrapper()
      await nextTick()
      await nextTick()

      const vm = wrapper.vm as any
      expect(vm.isLockedModel('locked-model')).toBe(true)
      expect(getUser).not.toHaveBeenCalled()
    })

    it('should add default models to options when cache is empty', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return []
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4', 'gpt-3.5-turbo', 'claude-3'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const vm = wrapper.vm as any
      const newModel = vm.modelOptions.find((m: any) => m.name === 'gpt-3.5-turbo')
      expect(newModel).toBeDefined()
      expect(newModel.checked).toBe(true)
    })
  })

  describe('Error Handling', () => {
    it('should handle getUser API errors', async () => {
      const error = new Error('API error')
      ;(getUser as ReturnType<typeof vi.fn>).mockRejectedValue(error)
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') return []
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      // Error is caught and logged in component
      expect(getUser).toHaveBeenCalled()
    })

    it('should handle saveModelOptions errors', async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'modelOptions') {
          return [{ id: 'gpt-4', name: 'gpt-4', checked: true, type: 'standard', apiProvider: 'default' }]
        }
        if (key === 'awsRegion') return 'us-east-1'
        if (key === 'awsUseCrossRegionInference') return false
        if (key === 'awsBedrockEndpoint') return ''
        if (key === 'awsEndpointSelected') return false
        if (key === 'liteLlmBaseUrl') return ''
        if (key === 'openAiBaseUrl') return 'https://api.openai.com/v1'
        if (key === 'ollamaBaseUrl') return 'http://localhost:11434'
        if (key === 'ollamaModelId') return ''
        return null
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: {
          models: ['gpt-4'],
          llmGatewayAddr: 'https://api.example.com',
          key: 'default-api-key'
        }
      })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()

      const error = new Error('Save failed')
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(error)

      const vm = wrapper.vm as any
      const model = vm.modelOptions.find((m: any) => m.id === 'gpt-4')
      if (model) {
        model.checked = false
        await vm.handleModelChange(model)
        await nextTick()

        expect(notification.error).toHaveBeenCalledWith({
          message: 'Error',
          description: 'Failed to save model options'
        })
      }
    })
  })

  describe('Per-model endpoints', () => {
    let secrets: Map<string, string>
    let globals: Record<string, unknown>

    const storedConfigs = () => JSON.parse(secrets.get('openAiModelConfigs') || '{}')

    const mountWithStorage = async () => {
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => globals[key] ?? null)
      ;(getSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => secrets.get(key))
      ;(storeSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string, value?: string) => {
        if (value) secrets.set(key, value)
        else secrets.delete(key)
      })
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { models: [], llmGatewayAddr: 'https://api.example.com', key: 'k' } })

      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()
      return wrapper.vm as any
    }

    beforeEach(() => {
      secrets = new Map()
      globals = { modelOptions: [] }
    })

    it('binds the endpoint in the form to the model being added', async () => {
      const vm = await mountWithStorage()
      vm.openAiBaseUrl = 'https://provider-a.example.com/v1'
      vm.openAiApiKey = 'key-a'
      vm.openAiApiFormat = 'responses'
      vm.openAiModelId = 'model-a'

      await vm.handleSave('openai')

      expect(storedConfigs()).toEqual({
        'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a', apiFormat: 'responses' }
      })
    })

    it('keeps earlier models on their own endpoint when another provider is added', async () => {
      const vm = await mountWithStorage()
      vm.openAiBaseUrl = 'https://provider-a.example.com/v1'
      vm.openAiApiKey = 'key-a'
      vm.openAiModelId = 'model-a'
      await vm.handleSave('openai')

      vm.openAiBaseUrl = 'https://provider-b.example.com/v1'
      vm.openAiApiKey = 'key-b'
      vm.openAiModelId = 'model-b'
      await vm.handleSave('openai')

      expect(storedConfigs()).toMatchObject({
        'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a' },
        'model-b': { baseUrl: 'https://provider-b.example.com/v1', apiKey: 'key-b' }
      })
    })

    it('rotates the key for models that share the endpoint being saved', async () => {
      const vm = await mountWithStorage()
      vm.openAiBaseUrl = 'https://provider-a.example.com/v1'
      vm.openAiApiKey = 'old-key'
      vm.openAiModelId = 'model-a'
      await vm.handleSave('openai')

      vm.openAiApiKey = 'new-key'
      vm.openAiModelId = 'model-a2'
      await vm.handleSave('openai')

      expect(storedConfigs()['model-a'].apiKey).toBe('new-key')
      expect(storedConfigs()['model-a2'].apiKey).toBe('new-key')
    })

    it('pins the shared endpoint to models added before per-model endpoints existed', async () => {
      globals = {
        modelOptions: [
          { id: 'legacy', name: 'legacy-model', checked: true, type: 'custom', apiProvider: 'openai' },
          { id: 'bound', name: 'bound-model', checked: true, type: 'custom', apiProvider: 'openai' },
          { id: 'lite', name: 'lite-model', checked: true, type: 'custom', apiProvider: 'litellm' }
        ],
        openAiBaseUrl: 'https://shared.example.com/v1',
        openAiModelInfo: { apiFormat: 'responses' }
      }
      secrets.set('openAiApiKey', 'shared-key')
      secrets.set('openAiModelConfigs', JSON.stringify({ 'bound-model': { baseUrl: 'https://bound.example.com/v1', apiKey: 'bound-key' } }))

      await mountWithStorage()

      expect(storedConfigs()).toEqual({
        'legacy-model': { baseUrl: 'https://shared.example.com/v1', apiKey: 'shared-key', apiFormat: 'responses' },
        'bound-model': { baseUrl: 'https://bound.example.com/v1', apiKey: 'bound-key' }
      })
    })

    it('pins Chat Completions to legacy models when no API format was saved', async () => {
      globals = {
        modelOptions: [{ id: 'legacy', name: 'legacy-model', checked: true, type: 'custom', apiProvider: 'openai' }],
        openAiBaseUrl: 'https://shared.example.com/v1'
      }
      secrets.set('openAiApiKey', 'shared-key')

      await mountWithStorage()

      expect(storedConfigs()).toEqual({
        'legacy-model': { baseUrl: 'https://shared.example.com/v1', apiKey: 'shared-key', apiFormat: 'chat-completions' }
      })
    })

    it('binds the endpoint that was in the form when saving started', async () => {
      const vm = await mountWithStorage()
      vm.openAiBaseUrl = 'https://provider-a.example.com/v1'
      vm.openAiApiKey = 'key-a'
      vm.openAiApiFormat = 'responses'
      vm.openAiModelId = 'model-a'

      const saving = vm.handleSave('openai')
      vm.openAiBaseUrl = 'https://edited.example.com/v1'
      vm.openAiApiKey = 'edited-key'
      vm.openAiApiFormat = 'chat-completions'
      await saving

      expect(storedConfigs()).toEqual({
        'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a', apiFormat: 'responses' }
      })
      expect(updateGlobalState).toHaveBeenCalledWith('openAiBaseUrl', 'https://provider-a.example.com/v1')
      expect(storeSecret).toHaveBeenCalledWith('openAiApiKey', 'key-a')
      expect(updateGlobalState).toHaveBeenCalledWith('openAiModelInfo', { apiFormat: 'responses' })
    })

    it('does not lose a new binding when a removal overlaps with it', async () => {
      globals = { modelOptions: [{ id: 'model-a', name: 'model-a', checked: true, type: 'custom', apiProvider: 'openai' }] }
      secrets.set(
        'openAiModelConfigs',
        JSON.stringify({ 'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a', apiFormat: 'chat-completions' } })
      )
      const vm = await mountWithStorage()

      // Hold the removal's write so the add would read a stale map without serialization.
      let releaseRemoval: () => void = () => {}
      let held = false
      ;(storeSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string, value?: string) => {
        if (key === 'openAiModelConfigs' && !held) {
          held = true
          await new Promise<void>((resolve) => {
            releaseRemoval = resolve
          })
        }
        if (value) secrets.set(key, value)
        else secrets.delete(key)
      })

      vm.removeModel(vm.modelOptions.find((m: any) => m.name === 'model-a'))
      vm.openAiBaseUrl = 'https://provider-b.example.com/v1'
      vm.openAiApiKey = 'key-b'
      vm.openAiModelId = 'model-b'
      const saving = vm.handleSave('openai')
      await vi.waitFor(() => expect(held).toBe(true))
      releaseRemoval()
      await saving
      await flushPromises()

      expect(storedConfigs()).toEqual({
        'model-b': { baseUrl: 'https://provider-b.example.com/v1', apiKey: 'key-b', apiFormat: 'chat-completions' }
      })
    })

    it('retries the legacy pinning before replacing the shared endpoint', async () => {
      globals = {
        modelOptions: [{ id: 'legacy', name: 'legacy-model', checked: true, type: 'custom', apiProvider: 'openai' }],
        openAiBaseUrl: 'https://shared.example.com/v1'
      }
      secrets.set('openAiApiKey', 'shared-key')
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => globals[key] ?? null)
      ;(getSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => secrets.get(key))
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { models: [], llmGatewayAddr: 'https://api.example.com', key: 'k' } })
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string, value: unknown) => {
        globals[key] = value
      })
      // The pinning write on mount fails once.
      let failNext = true
      ;(storeSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string, value?: string) => {
        if (key === 'openAiModelConfigs' && failNext) {
          failNext = false
          throw new Error('storage unavailable')
        }
        if (value) secrets.set(key, value)
        else secrets.delete(key)
      })
      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()
      const vm = wrapper.vm as any
      expect(secrets.has('openAiModelConfigs')).toBe(false)

      vm.openAiBaseUrl = 'https://provider-b.example.com/v1'
      vm.openAiApiKey = 'key-b'
      vm.openAiModelId = 'model-b'
      await vm.handleSave('openai')

      expect(storedConfigs()).toEqual({
        'legacy-model': { baseUrl: 'https://shared.example.com/v1', apiKey: 'shared-key', apiFormat: 'chat-completions' },
        'model-b': { baseUrl: 'https://provider-b.example.com/v1', apiKey: 'key-b', apiFormat: 'chat-completions' }
      })
      expect(globals.openAiBaseUrl).toBe('https://provider-b.example.com/v1')
    })

    it('keeps the shared endpoint and does not add the model while legacy pinning fails', async () => {
      globals = {
        modelOptions: [{ id: 'legacy', name: 'legacy-model', checked: true, type: 'custom', apiProvider: 'openai' }],
        openAiBaseUrl: 'https://shared.example.com/v1'
      }
      secrets.set('openAiApiKey', 'shared-key')
      ;(getGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => globals[key] ?? null)
      ;(getSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => secrets.get(key))
      ;(getUser as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { models: [], llmGatewayAddr: 'https://api.example.com', key: 'k' } })
      // Every pinning write fails, on mount and on save.
      ;(storeSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'openAiModelConfigs') throw new Error('storage unavailable')
      })
      wrapper = createWrapper()
      await nextTick()
      await waitForMountedAsync()
      const vm = wrapper.vm as any
      vi.mocked(updateGlobalState).mockClear()
      vi.mocked(storeSecret).mockClear()
      vi.mocked(notification.error).mockClear()
      vm.openAiBaseUrl = 'https://provider-b.example.com/v1'
      vm.openAiApiKey = 'key-b'
      vm.openAiModelId = 'model-b'

      await vm.handleSave('openai')

      expect(updateGlobalState).not.toHaveBeenCalledWith('openAiBaseUrl', expect.anything())
      expect(storeSecret).not.toHaveBeenCalledWith('openAiApiKey', expect.anything())
      expect(notification.error).toHaveBeenCalledWith({ message: 'Error', description: 'Failed to save OpenAI configuration' })
      expect(vm.modelOptions.some((m: any) => m.name === 'model-b')).toBe(false)
      expect(notification.success).not.toHaveBeenCalled()
    })

    it('keeps the binding and the model when the model removal cannot be saved', async () => {
      globals = { modelOptions: [{ id: 'model-a', name: 'model-a', checked: true, type: 'custom', apiProvider: 'openai' }] }
      secrets.set('openAiModelConfigs', JSON.stringify({ 'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a' } }))
      const vm = await mountWithStorage()
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('storage unavailable'))

      await vm.removeModel(vm.modelOptions.find((m: any) => m.name === 'model-a'))
      await flushPromises()

      expect(storedConfigs()).toEqual({ 'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a' } })
      expect(vm.modelOptions.some((m: any) => m.name === 'model-a')).toBe(true)
    })

    it('does not write model endpoints when no legacy OpenAI model exists', async () => {
      globals = { modelOptions: [], openAiBaseUrl: 'https://shared.example.com/v1' }
      secrets.set('openAiApiKey', 'shared-key')

      await mountWithStorage()

      expect(storeSecret).not.toHaveBeenCalledWith('openAiModelConfigs', expect.anything())
    })

    it('drops the bound endpoint when the model is removed', async () => {
      globals = { modelOptions: [{ id: 'model-a', name: 'model-a', checked: true, type: 'custom', apiProvider: 'openai' }] }
      secrets.set('openAiModelConfigs', JSON.stringify({ 'model-a': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a' } }))
      const vm = await mountWithStorage()

      vm.removeModel(vm.modelOptions.find((m: any) => m.name === 'model-a'))
      await flushPromises()

      expect(secrets.has('openAiModelConfigs')).toBe(false)
      expect(storeSecret).toHaveBeenCalledWith('openAiModelConfigs', undefined)
    })

    it('still removes the model when its endpoint cannot be cleaned up', async () => {
      globals = { modelOptions: [{ id: 'model-a', name: 'model-a', checked: true, type: 'custom', apiProvider: 'openai' }] }
      const vm = await mountWithStorage()
      ;(getSecret as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('storage unavailable'))

      vm.removeModel(vm.modelOptions.find((m: any) => m.name === 'model-a'))
      await flushPromises()

      expect(vm.modelOptions.some((m: any) => m.name === 'model-a')).toBe(false)
    })

    it('reports a failure to persist the model endpoint', async () => {
      const vm = await mountWithStorage()
      ;(storeSecret as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === 'openAiModelConfigs') throw new Error('storage unavailable')
      })
      vm.openAiBaseUrl = 'https://provider-a.example.com/v1'
      vm.openAiApiKey = 'key-a'
      vm.openAiModelId = 'model-a'

      await vm.handleSave('openai')

      expect(notification.error).toHaveBeenCalledWith({ message: 'Error', description: 'Failed to save OpenAI configuration' })
      // The model is not added without its endpoint binding.
      expect(vm.modelOptions.some((m: any) => m.name === 'model-a')).toBe(false)
      expect(notification.success).not.toHaveBeenCalled()
    })

    it('validates the endpoint in the form rather than one already bound to the model', async () => {
      const vm = await mountWithStorage()
      ;(getAllExtensionState as ReturnType<typeof vi.fn>).mockResolvedValue({
        apiConfiguration: { openAiModelConfigs: { 'model-a': { baseUrl: 'https://old.example.com/v1', apiKey: 'old-key' } } }
      })
      vm.openAiBaseUrl = 'https://new.example.com/v1'
      vm.openAiApiKey = 'new-key'
      vm.openAiModelId = 'model-a'

      await vm.handleCheck('openai')

      expect(mockWindowApi.validateApiKey).toHaveBeenCalledWith(
        expect.objectContaining({ openAiBaseUrl: 'https://new.example.com/v1', openAiApiKey: 'new-key', openAiModelConfigs: {} })
      )
    })

    it('adds the same model ID once per endpoint under different display names', async () => {
      const vm = await mountWithStorage()
      vm.openAiBaseUrl = 'https://provider-a.example.com/v1'
      vm.openAiApiKey = 'key-a'
      vm.openAiModelId = 'shared-model'
      await vm.handleSave('openai')

      vm.openAiBaseUrl = 'https://provider-b.example.com/v1'
      vm.openAiApiKey = 'key-b'
      vm.openAiModelId = 'shared-model'
      vm.openAiDisplayName = '  shared-model-b  '
      await vm.handleSave('openai')

      expect(storedConfigs()).toEqual({
        'shared-model': { baseUrl: 'https://provider-a.example.com/v1', apiKey: 'key-a', apiFormat: 'chat-completions' },
        'shared-model-b': { baseUrl: 'https://provider-b.example.com/v1', apiKey: 'key-b', apiFormat: 'chat-completions', modelId: 'shared-model' }
      })
      expect(vm.modelOptions.filter((m: any) => m.apiProvider === 'openai').map((m: any) => ({ id: m.id, name: m.name }))).toEqual([
        { id: 'shared-model', name: 'shared-model' },
        { id: 'shared-model-b', name: 'shared-model-b' }
      ])
      // The display name is cleared so the next model is not added under it by accident.
      expect(vm.openAiDisplayName).toBe('')
    })

    it('binds LiteLLM models to their own endpoint and display name', async () => {
      const vm = await mountWithStorage()
      vm.liteLlmBaseUrl = 'http://127.0.0.1:8091/v1'
      vm.liteLlmApiKey = 'key-a'
      vm.liteLlmModelId = 'claude-opus-5-5'
      await vm.handleSave('litellm')

      vm.liteLlmBaseUrl = 'http://127.0.0.1:8092/v1'
      vm.liteLlmApiKey = 'key-b'
      vm.liteLlmModelId = 'claude-opus-5-5'
      vm.liteLlmDisplayName = 'opus-b'
      await vm.handleSave('litellm')

      expect(JSON.parse(secrets.get('liteLlmModelConfigs') || '{}')).toEqual({
        'claude-opus-5-5': { baseUrl: 'http://127.0.0.1:8091/v1', apiKey: 'key-a' },
        'opus-b': { baseUrl: 'http://127.0.0.1:8092/v1', apiKey: 'key-b', modelId: 'claude-opus-5-5' }
      })
      expect(vm.modelOptions.some((m: any) => m.name === 'opus-b' && m.apiProvider === 'litellm')).toBe(true)
      expect(vm.liteLlmDisplayName).toBe('')
    })

    it('binds Anthropic models to their own endpoint and display name', async () => {
      const vm = await mountWithStorage()
      vm.anthropicApiKey = 'key-a'
      vm.anthropicModelId = 'claude-opus-5-5'
      await vm.handleSave('anthropic')

      vm.anthropicBaseUrl = 'https://gateway.example.com'
      vm.anthropicApiKey = 'key-b'
      vm.anthropicModelId = 'claude-opus-5-5'
      vm.anthropicDisplayName = 'opus-gateway'
      await vm.handleSave('anthropic')

      expect(JSON.parse(secrets.get('anthropicModelConfigs') || '{}')).toEqual({
        'claude-opus-5-5': { baseUrl: '', apiKey: 'key-a' },
        'opus-gateway': { baseUrl: 'https://gateway.example.com', apiKey: 'key-b', modelId: 'claude-opus-5-5' }
      })
      expect(vm.anthropicDisplayName).toBe('')
    })

    it('pins the shared LiteLLM and Anthropic endpoints to models added before per-model endpoints existed', async () => {
      globals = {
        modelOptions: [
          { id: 'lite-legacy', name: 'lite-legacy', checked: true, type: 'custom', apiProvider: 'litellm' },
          { id: 'claude-legacy', name: 'claude-legacy', checked: true, type: 'custom', apiProvider: 'anthropic' }
        ],
        liteLlmBaseUrl: 'http://127.0.0.1:4000'
      }
      secrets.set('liteLlmApiKey', 'lite-key')
      secrets.set('anthropicApiKey', 'claude-key')

      await mountWithStorage()

      expect(JSON.parse(secrets.get('liteLlmModelConfigs') || '{}')).toEqual({
        'lite-legacy': { baseUrl: 'http://127.0.0.1:4000', apiKey: 'lite-key' }
      })
      // An empty Anthropic base URL means the official endpoint.
      expect(JSON.parse(secrets.get('anthropicModelConfigs') || '{}')).toEqual({
        'claude-legacy': { baseUrl: '', apiKey: 'claude-key' }
      })
    })

    it('does not pin legacy models to an incomplete shared endpoint', async () => {
      globals = {
        modelOptions: [
          { id: 'lite-legacy', name: 'lite-legacy', checked: true, type: 'custom', apiProvider: 'litellm' },
          { id: 'claude-legacy', name: 'claude-legacy', checked: true, type: 'custom', apiProvider: 'anthropic' }
        ],
        anthropicBaseUrl: 'https://gateway.example.com'
      }
      secrets.set('liteLlmApiKey', 'lite-key')

      await mountWithStorage()

      expect(storeSecret).not.toHaveBeenCalledWith('liteLlmModelConfigs', expect.anything())
      expect(storeSecret).not.toHaveBeenCalledWith('anthropicModelConfigs', expect.anything())
    })

    it('shows the bound model ID when the selected model is a display name', async () => {
      globals = {
        modelOptions: [],
        openAiModelId: 'gpt-b',
        liteLlmModelId: 'opus-b',
        anthropicModelId: 'claude-plain'
      }
      secrets.set('openAiModelConfigs', JSON.stringify({ 'gpt-b': { baseUrl: 'https://b.example.com/v1', apiKey: 'k', modelId: 'gpt-real' } }))
      secrets.set(
        'liteLlmModelConfigs',
        JSON.stringify({ 'opus-b': { baseUrl: 'http://127.0.0.1:8092/v1', apiKey: 'k', modelId: 'claude-opus-5-5' } })
      )

      const vm = await mountWithStorage()

      expect(vm.openAiModelId).toBe('gpt-real')
      expect(vm.liteLlmModelId).toBe('claude-opus-5-5')
      expect(vm.anthropicModelId).toBe('claude-plain')
    })

    it('drops the bound LiteLLM endpoint when the model is removed', async () => {
      globals = { modelOptions: [{ id: 'opus-b', name: 'opus-b', checked: true, type: 'custom', apiProvider: 'litellm' }] }
      secrets.set(
        'liteLlmModelConfigs',
        JSON.stringify({ 'opus-b': { baseUrl: 'http://127.0.0.1:8092/v1', apiKey: 'k', modelId: 'claude-opus-5-5' } })
      )
      const vm = await mountWithStorage()

      vm.removeModel(vm.modelOptions.find((m: any) => m.name === 'opus-b'))
      await flushPromises()

      expect(secrets.has('liteLlmModelConfigs')).toBe(false)
    })

    it('does not touch endpoint bindings when removing a model from another provider', async () => {
      globals = { modelOptions: [{ id: 'deepseek-chat', name: 'deepseek-chat', checked: true, type: 'custom', apiProvider: 'deepseek' }] }
      const vm = await mountWithStorage()
      vi.mocked(getSecret).mockClear()

      vm.removeModel(vm.modelOptions.find((m: any) => m.name === 'deepseek-chat'))
      await flushPromises()

      expect(vm.modelOptions.some((m: any) => m.name === 'deepseek-chat')).toBe(false)
      expect(getSecret).not.toHaveBeenCalled()
    })

    it.each([
      ['litellm', 'liteLlmBaseUrl', 'Failed to save LiteLLM configuration'],
      ['anthropic', 'anthropicBaseUrl', 'user.saveAnthropicConfigFailed']
    ])('does not add a %s model when its shared endpoint cannot be saved', async (provider, baseUrlKey, description) => {
      const vm = await mountWithStorage()
      ;(updateGlobalState as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
        if (key === baseUrlKey) throw new Error('storage unavailable')
      })
      vi.mocked(notification.error).mockClear()
      if (provider === 'litellm') {
        vm.liteLlmBaseUrl = 'http://127.0.0.1:8091/v1'
        vm.liteLlmApiKey = 'key-a'
        vm.liteLlmModelId = 'model-a'
      } else {
        vm.anthropicApiKey = 'key-a'
        vm.anthropicModelId = 'model-a'
      }

      await vm.handleSave(provider)

      expect(notification.error).toHaveBeenCalledWith({ message: 'Error', description })
      expect(vm.modelOptions.some((m: any) => m.name === 'model-a')).toBe(false)
      expect(notification.success).not.toHaveBeenCalled()
    })

    it.each([
      ['litellm', 'liteLlmModelConfigs'],
      ['anthropic', 'anthropicModelConfigs']
    ])('validates the %s endpoint in the form rather than one already bound to the model', async (provider, configsKey) => {
      const vm = await mountWithStorage()
      ;(getAllExtensionState as ReturnType<typeof vi.fn>).mockResolvedValue({
        apiConfiguration: { [configsKey]: { 'model-a': { baseUrl: 'https://old.example.com', apiKey: 'old-key' } } }
      })
      vm.liteLlmBaseUrl = 'https://new.example.com'
      vm.liteLlmApiKey = 'new-key'
      vm.liteLlmModelId = 'model-a'
      vm.anthropicApiKey = 'new-key'
      vm.anthropicModelId = 'model-a'

      await vm.handleCheck(provider)

      expect(mockWindowApi.validateApiKey).toHaveBeenCalledWith(expect.objectContaining({ apiProvider: provider, [configsKey]: {} }))
    })

    it('updates the display name from each provider form', async () => {
      const vm = await mountWithStorage()
      vm.addModelSwitch = true
      await nextTick()
      const inputs = wrapper
        .findAllComponents('.a-input')
        .filter((input) => (input as VueWrapper<any>).props().placeholder === 'user.modelDisplayNamePh')
      expect(inputs).toHaveLength(3)

      await inputs[0].find('input').setValue('lite-name')
      await inputs[1].find('input').setValue('openai-name')
      await inputs[2].find('input').setValue('anthropic-name')

      expect(vm.liteLlmDisplayName).toBe('lite-name')
      expect(vm.openAiDisplayName).toBe('openai-name')
      expect(vm.anthropicDisplayName).toBe('anthropic-name')
    })
  })
})
