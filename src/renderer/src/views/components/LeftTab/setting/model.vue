<template>
  <div>
    <div class="section-header">
      <h3>{{ $t('user.modelNames') }}</h3>
      <p class="model-limits-hint">{{ $t('user.modelLimitsHint') }}</p>
    </div>
    <a-card
      class="settings-section model-names-card"
      :bordered="false"
    >
      <div class="model-list">
        <div
          v-for="model in modelOptions"
          :key="model.id"
          class="model-item"
          :class="{ 'locked-model-item': isLockedModel(model.name) }"
        >
          <div class="model-item-row">
            <a-checkbox
              v-model:checked="model.checked"
              @change="handleModelChange(model)"
            >
              <span class="model-label">
                <LockOutlined
                  v-if="isLockedModel(model.name)"
                  class="locked-model-icon"
                />
                <ModelLogo
                  :model-name="model.name"
                  :api-provider="model.apiProvider"
                />
                <img
                  v-if="model.name.endsWith('-Thinking')"
                  src="@/assets/icons/thinking.svg"
                  alt="Thinking"
                  class="thinking-icon"
                />
                {{ model.name.replace(/-Thinking$/, '') }}
              </span>
            </a-checkbox>
            <span class="model-item-actions">
              <a-button
                v-if="canEditModelLimits(model)"
                type="text"
                class="configure-button"
                :title="$t('user.modelLimits')"
                @click="toggleModelLimits(model)"
              >
                <SettingOutlined />
              </a-button>
              <a-button
                v-if="model.checked && model.type === 'custom' && !enterpriseConfigLocked"
                type="text"
                class="remove-button"
                @click="removeModel(model)"
              >
                <span class="remove-icon">×</span>
              </a-button>
            </span>
          </div>
          <div
            v-if="editingModelId === model.id"
            class="model-limits-editor"
          >
            <div class="model-limits-fields">
              <a-form-item
                :label="$t('user.contextWindow')"
                :label-col="{ span: 24 }"
                :wrapper-col="{ span: 24 }"
              >
                <a-input-number
                  v-model:value="editingContextWindow"
                  :min="1"
                  :step="1000"
                  :placeholder="$t('user.contextWindowPh')"
                />
              </a-form-item>
              <a-form-item
                :label="$t('user.maxOutputTokens')"
                :label-col="{ span: 24 }"
                :wrapper-col="{ span: 24 }"
              >
                <a-input-number
                  v-model:value="editingMaxTokens"
                  :min="1"
                  :step="1000"
                  :placeholder="$t('user.maxOutputTokensPh')"
                />
              </a-form-item>
            </div>
            <p class="setting-description-no-padding">
              {{ $t('user.modelLimitsDescribe') }}
            </p>
            <div class="model-limits-actions">
              <a-button
                size="small"
                @click="saveModelLimits(model)"
              >
                {{ $t('common.save') }}
              </a-button>
              <a-button
                size="small"
                @click="cancelModelLimits"
              >
                {{ $t('common.cancel') }}
              </a-button>
            </div>
          </div>
        </div>
      </div>
    </a-card>
    <div>
      <div class="add-model-switch">
        <span class="switch-label">{{ $t('user.addModel') }}</span>
        <a-switch
          v-model:checked="addModelSwitch"
          :disabled="enterpriseConfigLocked"
        />
      </div>
      <div v-if="addModelSwitch">
        <div class="section-header">
          <h3>{{ $t('user.apiConfiguration') }}</h3>
        </div>

        <!-- LiteLLM Configuration -->
        <a-card
          class="settings-section"
          :bordered="false"
        >
          <div class="api-provider-header">
            <h4>LiteLLM</h4>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.liteLlmBaseUrl')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="liteLlmBaseUrl"
                :placeholder="$t('user.liteLlmBaseUrlPh')"
              />
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.liteLlmApiKey')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input-password
                v-model:value="liteLlmApiKey"
                :placeholder="$t('user.liteLlmApiKeyPh')"
                @focus="keyAtFocus = liteLlmApiKey"
                @blur="refreshModelsForKey('litellm')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.liteLlmApiKeyDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.modelDisplayName')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="liteLlmDisplayName"
                :placeholder="$t('user.modelDisplayNamePh')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.modelDisplayNameDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.model')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <div class="model-input-container">
                <a-auto-complete
                  v-model:value="liteLlmModelId"
                  :options="liteLlmModels.map((m) => ({ value: m }))"
                  :filter-option="true"
                  size="small"
                  class="model-input"
                />
                <div class="button-group">
                  <a-button
                    class="fetch-btn"
                    size="small"
                    :loading="fetchLoadingLiteLLM"
                    @click="() => handleFetchModels('litellm')"
                  >
                    {{ $t('user.fetchModels') }}
                  </a-button>
                  <a-button
                    class="check-btn"
                    size="small"
                    :loading="checkLoadingLiteLLM"
                    @click="() => handleCheck('litellm')"
                  >
                    {{ $t('user.check') }}
                  </a-button>
                  <a-button
                    class="save-btn"
                    size="small"
                    :disabled="enterpriseConfigLocked"
                    @click="() => handleSave('litellm')"
                  >
                    {{ $t('common.save') }}
                  </a-button>
                </div>
              </div>
            </a-form-item>
          </div>
        </a-card>

        <!-- OpenAI Compatible Configuration -->
        <a-card
          class="settings-section"
          :bordered="false"
        >
          <div class="api-provider-header">
            <h4>OpenAI Compatible & Responses</h4>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.openAiBaseUrl')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="openAiBaseUrl"
                :placeholder="$t('user.openAiBaseUrlPh')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.openAiBaseUrlDescribe') }}
              </p>
              <p
                v-if="openAiBaseUrl"
                class="setting-description-no-padding url-preview"
              >
                {{ $t('user.openAiBaseUrlPreview') }}: {{ openAiUrlPreview }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.openAiApiFormat')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-select
                v-model:value="openAiApiFormat"
                @change="saveOpenAiConfig"
              >
                <a-select-option value="chat-completions"> Chat Completions </a-select-option>
                <a-select-option value="responses"> Responses </a-select-option>
              </a-select>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.openAiApiKey')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input-password
                v-model:value="openAiApiKey"
                :placeholder="$t('user.openAiApiKeyPh')"
                @focus="keyAtFocus = openAiApiKey"
                @blur="refreshModelsForKey('openai')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.openAiApiKeyDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.modelDisplayName')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="openAiDisplayName"
                :placeholder="$t('user.modelDisplayNamePh')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.modelDisplayNameDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.model')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <div class="model-input-container">
                <a-auto-complete
                  v-model:value="openAiModelId"
                  :options="openAiModels.map((m) => ({ value: m }))"
                  :filter-option="true"
                  size="small"
                  class="model-input"
                />
                <div class="button-group">
                  <a-button
                    class="fetch-btn"
                    size="small"
                    :loading="fetchLoadingOpenAI"
                    @click="() => handleFetchModels('openai')"
                  >
                    {{ $t('user.fetchModels') }}
                  </a-button>
                  <a-button
                    class="check-btn"
                    size="small"
                    :loading="checkLoadingOpenAI"
                    @click="() => handleCheck('openai')"
                  >
                    {{ $t('user.check') }}
                  </a-button>
                  <a-button
                    class="save-btn"
                    size="small"
                    :disabled="enterpriseConfigLocked"
                    @click="() => handleSave('openai')"
                  >
                    {{ $t('common.save') }}
                  </a-button>
                </div>
              </div>
            </a-form-item>
          </div>
        </a-card>

        <!-- Amazon Bedrock Configuration -->
        <a-card
          class="settings-section"
          :bordered="false"
        >
          <div class="api-provider-header">
            <h4>Amazon Bedrock</h4>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.awsAccessKey')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="awsAccessKey"
                :placeholder="$t('user.awsAccessKeyPh')"
              />
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.awsSecretKey')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="awsSecretKey"
                :placeholder="$t('user.awsSecretKeyPh')"
              />
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.awsSessionToken')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="awsSessionToken"
                :placeholder="$t('user.awsSessionTokenPh')"
              />
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.awsRegion')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-select
                v-model:value="awsRegion"
                size="small"
                :options="awsRegionOptions"
                :placeholder="$t('user.awsRegionPh')"
                show-search
              />
            </a-form-item>
          </div>

          <p class="setting-description-no-padding">
            {{ $t('user.apiProviderDescribe') }}
          </p>

          <div class="setting-item">
            <!-- AWS VPC Endpoint Checkbox -->
            <a-checkbox v-model:checked="awsEndpointSelected">
              {{ $t('user.awsEndpointSelected') }}
            </a-checkbox>

            <!-- AWS VPC Endpoint Input -->
            <template v-if="awsEndpointSelected">
              <a-input
                v-model:value="awsBedrockEndpoint"
                type="url"
                :placeholder="$t('user.awsBedrockEndpointPh')"
              />
            </template>
          </div>

          <div class="setting-item">
            <!-- Cross Region Inference Checkbox -->
            <a-checkbox v-model:checked="awsUseCrossRegionInference">
              {{ $t('user.awsUseCrossRegionInference') }}
            </a-checkbox>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.model')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <div class="model-input-container">
                <a-auto-complete
                  v-model:value="awsModelId"
                  size="small"
                  class="model-input"
                  :filter-option="true"
                  :options="bedrockModels.map((m) => ({ value: m }))"
                />
                <div class="button-group">
                  <a-button
                    class="fetch-btn"
                    size="small"
                    :loading="fetchLoadingBedrock"
                    @click="() => handleFetchModels('bedrock')"
                  >
                    {{ $t('user.fetchModels') }}
                  </a-button>
                  <a-button
                    class="check-btn"
                    size="small"
                    :loading="checkLoadingBedrock"
                    @click="() => handleCheck('bedrock')"
                  >
                    {{ $t('user.check') }}
                  </a-button>
                  <a-button
                    class="save-btn"
                    size="small"
                    :disabled="enterpriseConfigLocked"
                    @click="() => handleSave('bedrock')"
                  >
                    {{ $t('common.save') }}
                  </a-button>
                </div>
              </div>
            </a-form-item>
          </div>
        </a-card>

        <!-- DeepSeek Configuration -->
        <a-card
          class="settings-section"
          :bordered="false"
        >
          <div class="api-provider-header">
            <h4>DeepSeek</h4>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.deepSeekApiKey')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input-password
                v-model:value="deepSeekApiKey"
                :placeholder="$t('user.deepSeekApiKeyPh')"
                @focus="keyAtFocus = deepSeekApiKey"
                @blur="refreshModelsForKey('deepseek')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.deepSeekApiKeyDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.model')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <div class="model-input-container">
                <a-auto-complete
                  v-model:value="deepSeekModelId"
                  size="small"
                  :filter-option="true"
                  class="model-input"
                  :options="deepSeekModels.map((m) => ({ value: m }))"
                />
                <div class="button-group">
                  <a-button
                    class="fetch-btn"
                    size="small"
                    :loading="fetchLoadingDeepSeek"
                    @click="() => handleFetchModels('deepseek')"
                  >
                    {{ $t('user.fetchModels') }}
                  </a-button>
                  <a-button
                    class="check-btn"
                    size="small"
                    :loading="checkLoadingDeepSeek"
                    @click="() => handleCheck('deepseek')"
                  >
                    {{ $t('user.check') }}
                  </a-button>
                  <a-button
                    class="save-btn"
                    size="small"
                    :disabled="enterpriseConfigLocked"
                    @click="() => handleSave('deepseek')"
                  >
                    {{ $t('common.save') }}
                  </a-button>
                </div>
              </div>
            </a-form-item>
          </div>
        </a-card>

        <!-- Anthropic Configuration -->
        <a-card
          class="settings-section"
          :bordered="false"
        >
          <div class="api-provider-header">
            <h4>Anthropic</h4>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.anthropicBaseUrl')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="anthropicBaseUrl"
                :placeholder="$t('user.anthropicBaseUrlPh')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.anthropicBaseUrlDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.anthropicApiKey')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input-password
                v-model:value="anthropicApiKey"
                :placeholder="$t('user.anthropicApiKeyPh')"
                @focus="keyAtFocus = anthropicApiKey"
                @blur="refreshModelsForKey('anthropic')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.anthropicApiKeyDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.modelDisplayName')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="anthropicDisplayName"
                :placeholder="$t('user.modelDisplayNamePh')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.modelDisplayNameDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.model')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <div class="model-input-container">
                <a-auto-complete
                  v-model:value="anthropicModelId"
                  :filter-option="true"
                  size="small"
                  class="model-input"
                  :options="anthropicModels.map((m) => ({ value: m }))"
                />
                <div class="button-group">
                  <a-button
                    class="fetch-btn"
                    size="small"
                    :loading="fetchLoadingAnthropic"
                    @click="() => handleFetchModels('anthropic')"
                  >
                    {{ $t('user.fetchModels') }}
                  </a-button>
                  <a-button
                    class="check-btn"
                    size="small"
                    :loading="checkLoadingAnthropic"
                    @click="() => handleCheck('anthropic')"
                  >
                    {{ $t('user.check') }}
                  </a-button>
                  <a-button
                    class="save-btn"
                    size="small"
                    :disabled="enterpriseConfigLocked"
                    @click="() => handleSave('anthropic')"
                  >
                    {{ $t('common.save') }}
                  </a-button>
                </div>
              </div>
            </a-form-item>
          </div>
        </a-card>

        <!-- Ollama Configuration -->
        <a-card
          class="settings-section"
          :bordered="false"
        >
          <div class="api-provider-header">
            <h4>Ollama</h4>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.ollamaBaseUrl')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <a-input
                v-model:value="ollamaBaseUrl"
                :placeholder="$t('user.ollamaBaseUrlPh')"
              />
              <p class="setting-description-no-padding">
                {{ $t('user.ollamaBaseUrlDescribe') }}
              </p>
            </a-form-item>
          </div>

          <div class="setting-item">
            <a-form-item
              :label="$t('user.model')"
              :label-col="{ span: 24 }"
              :wrapper-col="{ span: 24 }"
            >
              <div class="model-input-container">
                <a-auto-complete
                  v-model:value="ollamaModelId"
                  :options="ollamaModels.map((m) => ({ value: m }))"
                  :filter-option="true"
                  size="small"
                  class="model-input"
                />
                <div class="button-group">
                  <a-button
                    class="fetch-btn"
                    size="small"
                    :loading="fetchLoadingOllama"
                    @click="() => handleFetchModels('ollama')"
                  >
                    {{ $t('user.fetchModels') }}
                  </a-button>
                  <a-button
                    class="check-btn"
                    size="small"
                    :loading="checkLoadingOllama"
                    @click="() => handleCheck('ollama')"
                  >
                    {{ $t('user.check') }}
                  </a-button>
                  <a-button
                    class="save-btn"
                    size="small"
                    :disabled="enterpriseConfigLocked"
                    @click="() => handleSave('ollama')"
                  >
                    {{ $t('common.save') }}
                  </a-button>
                </div>
              </div>
            </a-form-item>
          </div>

          <div
            v-if="ollamaModelDetails.length > 0"
            class="setting-item local-model-details"
          >
            <div class="local-model-details-title">{{ $t('user.ollamaInstalledModels') }}</div>
            <div
              v-for="detail in ollamaModelDetails"
              :key="detail.name"
              class="local-model-detail-row"
            >
              <span class="local-model-name">{{ detail.name }}</span>
              <span class="local-model-meta">{{ formatLocalModelMeta(detail) }}</span>
              <span
                v-if="detail.loadedBytes !== undefined"
                class="local-model-loaded"
                >{{ $t('user.ollamaModelLoaded', { size: formatBytes(detail.loadedBytes) }) }}</span
              >
            </div>
          </div>
        </a-card>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { message, notification } from 'ant-design-vue'
import { LockOutlined, SettingOutlined } from '@ant-design/icons-vue'
import { updateGlobalState, getGlobalState, getSecret, storeSecret, getAllExtensionState } from '@renderer/agent/storage/state'
import { sanitizeSecret } from '@renderer/agent/storage/sanitize-secret'
import { parseModelEndpointConfigs, type OpenAiApiFormat, type OpenAiModelConfig } from '@renderer/agent/storage/shared'
import type { SecretKey } from '@renderer/agent/storage/state-keys'
import type { LocalModelDetail } from '@shared/api'
import eventBus from '@/utils/eventBus'
import ModelLogo from '@views/components/AiTab/components/ModelLogo.vue'
import i18n from '@/locales'
import { getUser } from '@api/user/user'
import {
  isEnterpriseDeployEnabled,
  isServerManagedModelType,
  normalizeModelNames,
  normalizeProvider,
  normalizeUserModelOptions,
  syncEnterpriseStateFromUserData,
  useModelConfiguration,
  type ModelOption
} from '@views/components/AiTab/composables/useModelConfiguration'

const logger = createRendererLogger('settings.model')

interface EnterpriseModelConfig {
  modelName: string
  provider: string
}

const { t } = i18n.global
const modelOptions = ref<ModelOption[]>([])
const lockedModelNames = ref<Set<string>>(new Set())
const enterpriseConfigLocked = ref(false)

const ENTERPRISE_MODEL_ID_PREFIX = 'enterprise:'

// Providers whose models can each be bound to their own endpoint and display name.
type EndpointProvider = 'openai' | 'litellm' | 'anthropic'

const MODEL_ENDPOINT_SECRET_KEYS: Record<EndpointProvider, SecretKey> = {
  openai: 'openAiModelConfigs',
  litellm: 'liteLlmModelConfigs',
  anthropic: 'anthropicModelConfigs'
}

const SAVE_ENDPOINT_FAILED_KEYS: Record<EndpointProvider, string> = {
  openai: 'user.saveOpenAiConfigFailed',
  litellm: 'user.saveLiteLlmConfigFailed',
  anthropic: 'user.saveAnthropicConfigFailed'
}

const isEndpointProvider = (provider: string | undefined): provider is EndpointProvider => Boolean(provider && provider in MODEL_ENDPOINT_SECRET_KEYS)

const isLockedModel = (name: string): boolean => lockedModelNames.value.has(name)
const isEnterpriseModelOption = (option: Pick<ModelOption, 'id'> | undefined): boolean => Boolean(option?.id?.startsWith(ENTERPRISE_MODEL_ID_PREFIX))
const canEditModelLimits = (model: ModelOption): boolean =>
  enterpriseConfigLocked.value ? isEnterpriseModelOption(model) : !isLockedModel(model.name)

const awsRegionOptions = ref([
  { value: 'us-east-1', label: 'us-east-1' },
  { value: 'us-east-2', label: 'us-east-2' },
  { value: 'us-west-2', label: 'us-west-2' },
  { value: 'ap-south-1', label: 'ap-south-1' },
  { value: 'ap-northeast-1', label: 'ap-northeast-1' },
  { value: 'ap-northeast-2', label: 'ap-northeast-2' },
  { value: 'ap-northeast-3', label: 'ap-northeast-3' },
  { value: 'ap-southeast-1', label: 'ap-southeast-1' },
  { value: 'ap-southeast-2', label: 'ap-southeast-2' },
  { value: 'ca-central-1', label: 'ca-central-1' },
  { value: 'eu-central-1', label: 'eu-central-1' },
  { value: 'eu-central-2', label: 'eu-central-2' },
  { value: 'eu-west-1', label: 'eu-west-1' },
  { value: 'eu-west-2', label: 'eu-west-2' },
  { value: 'eu-west-3', label: 'eu-west-3' },
  { value: 'eu-north-1', label: 'eu-north-1' },
  { value: 'sa-east-1', label: 'sa-east-1' },
  { value: 'us-gov-east-1', label: 'us-gov-east-1' },
  { value: 'us-gov-west-1', label: 'us-gov-west-1' }
])

const awsModelId = ref('')
const deepSeekModelId = ref('')
const awsAccessKey = ref('')
const awsSecretKey = ref('')
const awsSessionToken = ref('')
const awsRegion = ref('us-east-1')
const awsUseCrossRegionInference = ref(false)
const awsEndpointSelected = ref(false)
const awsBedrockEndpoint = ref('')
const liteLlmBaseUrl = ref('')
const liteLlmApiKey = ref('')
const liteLlmModelId = ref('')
const liteLlmDisplayName = ref('')
const deepSeekApiKey = ref('')
const anthropicBaseUrl = ref('')
const anthropicApiKey = ref('')
const anthropicModelId = ref('')
const anthropicDisplayName = ref('')
const openAiBaseUrl = ref('https://api.openai.com/v1')
const openAiApiKey = ref('')
const openAiModelId = ref('')
const openAiDisplayName = ref('')
// Optional name a model is listed under, so one model ID can be added once per endpoint.
const displayNames: Record<EndpointProvider, Ref<string>> = {
  openai: openAiDisplayName,
  litellm: liteLlmDisplayName,
  anthropic: anthropicDisplayName
}
const openAiApiFormat = ref<'chat-completions' | 'responses'>('chat-completions')
const ollamaBaseUrl = ref('http://localhost:11434')
const ollamaModelId = ref('')
const checkLoadingLiteLLM = ref(false)
const checkLoadingBedrock = ref(false)
const checkLoadingDeepSeek = ref(false)
const checkLoadingAnthropic = ref(false)
const checkLoadingOpenAI = ref(false)
const checkLoadingOllama = ref(false)
const fetchLoadingLiteLLM = ref(false)
const fetchLoadingOpenAI = ref(false)
const fetchLoadingOllama = ref(false)
const fetchLoadingAnthropic = ref(false)
const fetchLoadingDeepSeek = ref(false)
const fetchLoadingBedrock = ref(false)
const liteLlmModels = ref<string[]>([])
const openAiModels = ref<string[]>([])
const ollamaModels = ref<string[]>([])
const ollamaModelDetails = ref<LocalModelDetail[]>([])
const anthropicModels = ref<string[]>([])
const deepSeekModels = ref<string[]>([])
const bedrockModels = ref<string[]>([])
const addModelSwitch = ref(false)
const editingModelId = ref<string | null>(null)
const editingContextWindow = ref<number | undefined>(undefined)
const editingMaxTokens = ref<number | undefined>(undefined)

// Computed URL preview for OpenAI base URL
// Mirrors backend normalizeBaseUrl logic: auto-add /v1 unless URL has '#' or already contains /v1
const openAiUrlPreview = computed(() => {
  const url = openAiBaseUrl.value.trim()
  if (!url) return ''

  let baseUrl: string
  if (url.endsWith('#')) {
    // '#' = skip /v1 prefix
    baseUrl = url.slice(0, -1)
  } else {
    // Check if URL already has /v1 path segment
    let hasV1 = false
    try {
      const parsed = new URL(url)
      const segments = parsed.pathname.split('/').filter(Boolean)
      hasV1 = segments.includes('v1')
    } catch {
      hasV1 = false
    }
    if (hasV1) {
      baseUrl = url
    } else {
      const sep = url.endsWith('/') ? '' : '/'
      baseUrl = `${url}${sep}v1`
    }
  }

  const apiPath = openAiApiFormat.value === 'responses' ? 'responses' : 'chat/completions'
  const separator = baseUrl.endsWith('/') ? '' : '/'
  return `${baseUrl}${separator}${apiPath}`
})

const normalizeEnterpriseModelConfigs = (configs: unknown): EnterpriseModelConfig[] => {
  if (!Array.isArray(configs)) return []

  return configs
    .map((item) => {
      const config = item as Record<string, unknown>
      const modelName = String(config?.modelName || '').trim()
      const provider = normalizeProvider(config?.provider)
      if (!modelName || !provider) {
        return null
      }
      return { modelName, provider }
    })
    .filter((config): config is EnterpriseModelConfig => Boolean(config))
}

const getEnterpriseModelNameByProvider = (configs: EnterpriseModelConfig[], provider: string): string => {
  return configs.find((config) => config.provider === provider)?.modelName || ''
}

// Load saved configuration
const loadSavedConfig = async () => {
  try {
    const enterpriseModelConfigs = normalizeEnterpriseModelConfigs(await getGlobalState('enterpriseModelConfigs'))
    const deployEnterpriseEnabled = isEnterpriseDeployEnabled()
    const sharedApiModelId = ((await getGlobalState('apiModelId')) as string) || ''

    // Load API related configuration
    // apiProvider.value = ((await getGlobalState('apiProvider')) as string) || 'litellm'
    // AWS information
    awsModelId.value = getEnterpriseModelNameByProvider(enterpriseModelConfigs, 'bedrock') || sharedApiModelId
    awsRegion.value = ((await getGlobalState('awsRegion')) as string) || ''
    awsUseCrossRegionInference.value = ((await getGlobalState('awsUseCrossRegionInference')) as boolean) || false
    awsBedrockEndpoint.value = ((await getGlobalState('awsBedrockEndpoint')) as string) || ''
    awsAccessKey.value = (await getSecret('awsAccessKey')) || ''
    awsSecretKey.value = (await getSecret('awsSecretKey')) || ''
    awsSessionToken.value = (await getSecret('awsSessionToken')) || ''
    // OpenAI information
    liteLlmBaseUrl.value = ((await getGlobalState('liteLlmBaseUrl')) as string) || ''
    liteLlmApiKey.value = (await getSecret('liteLlmApiKey')) || ''
    liteLlmModelId.value = ((await getGlobalState('liteLlmModelId')) as string) || getEnterpriseModelNameByProvider(enterpriseModelConfigs, 'litellm')
    deepSeekModelId.value = getEnterpriseModelNameByProvider(enterpriseModelConfigs, 'deepseek') || sharedApiModelId
    deepSeekApiKey.value = (await getSecret('deepSeekApiKey')) || ''
    // Anthropic information
    anthropicBaseUrl.value = ((await getGlobalState('anthropicBaseUrl')) as string) || ''
    anthropicApiKey.value = (await getSecret('anthropicApiKey')) || ''
    anthropicModelId.value =
      ((await getGlobalState('anthropicModelId')) as string) || getEnterpriseModelNameByProvider(enterpriseModelConfigs, 'anthropic')
    openAiBaseUrl.value = ((await getGlobalState('openAiBaseUrl')) as string) || 'https://api.openai.com/v1'
    openAiApiKey.value = (await getSecret('openAiApiKey')) || ''
    openAiModelId.value = ((await getGlobalState('openAiModelId')) as string) || getEnterpriseModelNameByProvider(enterpriseModelConfigs, 'openai')
    const savedModelInfo = (await getGlobalState('openAiModelInfo')) as Record<string, unknown> | undefined
    if (savedModelInfo?.apiFormat) {
      openAiApiFormat.value = savedModelInfo.apiFormat as 'chat-completions' | 'responses'
    }
    awsEndpointSelected.value = ((await getGlobalState('awsEndpointSelected')) as boolean) || false
    // Ollama information
    ollamaBaseUrl.value = ((await getGlobalState('ollamaBaseUrl')) as string) || 'http://localhost:11434'
    ollamaModelId.value = ((await getGlobalState('ollamaModelId')) as string) || getEnterpriseModelNameByProvider(enterpriseModelConfigs, 'ollama')
    enterpriseConfigLocked.value = deployEnterpriseEnabled && enterpriseModelConfigs.length > 0
    if (enterpriseConfigLocked.value) {
      addModelSwitch.value = false
    }
    await bindLegacyModels('openai')
    await bindLegacyModels('litellm')
    await bindLegacyModels('anthropic')
    // The selected model may be a display name; show the model ID it is bound to.
    openAiModelId.value = await resolveBoundModelId('openai', openAiModelId.value)
    liteLlmModelId.value = await resolveBoundModelId('litellm', liteLlmModelId.value)
    anthropicModelId.value = await resolveBoundModelId('anthropic', anthropicModelId.value)
  } catch (error) {
    logger.error('Failed to load config', { error: error })
    notification.error({
      message: 'Error',
      description: 'Failed to load saved configuration'
    })
  }
}

// Save configuration for different providers
const saveBedrockConfig = async () => {
  try {
    await updateGlobalState('awsRegion', awsRegion.value)
    await updateGlobalState('awsUseCrossRegionInference', awsUseCrossRegionInference.value)
    await updateGlobalState('awsBedrockEndpoint', awsBedrockEndpoint.value)
    await updateGlobalState('awsEndpointSelected', awsEndpointSelected.value)
    await storeSecret('awsAccessKey', awsAccessKey.value)
    await storeSecret('awsSecretKey', awsSecretKey.value)
    await storeSecret('awsSessionToken', awsSessionToken.value)
  } catch (error) {
    logger.error('Failed to save Bedrock config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveBedrockConfigFailed')
    })
  }
}

const saveLiteLlmConfig = async (): Promise<boolean> => {
  // Read the form once so edits made while saving cannot mix into this write.
  const form = readEndpointForm('litellm')
  try {
    // Legacy models still depend on the shared endpoint; pin it to them before it is replaced.
    await bindLegacyModels('litellm')
    await updateGlobalState('liteLlmBaseUrl', form.baseUrl)
    await storeSecret('liteLlmApiKey', form.apiKey)
    return true
  } catch (error) {
    logger.error('Failed to save LiteLLM config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveLiteLlmConfigFailed')
    })
    return false
  }
}

const saveDeepSeekConfig = async () => {
  try {
    await storeSecret('deepSeekApiKey', deepSeekApiKey.value)
  } catch (error) {
    logger.error('Failed to save DeepSeek config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveDeepSeekConfigFailed')
    })
  }
}

const saveAnthropicConfig = async (): Promise<boolean> => {
  // Read the form once so edits made while saving cannot mix into this write.
  const form = readEndpointForm('anthropic')
  try {
    // Legacy models still depend on the shared endpoint; pin it to them before it is replaced.
    await bindLegacyModels('anthropic')
    await updateGlobalState('anthropicBaseUrl', form.baseUrl)
    await storeSecret('anthropicApiKey', form.apiKey)
    return true
  } catch (error) {
    logger.error('Failed to save Anthropic config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveAnthropicConfigFailed')
    })
    return false
  }
}

const readOpenAiForm = (): OpenAiModelConfig => ({
  baseUrl: openAiBaseUrl.value,
  apiKey: openAiApiKey.value,
  apiFormat: openAiApiFormat.value
})

const readEndpointForm = (provider: EndpointProvider): OpenAiModelConfig => {
  switch (provider) {
    case 'openai':
      return readOpenAiForm()
    case 'litellm':
      return { baseUrl: liteLlmBaseUrl.value, apiKey: liteLlmApiKey.value }
    case 'anthropic':
      return { baseUrl: anthropicBaseUrl.value, apiKey: anthropicApiKey.value }
  }
}

// Returns false when the shared settings were not saved.
const saveOpenAiConfig = async (): Promise<boolean> => {
  // Read the form once so edits made while saving cannot mix into this write.
  const form = readOpenAiForm()
  try {
    // Legacy models still depend on the shared endpoint; pin it to them before it is replaced.
    await bindLegacyModels('openai')
    await updateGlobalState('openAiBaseUrl', form.baseUrl)
    await storeSecret('openAiApiKey', form.apiKey)
    await updateGlobalState('openAiModelInfo', { apiFormat: form.apiFormat })
    return true
  } catch (error) {
    logger.error('Failed to save OpenAI config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveOpenAiConfigFailed')
    })
    return false
  }
}

// Returns false when the shared settings were not saved.
const saveSharedEndpoint = (provider: EndpointProvider): Promise<boolean> => {
  switch (provider) {
    case 'openai':
      return saveOpenAiConfig()
    case 'litellm':
      return saveLiteLlmConfig()
    case 'anthropic':
      return saveAnthropicConfig()
  }
}

const loadModelEndpointConfigs = async (provider: EndpointProvider): Promise<Record<string, OpenAiModelConfig>> => {
  return parseModelEndpointConfigs(await getSecret(MODEL_ENDPOINT_SECRET_KEYS[provider]))
}

const saveModelEndpointConfigs = async (provider: EndpointProvider, configs: Record<string, OpenAiModelConfig>) => {
  await storeSecret(MODEL_ENDPOINT_SECRET_KEYS[provider], Object.keys(configs).length > 0 ? JSON.stringify(configs) : undefined)
}

let modelEndpointConfigsQueue: Promise<void> = Promise.resolve()

// Serialize each read-modify-write of the bindings so overlapping updates cannot
// overwrite each other. `update` returns whether it changed the map.
const updateModelEndpointConfigs = (provider: EndpointProvider, update: (configs: Record<string, OpenAiModelConfig>) => boolean): Promise<void> => {
  const run = modelEndpointConfigsQueue.then(async () => {
    const configs = await loadModelEndpointConfigs(provider)
    if (!update(configs)) return
    await saveModelEndpointConfigs(provider, configs)
  })
  modelEndpointConfigsQueue = run.catch(() => undefined)
  return run
}

// The shared endpoint saved for a provider, or undefined when it is incomplete.
const loadSharedEndpoint = async (provider: EndpointProvider): Promise<OpenAiModelConfig | undefined> => {
  switch (provider) {
    case 'openai': {
      const baseUrl = (await getGlobalState('openAiBaseUrl')) as string | undefined
      const apiKey = await getSecret('openAiApiKey')
      if (!baseUrl || !apiKey) return undefined
      const modelInfo = (await getGlobalState('openAiModelInfo')) as { apiFormat?: OpenAiApiFormat } | undefined
      // Without a saved format these models used Chat Completions; keep that explicit.
      return { baseUrl, apiKey, apiFormat: modelInfo?.apiFormat ?? 'chat-completions' }
    }
    case 'litellm': {
      const baseUrl = (await getGlobalState('liteLlmBaseUrl')) as string | undefined
      const apiKey = await getSecret('liteLlmApiKey')
      return baseUrl && apiKey ? { baseUrl, apiKey } : undefined
    }
    case 'anthropic': {
      const apiKey = await getSecret('anthropicApiKey')
      if (!apiKey) return undefined
      // The base URL is optional; an empty one means the official endpoint.
      const baseUrl = ((await getGlobalState('anthropicBaseUrl')) as string | undefined) || ''
      return { baseUrl, apiKey }
    }
  }
}

// Models added before per-model endpoints existed all use the shared endpoint.
// Pin it to them so saving a different endpoint later does not break them.
const bindLegacyModels = async (provider: EndpointProvider) => {
  const sharedEndpoint = await loadSharedEndpoint(provider)
  if (!sharedEndpoint) return

  await updateModelEndpointConfigs(provider, (configs) => {
    const legacyModels = modelOptions.value.filter((model) => model.apiProvider === provider && model.type === 'custom' && !configs[model.name])
    if (legacyModels.length === 0) return false
    for (const model of legacyModels) {
      configs[model.name] = { ...sharedEndpoint }
    }
    return true
  })
}

// Bind the endpoint captured from the form to the model being added. modelId is
// stored only when the model was added under a different display name.
// Returns false when the binding could not be saved.
const bindModelEndpoint = async (provider: EndpointProvider, modelName: string, modelId: string, form: OpenAiModelConfig): Promise<boolean> => {
  try {
    await updateModelEndpointConfigs(provider, (configs) => {
      // A re-entered key for an already used endpoint is a key rotation for that provider.
      for (const config of Object.values(configs)) {
        if (config.baseUrl === form.baseUrl) {
          config.apiKey = form.apiKey
        }
      }
      configs[modelName] = modelId === modelName ? { ...form } : { ...form, modelId }
      return true
    })
    return true
  } catch (error) {
    logger.error('Failed to save model endpoint', { error: error, provider })
    notification.error({
      message: t('user.error'),
      description: t(SAVE_ENDPOINT_FAILED_KEYS[provider])
    })
    return false
  }
}

const removeModelEndpoint = async (provider: EndpointProvider, modelName: string) => {
  try {
    await updateModelEndpointConfigs(provider, (configs) => {
      if (!configs[modelName]) return false
      delete configs[modelName]
      return true
    })
  } catch (error) {
    logger.error('Failed to remove model endpoint', { error: error, provider })
  }
}

// The saved model may be a display name; return the model ID it is bound to.
const resolveBoundModelId = async (provider: EndpointProvider, modelName: string): Promise<string> => {
  if (!modelName) return modelName
  return (await loadModelEndpointConfigs(provider))[modelName]?.modelId || modelName
}

const saveOllamaConfig = async () => {
  try {
    await updateGlobalState('ollamaBaseUrl', ollamaBaseUrl.value)
    await updateGlobalState('ollamaModelId', ollamaModelId.value)
  } catch (error) {
    logger.error('Failed to save Ollama config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveOllamaConfigFailed')
    })
  }
}

// Load saved configuration when component is mounted
onMounted(async () => {
  await loadModelOptions()
  await loadSavedConfig()
})

// Save configuration before component unmounts
onBeforeUnmount(async () => {})

const isEmptyValue = (value: unknown) => value === undefined || value === ''

const checkModelConfig = async (provider: string) => {
  switch (provider) {
    case 'bedrock':
      if (isEmptyValue(awsModelId.value) || isEmptyValue(awsAccessKey.value) || isEmptyValue(awsSecretKey.value) || isEmptyValue(awsRegion.value)) {
        return false
      }
      break
    case 'litellm':
      if (isEmptyValue(liteLlmBaseUrl.value) || isEmptyValue(liteLlmApiKey.value) || isEmptyValue(liteLlmModelId.value)) {
        return false
      }
      break
    case 'deepseek':
      if (isEmptyValue(deepSeekApiKey.value) || isEmptyValue(deepSeekModelId.value)) {
        return false
      }
      break
    case 'anthropic':
      if (isEmptyValue(anthropicApiKey.value) || isEmptyValue(anthropicModelId.value)) {
        return false
      }
      break
    case 'openai':
      if (isEmptyValue(openAiBaseUrl.value) || isEmptyValue(openAiApiKey.value) || isEmptyValue(openAiModelId.value)) {
        return false
      }
      break
    case 'ollama':
      if (isEmptyValue(ollamaBaseUrl.value) || isEmptyValue(ollamaModelId.value)) {
        return false
      }
      break
  }
  return true
}

const handleCheck = async (provider: string): Promise<void> => {
  const checkModelConfigResult = await checkModelConfig(provider)
  if (!checkModelConfigResult) {
    notification.error({
      message: t('user.checkModelConfigFailMessage'),
      description: t('user.checkModelConfigFailDescription'),
      duration: 3
    })
    return
  }

  // Set corresponding loading state, check parameters
  let checkParam = await getAllExtensionState()
  logger.info('handleCheck getAllExtensionState.apiConfiguration', { event: 'model.check', provider: checkParam?.apiConfiguration?.apiProvider })
  let checkApiConfiguration = checkParam?.apiConfiguration
  let checkOptions = {}

  switch (provider) {
    case 'bedrock':
      checkLoadingBedrock.value = true
      checkOptions = {
        apiProvider: provider,
        apiModelId: awsModelId.value,
        awsAccessKey: awsAccessKey.value,
        awsSecretKey: awsSecretKey.value,
        awsSessionToken: awsSessionToken.value,
        awsUseCrossRegionInference: awsUseCrossRegionInference.value,
        awsBedrockEndpoint: awsBedrockEndpoint.value,
        awsRegion: awsRegion.value
      }
      break
    case 'litellm':
      checkLoadingLiteLLM.value = true
      checkOptions = {
        apiProvider: provider,
        liteLlmBaseUrl: liteLlmBaseUrl.value,
        liteLlmApiKey: liteLlmApiKey.value,
        liteLlmModelId: liteLlmModelId.value,
        // Validate the endpoint in the form, not one already bound to this model name.
        liteLlmModelConfigs: {}
      }
      break
    case 'deepseek':
      checkLoadingDeepSeek.value = true
      checkOptions = {
        apiProvider: provider,
        apiModelId: deepSeekModelId.value,
        deepSeekApiKey: deepSeekApiKey.value
      }
      break
    case 'anthropic':
      checkLoadingAnthropic.value = true
      checkOptions = {
        apiProvider: provider,
        anthropicApiKey: anthropicApiKey.value,
        anthropicBaseUrl: anthropicBaseUrl.value,
        anthropicModelId: anthropicModelId.value,
        // Validate the endpoint in the form, not one already bound to this model name.
        anthropicModelConfigs: {}
      }
      break
    case 'openai':
      checkLoadingOpenAI.value = true
      checkOptions = {
        apiProvider: provider,
        openAiBaseUrl: openAiBaseUrl.value,
        openAiApiKey: openAiApiKey.value,
        openAiModelId: openAiModelId.value,
        openAiModelInfo: { apiFormat: openAiApiFormat.value },
        // Validate the endpoint in the form, not one already bound to this model name.
        openAiModelConfigs: {}
      }
      break
    case 'ollama':
      checkLoadingOllama.value = true
      checkOptions = {
        apiProvider: provider,
        ollamaBaseUrl: ollamaBaseUrl.value,
        ollamaModelId: ollamaModelId.value
      }
      break
  }

  // Override checkApiConfiguration content
  checkApiConfiguration = { ...checkApiConfiguration, ...checkOptions }
  try {
    logger.info('validateApiKey checkApiConfiguration', { event: 'model.validate', provider: checkApiConfiguration?.apiProvider })
    // Ensure correct parameter format is passed
    const result = await (
      window.api as unknown as {
        validateApiKey: (config: unknown) => Promise<{
          isValid: boolean
          error?: string
        }>
      }
    ).validateApiKey(checkApiConfiguration)
    if (result.isValid) {
      notification.success({
        message: t('user.checkSuccessMessage'),
        description: t('user.checkSuccessDescription'),
        duration: 3
      })
    } else {
      notification.error({
        message: t('user.checkFailMessage'),
        description: result.error || t('user.checkFailDescriptionDefault'),
        duration: 3
      })
    }
  } catch (error) {
    notification.error({
      message: t('user.checkFailMessage'),
      description: String(error),
      duration: 3
    })
  } finally {
    // Reset loading state
    checkLoadingBedrock.value = false
    checkLoadingLiteLLM.value = false
    checkLoadingDeepSeek.value = false
    checkLoadingAnthropic.value = false
    checkLoadingOpenAI.value = false
    checkLoadingOllama.value = false
  }
}

const formatBytes = (bytes: number): string => {
  const gigabytes = bytes / 1024 ** 3
  return gigabytes >= 1 ? `${gigabytes.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`
}

// Parameter count, quantization and size on disk, skipping whatever the server did not report.
const formatLocalModelMeta = (detail: LocalModelDetail): string => {
  return [detail.parameterSize, detail.quantization, detail.sizeBytes > 0 ? formatBytes(detail.sizeBytes) : undefined].filter(Boolean).join(' · ')
}

// Credential fields: drop invisible characters as soon as they are typed or pasted,
// so checking, listing models and saving all use the same clean value.
const credentialRefs = [liteLlmApiKey, deepSeekApiKey, anthropicApiKey, openAiApiKey, awsAccessKey, awsSecretKey, awsSessionToken]
credentialRefs.forEach((credential) =>
  watch(credential, (value) => {
    const clean = sanitizeSecret(value ?? '')
    if (clean !== value) credential.value = clean
  })
)

// Value of the API key field when it received focus
const keyAtFocus = ref('')

// After the user changes an API key, list the provider's models with it. A rejected key
// is reported right away with the provider's reason instead of on the first chat request.
const refreshModelsForKey = async (provider: 'litellm' | 'openai' | 'deepseek' | 'anthropic') => {
  const key = { litellm: liteLlmApiKey, openai: openAiApiKey, deepseek: deepSeekApiKey, anthropic: anthropicApiKey }[provider].value
  if (!key || key === keyAtFocus.value) return
  if ((provider === 'litellm' && !liteLlmBaseUrl.value) || (provider === 'openai' && !openAiBaseUrl.value)) return
  await handleFetchModels(provider, true)
}

const handleFetchModels = async (provider: string, quietOnSuccess = false) => {
  let fetchOptions: Record<string, unknown> = {}

  switch (provider) {
    case 'litellm':
      fetchLoadingLiteLLM.value = true
      fetchOptions = {
        apiProvider: provider,
        liteLlmBaseUrl: liteLlmBaseUrl.value,
        liteLlmApiKey: liteLlmApiKey.value,
        liteLlmModelId: liteLlmModelId.value
      }
      break
    case 'openai':
      fetchLoadingOpenAI.value = true
      fetchOptions = {
        apiProvider: provider,
        openAiBaseUrl: openAiBaseUrl.value,
        openAiApiKey: openAiApiKey.value,
        openAiModelId: openAiModelId.value
      }
      break
    case 'ollama':
      fetchLoadingOllama.value = true
      fetchOptions = {
        apiProvider: provider,
        ollamaBaseUrl: ollamaBaseUrl.value,
        ollamaModelId: ollamaModelId.value
      }
      break
    case 'anthropic':
      fetchLoadingAnthropic.value = true
      fetchOptions = {
        apiProvider: provider,
        anthropicApiKey: anthropicApiKey.value,
        anthropicBaseUrl: anthropicBaseUrl.value,
        anthropicModelId: anthropicModelId.value
      }
      break
    case 'deepseek':
      fetchLoadingDeepSeek.value = true
      fetchOptions = {
        apiProvider: provider,
        deepSeekApiKey: deepSeekApiKey.value,
        apiModelId: deepSeekModelId.value
      }
      break
    case 'bedrock':
      fetchLoadingBedrock.value = true
      fetchOptions = {
        apiProvider: provider,
        awsAccessKey: awsAccessKey.value,
        awsSecretKey: awsSecretKey.value,
        awsRegion: awsRegion.value,
        awsModelId: awsModelId.value
      }
      break
  }

  try {
    const result = await (
      window.api as unknown as {
        fetchProviderModels: (config: unknown) => Promise<{ models: string[]; error?: string; details?: LocalModelDetail[] }>
      }
    ).fetchProviderModels(fetchOptions)

    if (result.error) {
      notification.error({
        message: t('user.fetchModelsFailMessage'),
        description: result.error,
        duration: 3
      })
    } else {
      if (provider === 'litellm') liteLlmModels.value = result.models
      else if (provider === 'openai') openAiModels.value = result.models
      else if (provider === 'ollama') {
        ollamaModels.value = result.models
        ollamaModelDetails.value = result.details ?? []
      } else if (provider === 'anthropic') anthropicModels.value = result.models
      else if (provider === 'deepseek') deepSeekModels.value = result.models
      else if (provider === 'bedrock') bedrockModels.value = result.models
      if (!quietOnSuccess) {
        message.success(t('user.fetchModelsSuccessMessage', { count: result.models.length }), 3)
      }
    }
  } catch (error) {
    notification.error({
      message: t('user.fetchModelsFailMessage'),
      description: String(error),
      duration: 3
    })
  } finally {
    fetchLoadingLiteLLM.value = false
    fetchLoadingOpenAI.value = false
    fetchLoadingOllama.value = false
    fetchLoadingAnthropic.value = false
    fetchLoadingDeepSeek.value = false
    fetchLoadingBedrock.value = false
  }
}

// Add model management methods
const handleModelChange = (model) => {
  const index = modelOptions.value.findIndex((m) => m.id === model.id)
  if (index !== -1) {
    modelOptions.value[index].checked = model.checked
    saveModelOptions()
  }
}

const toggleModelLimits = async (model: ModelOption): Promise<void> => {
  if (!canEditModelLimits(model)) return
  if (editingModelId.value === model.id) {
    cancelModelLimits()
    return
  }
  const limits = enterpriseConfigLocked.value ? normalizeStoredModelLimits(await getGlobalState('modelLimits'))[model.name] : model
  editingContextWindow.value = limits?.contextWindow
  editingMaxTokens.value = limits?.maxTokens
  editingModelId.value = model.id
}

const cancelModelLimits = (): void => {
  editingModelId.value = null
  editingContextWindow.value = undefined
  editingMaxTokens.value = undefined
}

const normalizeEditableLimit = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined
  const limit = Number(value)
  return Number.isSafeInteger(limit) && limit > 0 ? limit : undefined
}

const normalizeStoredModelLimits = (value: unknown): Record<string, { contextWindow?: number; maxTokens?: number }> => {
  if (!value || typeof value !== 'object') return {}

  const limitsByModel: Record<string, { contextWindow?: number; maxTokens?: number }> = {}
  for (const [modelName, rawLimits] of Object.entries(value as Record<string, unknown>)) {
    if (!rawLimits || typeof rawLimits !== 'object') continue
    const limits = rawLimits as Record<string, unknown>
    const contextWindow = normalizeEditableLimit(limits.contextWindow)
    const maxTokens = normalizeEditableLimit(limits.maxTokens)
    if (contextWindow || maxTokens) {
      limitsByModel[modelName] = {
        ...(contextWindow ? { contextWindow } : {}),
        ...(maxTokens ? { maxTokens } : {})
      }
    }
  }
  return limitsByModel
}

const saveModelLimits = async (model: ModelOption): Promise<void> => {
  if (!canEditModelLimits(model)) return
  const contextWindow = normalizeEditableLimit(editingContextWindow.value)
  const maxTokens = normalizeEditableLimit(editingMaxTokens.value)
  const previousLimits = { contextWindow: model.contextWindow, maxTokens: model.maxTokens }
  model.contextWindow = contextWindow
  model.maxTokens = maxTokens
  if (!(await saveModelOptions(enterpriseConfigLocked.value ? model : undefined))) {
    Object.assign(model, previousLimits)
    return
  }
  cancelModelLimits()
}

const removeModel = async (model) => {
  if (enterpriseConfigLocked.value) {
    return
  }

  if (model.type === 'custom') {
    const index = modelOptions.value.findIndex((m) => m.id === model.id)
    if (index !== -1) {
      modelOptions.value.splice(index, 1)
      // Keep the endpoint binding until the removal is persisted.
      if (!(await saveModelOptions())) {
        modelOptions.value.splice(index, 0, model)
        return
      }
      if (isEndpointProvider(model.apiProvider)) {
        void removeModelEndpoint(model.apiProvider, model.name)
      }
    }
  }
}

const saveModelOptions = async (enterpriseModel?: ModelOption) => {
  try {
    if (enterpriseModel) {
      const { name, contextWindow, maxTokens } = enterpriseModel
      const savedLimits = normalizeStoredModelLimits(await getGlobalState('modelLimits'))
      delete savedLimits[name]
      await updateGlobalState('modelLimits', contextWindow || maxTokens ? { ...savedLimits, [name]: { contextWindow, maxTokens } } : savedLimits)
      return true
    }

    // Create a simple serializable object array
    const serializableModelOptions = modelOptions.value.map((model) => ({
      id: model.id,
      name: model.name,
      checked: Boolean(model.checked),
      type: model.type || 'standard',
      apiProvider: model.apiProvider || 'default',
      ...(model.contextWindow ? { contextWindow: model.contextWindow } : {}),
      ...(model.maxTokens ? { maxTokens: model.maxTokens } : {})
    }))
    const modelLimits = Object.fromEntries(
      modelOptions.value
        .map((model) => {
          const contextWindow = normalizeEditableLimit(model.contextWindow)
          const maxTokens = normalizeEditableLimit(model.maxTokens)
          if (!contextWindow && !maxTokens) return null
          return [
            model.name,
            {
              ...(contextWindow ? { contextWindow } : {}),
              ...(maxTokens ? { maxTokens } : {})
            }
          ] as const
        })
        .filter((entry): entry is readonly [string, { contextWindow?: number; maxTokens?: number }] => Boolean(entry))
    )

    await updateGlobalState('modelOptions', serializableModelOptions)
    if (!enterpriseConfigLocked.value) await updateGlobalState('modelLimits', modelLimits)
    eventBus.emit('SettingModelOptionsChanged')
    return true
  } catch (error) {
    logger.error('Failed to save model options', { error: error })
    notification.error({
      message: 'Error',
      description: 'Failed to save model options'
    })
    return false
  }
}

// Sort model list: built-in models first, user-defined models last
const sortModelOptions = () => {
  modelOptions.value.sort((a, b) => {
    const aIsThinking = a.name.endsWith('-Thinking')
    const bIsThinking = b.name.endsWith('-Thinking')

    if (aIsThinking && !bIsThinking) return -1
    if (!aIsThinking && bIsThinking) return 1

    // First sort by ownership: server-managed models first, user-defined models last
    const aIsServerManaged = isServerManagedModelType(a.type)
    const bIsServerManaged = isServerManagedModelType(b.type)
    if (aIsServerManaged && !bIsServerManaged) return -1
    if (!aIsServerManaged && bIsServerManaged) return 1

    // If types are the same, sort by name alphabetically
    return a.name.localeCompare(b.name)
  })
}

const loadCachedModelOptions = async (customOnly = false): Promise<boolean> => {
  const [rawSavedModelOptions, cachedLockedModelNames, rawPersistedModelLimits] = await Promise.all([
    getGlobalState('modelOptions'),
    getGlobalState('defaultLockedModelNames'),
    getGlobalState('modelLimits')
  ])
  const savedModelOptions = rawSavedModelOptions || []
  if (!Array.isArray(savedModelOptions) || savedModelOptions.length === 0) {
    return false
  }

  const persistedModelLimits = normalizeStoredModelLimits(rawPersistedModelLimits)
  lockedModelNames.value = new Set(Array.isArray(cachedLockedModelNames) ? cachedLockedModelNames.map((name) => String(name)) : [])

  modelOptions.value = savedModelOptions
    .filter((option) => !customOnly || !isServerManagedModelType(option.type))
    .map((option) => ({
      id: option.id || '',
      name: option.name || '',
      checked: Boolean(option.checked),
      type: option.type || (customOnly ? 'custom' : 'standard'),
      apiProvider: option.apiProvider || 'default',
      ...(persistedModelLimits[option.name]?.contextWindow || option.contextWindow
        ? { contextWindow: persistedModelLimits[option.name]?.contextWindow || option.contextWindow }
        : {}),
      ...(persistedModelLimits[option.name]?.maxTokens || option.maxTokens
        ? { maxTokens: persistedModelLimits[option.name]?.maxTokens || option.maxTokens }
        : {})
    }))
  sortModelOptions()
  return true
}

const loadModelOptions = async () => {
  try {
    const isSkippedLogin = localStorage.getItem('login-skipped') === 'true'

    // Skip loading built-in models if user skipped login
    if (isSkippedLogin) {
      await loadCachedModelOptions(true)
      await saveModelOptions()
      return
    }

    if (!isEnterpriseDeployEnabled()) {
      await syncEnterpriseStateFromUserData({}, { reloadPlugins: true })
    }

    if (await loadCachedModelOptions()) {
      return
    }

    await useModelConfiguration().initModelOptions()
    if (await loadCachedModelOptions()) {
      return
    }

    let defaultModelOptions: ModelOption[] = []
    let subscriptionModelsList: string[] = []
    let enterpriseModelConfigs: EnterpriseModelConfig[] = []
    let enterprisePluginActive = false
    await getUser({}).then(async (res) => {
      const userData = res?.data || {}
      await syncEnterpriseStateFromUserData(userData, { reloadPlugins: true })
      enterpriseModelConfigs = normalizeEnterpriseModelConfigs(userData.enterpriseModelConfigs)
      enterprisePluginActive =
        isEnterpriseDeployEnabled() && enterpriseModelConfigs.length > 0 && Boolean(await getGlobalState('enterpriseModelPluginActive'))
      defaultModelOptions = enterprisePluginActive ? [] : normalizeUserModelOptions(userData.models)
      subscriptionModelsList = enterprisePluginActive ? [] : normalizeModelNames(userData.subscriptionModels || [])
      await updateGlobalState('defaultBaseUrl', userData.llmGatewayAddr)
      await storeSecret('defaultApiKey', userData.key)
    })

    const availableSet = new Set(defaultModelOptions.map((model) => model.name))
    const allKnownSet = new Set([...availableSet, ...subscriptionModelsList])
    const enterpriseModelNames = new Set(enterpriseModelConfigs.map((config) => config.modelName))
    lockedModelNames.value = new Set(enterprisePluginActive ? [] : subscriptionModelsList.filter((m) => !availableSet.has(m)))
    await updateGlobalState('defaultLockedModelNames', Array.from(lockedModelNames.value))

    const savedModelOptions = (await getGlobalState('modelOptions')) || []
    if (savedModelOptions && Array.isArray(savedModelOptions)) {
      if (enterprisePluginActive) {
        modelOptions.value = savedModelOptions
          .filter((option) => isEnterpriseModelOption(option))
          .map((option) => ({
            id: option.id || '',
            name: option.name || '',
            checked: Boolean(option.checked),
            type: option.type || 'standard',
            apiProvider: option.apiProvider || 'default',
            ...(option.contextWindow ? { contextWindow: option.contextWindow } : {}),
            ...(option.maxTokens ? { maxTokens: option.maxTokens } : {})
          }))
        sortModelOptions()
        await saveModelOptions()
        return
      }

      const filteredOptions = savedModelOptions.filter((option) => {
        if (!isServerManagedModelType(option.type)) return true
        if (isEnterpriseModelOption(option)) return true
        if (enterprisePluginActive) {
          return !enterpriseModelNames.has(option.name)
        }
        return allKnownSet.has(option.name)
      })

      defaultModelOptions.forEach((defaultModel) => {
        const name = defaultModel.name
        const exists = filteredOptions.some((option) => option.name === name)
        if (!exists) {
          filteredOptions.push({
            id: defaultModel.id || name,
            name,
            checked: true,
            type: defaultModel.type || 'standard',
            apiProvider: defaultModel.apiProvider || 'default',
            ...(defaultModel.contextWindow ? { contextWindow: defaultModel.contextWindow } : {}),
            ...(defaultModel.maxTokens ? { maxTokens: defaultModel.maxTokens } : {})
          })
        }
      })

      if (!enterprisePluginActive) {
        lockedModelNames.value.forEach((name) => {
          const exists = filteredOptions.some((option) => option.name === name)
          if (!exists) {
            filteredOptions.push({
              id: name,
              name: name,
              checked: true,
              type: 'standard',
              apiProvider: 'default'
            })
          }
        })
      }

      modelOptions.value = filteredOptions.map((option) => ({
        id: option.id || '',
        name: option.name || '',
        checked: Boolean(option.checked),
        type: option.type || 'standard',
        apiProvider: option.apiProvider || 'default',
        ...(option.contextWindow ? { contextWindow: option.contextWindow } : {}),
        ...(option.maxTokens ? { maxTokens: option.maxTokens } : {})
      }))

      sortModelOptions()
    }
    await saveModelOptions()
  } catch (error) {
    logger.error('Failed to load model options', { error: error })
  }
}

// Handle saving new model
const handleSave = async (provider) => {
  if (enterpriseConfigLocked.value) {
    return
  }

  let modelId = ''
  let modelName = ''

  switch (provider) {
    case 'bedrock':
      modelId = awsModelId.value
      modelName = awsModelId.value
      break
    case 'litellm':
      modelId = liteLlmModelId.value
      modelName = liteLlmDisplayName.value.trim() || liteLlmModelId.value
      break
    case 'deepseek':
      modelId = deepSeekModelId.value
      modelName = deepSeekModelId.value
      break
    case 'anthropic':
      modelId = anthropicModelId.value
      modelName = anthropicDisplayName.value.trim() || anthropicModelId.value
      break
    case 'openai':
      modelId = openAiModelId.value
      modelName = openAiDisplayName.value.trim() || openAiModelId.value
      break
    case 'ollama':
      modelId = ollamaModelId.value
      modelName = ollamaModelId.value
      break
  }

  // Check if model ID or name is empty
  if (!modelId || !modelName) {
    notification.error({
      message: t('user.checkModelConfigFailMessage'),
      description: t('user.checkModelConfigFailDescription'),
      duration: 3
    })
    return
  }
  // Check if a model with the same name already exists
  const existingModel = modelOptions.value.find((model) => model.name === modelName)
  if (existingModel) {
    notification.error({
      message: 'Error',
      // Providers with per-model endpoints can add the same model again under another display name.
      description: t(isEndpointProvider(provider) ? 'user.addModelExistUseDisplayName' : 'user.addModelExistError'),
      duration: 3
    })
    return
  }

  // Save corresponding configuration based on provider
  switch (provider) {
    case 'bedrock':
      await saveBedrockConfig()
      break
    case 'deepseek':
      await saveDeepSeekConfig()
      break
    case 'litellm':
    case 'anthropic':
    case 'openai': {
      // Snapshot the form before the first await; the shared save reads the same values synchronously.
      const form = readEndpointForm(provider)
      // Do not add a model while legacy models are unpinned or its endpoint binding was not saved.
      if (!(await saveSharedEndpoint(provider))) return
      if (!(await bindModelEndpoint(provider, modelName, modelId, form))) return
      displayNames[provider].value = ''
      break
    }
    case 'ollama':
      await saveOllamaConfig()
      break
  }

  // Add new model. The name is the unique key; the model ID may repeat under different names.
  const newModel = {
    id: modelName,
    name: modelName,
    checked: true,
    type: 'custom',
    apiProvider: provider
  }

  modelOptions.value.push(newModel)

  // Re-sort model list, ensuring built-in models first, user-defined models last
  sortModelOptions()

  await saveModelOptions()

  notification.success({
    message: 'Success',
    description: t('user.addModelSuccess'),
    duration: 3
  })
}
</script>

<style lang="less" scoped>
.settings-section {
  background-color: transparent;
  margin-left: 20px;

  :deep(.ant-card-body) {
    padding: 16px;
  }
}

.theme-light .model-names-card {
  box-shadow: none !important;
}

.section-header {
  margin: 30px 16px 16px 28px;

  h3 {
    font-size: var(--font-size-xl);
    font-weight: bold;
    line-height: 1.3;
    margin: 0;
    color: var(--text-color);
  }
}

.model-limits-hint {
  margin: 6px 0 0;
  color: var(--text-color-tertiary);
  font-size: var(--font-size-xs);
  font-weight: normal;
}

.setting-item {
  margin-bottom: 8px;

  &:last-child {
    margin-bottom: 0;
  }
}

.setting-description {
  margin-top: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color);
  padding-left: 22px;
}

.local-model-details {
  .local-model-details-title {
    margin-bottom: 4px;
    color: var(--text-color-secondary);
    font-size: var(--font-size-xs);
  }

  .local-model-detail-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 0;
    font-size: var(--font-size-xs);
  }

  .local-model-name {
    color: var(--text-color);
  }

  .local-model-meta,
  .local-model-loaded {
    color: var(--text-color-secondary);
  }

  .local-model-loaded {
    margin-left: auto;
  }
}

.setting-description-no-padding {
  margin-top: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color);
}

.url-preview {
  margin-top: 4px;
  word-break: break-all;
  opacity: 0.75;
}

// Unified component styles
:deep(.ant-checkbox-wrapper),
:deep(.ant-form-item-label label),
:deep(.ant-select),
:deep(.ant-input),
:deep(.ant-input-password) {
  color: var(--text-color-secondary);
}

:deep(.ant-checkbox),
:deep(.ant-select-selector),
:deep(.ant-input),
:deep(.ant-input-password) {
  background-color: var(--bg-color-octonary) !important;
  border: 1px solid var(--bg-color-octonary) !important;

  &:hover,
  &:focus {
    border-color: var(--primary-color);
  }

  &::placeholder {
    color: var(--text-color-quaternary) !important;
  }
}

// Password input specific styles
:deep(.ant-input-password) {
  .ant-input {
    background-color: var(--bg-color-octonary) !important;
    color: var(--text-color-secondary);
  }
  .anticon {
    color: var(--text-color-tertiary);
  }

  &:hover .anticon {
    color: var(--text-color-secondary-light);
  }
}

// Add specific styles for select box
:deep(.ant-select) {
  .ant-select-selector {
    background-color: var(--bg-color-octonary) !important;
    border: none;

    .ant-select-selection-placeholder {
      color: var(--text-color-quaternary) !important;
    }
  }

  &.ant-select-focused {
    .ant-select-selector {
      background-color: var(--bg-color-octonary) !important;
      border-color: var(--primary-color) !important;
    }
  }
}

:deep(.ant-checkbox-checked .ant-checkbox-inner) {
  background-color: var(--primary-color) !important;
  border-color: var(--primary-color) !important;
}

// Color of selected items in select box
:deep(.ant-select-selection-item) {
  color: var(--text-color-secondary) !important;
}

.label-container {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
}

.budget-label {
  font-weight: 500;
  display: block;
  margin-right: auto;
  color: var(--text-color-tertiary);
}

.slider-container {
  padding: 8px 0;
  color: var(--text-color-tertiary);

  :deep(.ant-slider) {
    margin: 0;
    // Track styles
    .ant-slider-rail {
      background-color: var(--bg-color-octonary);
    }

    // Styles for selected portion of track
    .ant-slider-track {
      background-color: var(--primary-color);
    }

    // Slider handle styles
    .ant-slider-handle {
      width: 16px;
      height: 16px;
      border: 2px solid var(--vscode-progressBar-background);
      background-color: var(--vscode-foreground);
      box-shadow: var(--box-shadow);

      &:focus {
        box-shadow: 0 0 0 5px var(--vscode-focusBorder);
      }

      &:hover {
        border-color: var(--vscode-progressBar-background);
      }

      &:active {
        box-shadow: 0 0 0 5px var(--vscode-focusBorder);
      }
    }
  }
}

.error-message {
  color: var(--error-color);
  font-size: var(--font-size-xs);
  margin-top: 4px;
}

// Reduce spacing between form items
:deep(.ant-form-item) {
  margin-bottom: 8px; // Reduce bottom margin
}

// Reduce spacing between label and input box
:deep(.ant-form-item-label) {
  padding-bottom: 0; // Remove label bottom padding
  > label {
    height: 24px; // Reduce label height
    line-height: 24px; // Adjust line height to match height
  }
}

:deep(.ant-form-item .ant-form-item-label > label) {
  color: var(--text-color-secondary);
}

.chat-response {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;

  .message {
    width: 100%;
    padding: 8px 12px;
    border-radius: var(--radius-xl);
    font-size: var(--font-size-xs);
    line-height: 1.5;

    &.user {
      align-self: flex-end;
      background-color: var(--text-color-senary); // Light gray background
      color: var(--text-color); // White text
      border: none; // Remove border
      width: 90%; // Parent component's 90% width
      margin-left: auto; // Right align
    }

    &.assistant {
      align-self: flex-start;
      background-color: var(--bg-color-quinary);
      color: var(--text-color);
      border: 1px solid var(--bg-color-quinary);
      width: 100%;
    }
  }
}

.fetch-btn {
  width: 90px;
  background-color: var(--bg-color-octonary) !important;
  color: var(--text-color) !important;
  border: none !important;
  box-shadow: none !important;
  transition: background var(--motion-duration-base) var(--motion-ease);
}

.fetch-btn:hover,
.fetch-btn:focus {
  background-color: var(--bg-color-novenary) !important;
  color: var(--text-color) !important;
}

.check-btn {
  margin-left: 4px;
  width: 90px;
  background-color: var(--bg-color-octonary) !important;
  color: var(--text-color) !important;
  border: none !important;
  box-shadow: none !important;
  transition: background var(--motion-duration-base) var(--motion-ease);
}

.check-btn:hover,
.check-btn:focus {
  background-color: var(--bg-color-novenary) !important;
  color: var(--text-color) !important;
}

/* Model list styles */
.model-header {
  margin-top: 0;
  margin-left: 0;
}

.model-label {
  display: inline-flex;
  align-items: center;
}

.thinking-icon {
  width: 16px;
  height: 16px;
  margin-right: 6px;
  filter: var(--icon-filter, invert(0.25));
  transition: filter var(--motion-duration-base) var(--motion-ease);
}

.model-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.model-item {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  transition: background-color var(--motion-duration-base) var(--motion-ease);
  min-height: 28px;
  box-sizing: border-box;
}

.model-item-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 20px;
}

.model-item-actions {
  display: inline-flex;
  align-items: center;
}

.configure-button {
  padding: 0 4px;
  color: var(--text-color-tertiary);
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  height: 24px;
  width: 24px;
}

.configure-button:hover {
  color: var(--text-color-secondary);
}

.model-limits-editor {
  margin: 8px 0 4px 24px;
  padding: 10px;
  border: 1px solid var(--text-color-quaternary);
  border-radius: var(--radius-md);
  background: var(--bg-color-secondary);
}

.model-limits-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.model-limits-fields :deep(.ant-form-item) {
  margin-bottom: 0;
}

.model-limits-fields :deep(.ant-input-number) {
  width: 100%;
  background-color: var(--input-number-bg) !important;
  border: 1px solid var(--border-color) !important;
  border-radius: var(--radius-md);
  color: var(--text-color) !important;
  transition:
    border-color var(--motion-duration-slow) var(--motion-ease),
    box-shadow var(--motion-duration-slow) var(--motion-ease),
    background-color var(--motion-duration-slow) var(--motion-ease);
}

.model-limits-fields :deep(.ant-input-number:hover),
.model-limits-fields :deep(.ant-input-number:focus),
.model-limits-fields :deep(.ant-input-number-focused) {
  background-color: var(--input-number-hover-bg) !important;
  border-color: var(--primary-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 20%, transparent);
}

.model-limits-fields :deep(.ant-input-number-input) {
  height: 32px;
  padding: 4px 8px;
  background-color: transparent !important;
  color: var(--text-color) !important;
}

.model-limits-fields :deep(.ant-input-number-input::placeholder) {
  color: var(--text-color-quaternary) !important;
}

.model-limits-fields :deep(.ant-input-number-handler-wrap) {
  background-color: var(--input-number-hover-bg) !important;
  border-inline-start: 1px solid var(--border-color);
}

.model-limits-fields :deep(.ant-input-number-handler) {
  border-color: var(--border-color);
  color: var(--text-color-secondary);
}

.model-limits-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 8px;
}

.model-item:hover {
  background-color: var(--text-color-septenary);
}

.locked-model-item {
  opacity: 0.6;
}

.locked-model-icon {
  margin-right: 6px;
  font-size: var(--font-size-xs);
  color: var(--text-color-tertiary);
}

.remove-button {
  padding: 0 8px;
  color: var(--text-color-tertiary);
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  height: 24px;
  width: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.remove-button:hover {
  color: var(--text-color-secondary);
}

.remove-icon {
  font-size: var(--font-size-lg);
  font-weight: bold;
  line-height: 1;
}

:deep(.ant-checkbox-wrapper) {
  color: var(--text-color-secondary);
  height: 24px;
  line-height: 24px;
  display: flex;
  align-items: center;
}

:deep(.ant-checkbox) {
  border: 0 !important;
  background-color: var(--bg-color) !important;
  top: 0;
}

:deep(.ant-checkbox-inner) {
  background-color: var(--bg-color-octonary) !important;
  border-color: var(--text-color-quinary) !important;
}

:deep(.ant-checkbox-checked .ant-checkbox-inner) {
  background-color: var(--primary-color) !important;
  border-color: var(--primary-color) !important;
}

.add-model-switch {
  display: flex;
  align-items: center;
  margin: 16px 0 16px 24px;

  .switch-label {
    margin-right: 16px;
    color: var(--text-color-secondary);
  }
}

.save-btn {
  width: 90px;
  background-color: var(--bg-color-octonary) !important;
  color: var(--text-color) !important;
  border: none !important;
  box-shadow: none !important;
  transition: background var(--motion-duration-base) var(--motion-ease);
}

.save-btn:hover,
.save-btn:focus {
  background-color: var(--bg-color-novenary) !important;
  color: var(--text-color) !important;
}

.model-input-container {
  display: flex;
  align-items: center;
  width: 100%;
}

.model-input {
  flex: 1;
  margin-right: 8px;
}

.button-group {
  display: flex;
  gap: 8px;
}

.api-provider-options {
  margin-bottom: 16px;
}

.api-provider-header {
  margin-bottom: 16px;
  border-bottom: 1px solid var(--bg-color-quaternary);
  padding-bottom: 8px;

  h4 {
    margin: 0;
    font-size: var(--font-size-lg);
    color: var(--primary-color);
  }
}
</style>
