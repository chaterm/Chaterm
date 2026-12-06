<template>
  <div
    ref="rootRef"
    class="asset-form-container"
    @keydown.esc="handleEscape"
  >
    <div class="form-header">
      <h3 class="panel-title">{{ isEditMode ? t('personal.editHost') : t('personal.newHost') }}</h3>
      <button
        type="button"
        class="panel-close"
        :title="t('common.close')"
        :aria-label="t('common.close')"
        @click="handleClose"
      >
        <CloseOutlined />
      </button>
    </div>

    <div
      class="form-content"
      data-onboarding-id="asset-form-fields"
      @keydown.enter="handleEnterSubmit"
    >
      <a-form
        :label-col="{ span: 27 }"
        :wrapper-col="{ span: 27 }"
        layout="vertical"
        class="custom-form"
      >
        <!-- Device category selection (Cascader) -->
        <a-form-item
          v-if="!isEditMode"
          :label="t('personal.deviceCategory')"
        >
          <a-cascader
            v-model:value="deviceTypePath"
            :options="deviceOptions"
            :placeholder="t('personal.selectDeviceType')"
            style="width: 100%"
            :allow-clear="false"
            @change="handleDeviceTypeChange"
          />
        </a-form-item>

        <!-- Bastion host selection (dynamic based on available definitions) -->
        <a-form-item
          v-if="!isEditMode && deviceTypePath[0] === 'server' && deviceTypePath[1] === 'bastion' && hasPluginBastions"
          :label="t('personal.bastionType')"
        >
          <a-select
            v-model:value="bastionType"
            style="width: 100%"
            :options="bastionTypeOptions"
            @change="handleBastionTypeChange"
          />
        </a-form-item>

        <!-- Switch brand selection (only when device is switch) -->
        <a-form-item v-if="!isEditMode && deviceTypePath[0] === 'network' && deviceTypePath[1] === 'switch'">
          <a-radio-group
            v-model:value="switchBrand"
            button-style="solid"
            class="segmented-control"
            @change="handleSwitchBrandChange"
          >
            <a-radio-button value="cisco">{{ t('personal.switchCisco') }}</a-radio-button>
            <a-radio-button value="huawei">{{ t('personal.switchHuawei') }}</a-radio-button>
          </a-radio-group>
        </a-form-item>

        <!-- Address information -->
        <div class="form-section">
          <div class="section-title">
            {{ t('personal.address') }}
          </div>

          <div class="host-port-row">
            <a-form-item
              class="host-field"
              :label="t('personal.remoteHost')"
              required
              :validate-status="validationErrors.ip ? 'error' : ''"
              :help="validationErrors.ip"
            >
              <a-input
                ref="hostInputRef"
                v-model:value="formData.ip"
                :placeholder="t('personal.pleaseInputRemoteHost')"
                :class="{ 'error-input': validationErrors.ip }"
                @input="handleIpInput"
                @paste="handleHostPaste"
              />
            </a-form-item>

            <a-form-item
              class="port-field"
              :label="t('personal.port')"
              required
              :validate-status="validationErrors.port ? 'error' : ''"
              :help="validationErrors.port"
            >
              <a-input
                v-model:value="formData.port"
                inputmode="numeric"
                :placeholder="t('personal.pleaseInputPort')"
                :class="{ 'error-input': validationErrors.port }"
                style="width: 100%"
                @input="handlePortInput"
              />
            </a-form-item>
          </div>
        </div>

        <!-- Authentication information -->
        <div class="form-section">
          <div class="section-title">
            {{ t('personal.authentication') }}
          </div>

          <a-form-item
            v-if="showAuthMethodSelector"
            :label="t('personal.verificationMethod')"
          >
            <a-radio-group
              v-model:value="formData.auth_type"
              button-style="solid"
              class="segmented-control"
              @change="handleAuthChange"
            >
              <a-radio-button
                v-if="currentBastionSupportsPassword"
                value="password"
                >{{ t('personal.password') }}</a-radio-button
              >
              <a-radio-button
                v-if="currentBastionSupportsPassword"
                value="passwordCredential"
                >{{ t('personal.passwordCredential') }}</a-radio-button
              >
              <a-radio-button
                v-if="currentBastionSupportsKey"
                value="keyBased"
                >{{ t('personal.key') }}</a-radio-button
              >
            </a-radio-group>
          </a-form-item>

          <a-form-item
            v-if="formData.auth_type !== 'passwordCredential'"
            :label="t('personal.username')"
            required
            :validate-status="validationErrors.username ? 'error' : ''"
            :help="validationErrors.username"
          >
            <a-input
              v-model:value="formData.username"
              :placeholder="t('personal.pleaseInputUsername')"
              :class="{ 'error-input': validationErrors.username }"
              @input="handleUsernameInput"
            />
          </a-form-item>

          <a-form-item
            v-if="formData.auth_type === 'passwordCredential'"
            :label="t('personal.passwordCredential')"
            required
            :validate-status="validationErrors.keyChain ? 'error' : ''"
            :help="validationErrors.keyChain"
          >
            <a-select
              v-model:value="selectedPasswordChain"
              :placeholder="t('personal.pleaseSelectPasswordCredential')"
              style="width: 100%"
              show-search
              :max-tag-count="4"
              :options="passwordChainOptions"
              :option-filter-prop="'label'"
              :field-names="{ value: 'key', label: 'label' }"
              :allow-clear="true"
              @change="handlePasswordChainChange"
            >
              <template #notFoundContent>
                <div style="text-align: center; width: 100%">
                  <a-button
                    type="link"
                    @click="handleAddKeychain"
                    >{{ t('keyChain.newCredential') }}</a-button
                  >
                </div>
              </template>
            </a-select>
          </a-form-item>

          <a-form-item
            v-if="formData.auth_type === 'password'"
            :label="t('personal.password')"
            required
            :validate-status="validationErrors.password ? 'error' : ''"
            :help="validationErrors.password"
          >
            <a-input-password
              v-model:value="formData.password"
              :placeholder="t('personal.pleaseInputPassword')"
              :class="{ 'error-input': validationErrors.password }"
              @input="handlePasswordInput"
            />
          </a-form-item>

          <template v-if="formData.auth_type === 'keyBased'">
            <a-form-item
              :label="t('personal.key')"
              required
              :validate-status="validationErrors.keyChain ? 'error' : ''"
              :help="validationErrors.keyChain"
            >
              <a-select
                v-model:value="formData.keyChain"
                :placeholder="t('personal.pleaseSelectKeychain')"
                style="width: 100%"
                show-search
                :max-tag-count="4"
                :options="keyChainOptions"
                :option-filter-prop="'label'"
                :field-names="{ value: 'key', label: 'label' }"
                :allow-clear="true"
              >
                <template #notFoundContent>
                  <div style="text-align: center; width: 100%">
                    <a-button
                      type="link"
                      @click="handleAddKeychain"
                      >{{ t('keyChain.newKey') }}</a-button
                    >
                  </div>
                </template>
              </a-select>
            </a-form-item>

            <a-form-item
              v-if="isOrganizationAsset(formData.asset_type)"
              :label="t('personal.password')"
              :validate-status="validationErrors.password ? 'error' : ''"
              :help="validationErrors.password"
            >
              <a-input-password
                v-model:value="formData.password"
                :placeholder="t('personal.pleaseInputPassword')"
                :class="{ 'error-input': validationErrors.password }"
                @input="handlePasswordInput"
              />
            </a-form-item>
          </template>
        </div>

        <!-- General information -->
        <div class="form-section">
          <div class="section-title">
            {{ t('personal.general') }}
          </div>

          <a-form-item :label="t('personal.alias')">
            <a-input
              v-model:value="formData.label"
              :placeholder="t('personal.pleaseInputAlias')"
            />
          </a-form-item>

          <a-form-item
            v-if="supportsColorTag"
            :label="t('personal.colorTag')"
          >
            <div
              class="color-tag-group"
              role="radiogroup"
              :aria-label="t('personal.colorTag')"
            >
              <button
                type="button"
                role="radio"
                class="color-tag-item color-tag-item--none"
                :class="{ active: !formData.colorTag }"
                :aria-checked="!formData.colorTag"
                :title="t('personal.colorTagNone')"
                @click="formData.colorTag = ''"
              ></button>
              <button
                v-for="tag in ASSET_COLOR_TAGS"
                :key="tag.id"
                type="button"
                role="radio"
                class="color-tag-item"
                :class="{ active: formData.colorTag === tag.id }"
                :aria-checked="formData.colorTag === tag.id"
                :data-color-tag="tag.id"
                :style="{ backgroundColor: tag.color, '--tag-color': tag.color }"
                @click="formData.colorTag = tag.id"
              ></button>
            </div>
          </a-form-item>

          <a-form-item
            :label="t('personal.group')"
            class="general-group"
          >
            <a-select
              v-model:value="formData.group_name"
              :placeholder="t('personal.pleaseSelectGroup')"
              style="width: 100%"
              show-search
              :options="groupOptions"
              :option-filter-prop="'label'"
              :allow-clear="false"
              @change="handleGroupChange"
            >
              <template #dropdownRender="{ menuNode }">
                <component :is="menuNode" />
                <a-divider class="group-create-divider" />
                <div
                  class="group-create-area"
                  @mousedown.prevent
                >
                  <template v-if="!isCreatingGroup">
                    <a-button
                      type="link"
                      block
                      @click="startCreateGroup"
                      >+ {{ t('personal.newGroup') }}</a-button
                    >
                  </template>
                  <template v-else>
                    <a-input
                      ref="newGroupInputRef"
                      v-model:value="newGroupName"
                      :placeholder="t('personal.newGroupPlaceholder')"
                      size="small"
                      style="flex: 1; min-width: 0"
                      @mousedown.stop
                      @keydown.enter.prevent="confirmCreateGroup"
                      @keydown.esc.prevent="cancelCreateGroup"
                    />
                    <a-button
                      type="text"
                      size="small"
                      class="group-create-action"
                      :disabled="!newGroupName.trim()"
                      @click="confirmCreateGroup"
                    >
                      <CheckOutlined />
                    </a-button>
                    <a-button
                      type="text"
                      size="small"
                      class="group-create-action"
                      @click="cancelCreateGroup"
                    >
                      <CloseOutlined />
                    </a-button>
                  </template>
                </div>
              </template>
            </a-select>
          </a-form-item>
        </div>

        <!-- Advanced options -->
        <div class="form-section">
          <button
            type="button"
            class="section-title section-toggle"
            :aria-expanded="advancedOpen"
            @click="advancedOpen = !advancedOpen"
          >
            <RightOutlined
              class="section-toggle-icon"
              :class="{ open: advancedOpen }"
            />
            {{ t('personal.advancedOptions') }}
          </button>

          <a-form-item
            v-if="advancedOpen"
            :label="t('personal.proxyConfig')"
            class="user_my-ant-form-item"
          >
            <a-switch
              :checked="formData.needProxy"
              class="user_my-ant-form-item-content"
              @change="handleSshProxyStatusChange"
            />
          </a-form-item>

          <a-form-item
            v-if="advancedOpen && formData.needProxy"
            :label="t('personal.pleaseSelectSshProxy')"
          >
            <a-select
              v-if="sshProxyConfigs && sshProxyConfigs.length > 0"
              v-model:value="formData.proxyName"
              :placeholder="t('personal.pleaseSelectSshProxy')"
              style="width: 100%"
              show-search
              :max-tag-count="4"
              :options="sshProxyConfigs"
              :option-filter-prop="'label'"
              :field-names="{ value: 'key', label: 'label' }"
              :allow-clear="true"
            >
            </a-select>
            <div
              v-else
              class="proxy-empty"
            >
              <div class="proxy-empty-text">
                {{ t('personal.noProxyConfigFound') }}
              </div>
              <a-button
                type="link"
                size="small"
                @click="handleAddProxyConfig"
                >{{ t('personal.goToProxyConfig') }}</a-button
              >
            </div>
          </a-form-item>

          <a-form-item
            v-if="advancedOpen && supportsJumpHost"
            :label="t('personal.jumpHost')"
          >
            <a-select
              v-model:value="formData.jumpHostUuid"
              :placeholder="t('personal.jumpHostSelect')"
              style="width: 100%"
              show-search
              :options="filteredJumpHostOptions"
              :option-filter-prop="'label'"
              :field-names="{ value: 'value', label: 'label' }"
              :allow-clear="true"
            >
            </a-select>
          </a-form-item>
        </div>
      </a-form>
    </div>

    <div class="form-footer">
      <div
        v-if="testResult"
        class="test-result"
        :class="testResult.ok ? 'test-result--success' : 'test-result--error'"
        role="status"
      >
        <CheckCircleFilled v-if="testResult.ok" />
        <CloseCircleFilled v-else />
        <span class="test-result-text">{{ describeTestResult(testResult) }}</span>
      </div>
      <div class="footer-actions">
        <a-button
          class="test-button"
          :loading="testing"
          :disabled="submitting"
          @click="handleTestConnection"
        >
          {{ t('personal.testConnection') }}
        </a-button>
        <a-button
          type="primary"
          class="submit-button"
          data-onboarding-id="asset-form-submit"
          :loading="submitting"
          @click="handleSubmit"
        >
          {{ isEditMode ? t('personal.saveAsset') : t('personal.createAsset') }}
        </a-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, watch, ref, computed, onMounted, nextTick } from 'vue'
import { CheckCircleFilled, CheckOutlined, CloseCircleFilled, CloseOutlined, RightOutlined } from '@ant-design/icons-vue'
import { Modal, message } from 'ant-design-vue'
import i18n from '@/locales'
import eventBus from '@/utils/eventBus'
import { ASSET_COLOR_TAGS } from '../../../../../../shared/assetColorTag'
import type {
  AssetAuthType,
  AssetFormData,
  KeyChainItem,
  PasswordChainItem,
  SshProxyConfigItem,
  AssetType,
  BastionDefinitionSummary
} from '../utils/types'
import { parseHostInput } from '../utils/hostInput'
import { testAssetConnection, type ConnectionTestResult } from '../utils/testConnection'
import { getSwitchBrand, isOrganizationAsset, getBastionHostType, getAssetTypeFromBastionType, resolveBastionAuthType } from '../utils/types'

const { t } = i18n.global
const logger = createRendererLogger('config.assetForm')

// Available bastion definitions from plugins
const availableBastions = ref<BastionDefinitionSummary[]>([])
const hasPluginBastions = computed(() => availableBastions.value.length > 0)

// Load available bastion definitions from capability registry
const loadBastionDefinitions = async () => {
  try {
    const definitions = await window.api.getBastionDefinitions()
    availableBastions.value = definitions || []
    logger.info('Loaded bastion definitions', {
      types: availableBastions.value.map((d) => d.type)
    })
  } catch (error) {
    logger.warn('Failed to load bastion definitions', { error: error })
    availableBastions.value = []
  }
}

// Get display name for bastion type (using i18n key from definition)
const getBastionDisplayName = (bastion: BastionDefinitionSummary): string => {
  // Try to use the displayNameKey for i18n lookup
  const i18nKey = bastion.displayNameKey
  if (!i18nKey) return bastion.type
  const translated = t(i18nKey)
  // If translation not found (returns the key itself), use type as fallback
  return translated !== i18nKey ? translated : bastion.type
}

// Check if a specific bastion type supports an auth method
const bastionSupportsAuth = (bastionType: string, authMethod: 'password' | 'keyBased'): boolean => {
  if (bastionType === 'jumpserver') {
    // JumpServer supports both password and keyBased
    return true
  }
  const definition = availableBastions.value.find((d) => d.type === bastionType)
  if (!definition) return authMethod === 'password' // Default to password if not found
  return definition.authPolicy.includes(authMethod)
}

const bastionTypeOptions = computed(() => {
  const options = [{ label: 'JumpServer', value: 'jumpserver' }]

  if (availableBastions.value && availableBastions.value.length > 0) {
    availableBastions.value.forEach((bastion) => {
      options.push({
        label: getBastionDisplayName(bastion),
        value: bastion.type
      })
    })
  }

  return options
})

// Check on mount
onMounted(() => {
  loadBastionDefinitions()
})

interface JumpHostOption {
  value: string
  label: string
}

interface Props {
  isEditMode?: boolean
  initialData?: Partial<AssetFormData>
  keyChainOptions?: KeyChainItem[]
  passwordChainOptions?: PasswordChainItem[]
  sshProxyConfigs?: SshProxyConfigItem[]
  defaultGroups?: string[]
  jumpHostOptions?: JumpHostOption[]
  editingAssetUuid?: string | null
  submitting?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  isEditMode: false,
  initialData: () => ({}),
  keyChainOptions: () => [],
  passwordChainOptions: () => [],
  sshProxyConfigs: () => [],
  defaultGroups: () => ['development', 'production', 'staging', 'testing', 'database'],
  jumpHostOptions: () => [],
  editingAssetUuid: null,
  submitting: false
})

// Exclude the asset being edited so it cannot reference itself.
const filteredJumpHostOptions = computed(() =>
  (props.jumpHostOptions || []).filter((opt) => !props.editingAssetUuid || opt.value !== props.editingAssetUuid)
)

const normalizeAssetAuthType = (authType?: string): AssetAuthType =>
  authType === 'passwordCredential' || authType === 'keyBased' ? authType : 'password'

const selectedPasswordChain = ref<number | undefined>(props.initialData?.auth_type === 'passwordCredential' ? props.initialData?.keyChain : undefined)
const lastAuthType = ref<AssetAuthType>(normalizeAssetAuthType(props.initialData?.auth_type))

const emit = defineEmits<{
  close: []
  submit: [data: AssetFormData]
  'add-keychain': []
  'auth-change': [authType: string]
}>()

// Device type path for Cascader: ['server'] or ['network', 'switch']
const deviceTypePath = ref<string[]>([])

const deviceOptions = computed(() => [
  {
    value: 'server',
    label: t('personal.deviceServer'),
    children: [
      { value: 'personal', label: t('personal.personalAsset') },
      { value: 'bastion', label: t('personal.bastionHost') }
    ]
  },
  {
    value: 'network',
    label: t('personal.deviceNetwork'),
    children: [{ value: 'switch', label: t('personal.deviceSwitch') }]
  }
])

// Initialize deviceTypePath based on initialData
const initDeviceTypePath = () => {
  if (props.initialData?.asset_type?.startsWith('person-switch-')) {
    deviceTypePath.value = ['network', 'switch']
  } else if (isOrganizationAsset(props.initialData?.asset_type)) {
    deviceTypePath.value = ['server', 'bastion']
  } else {
    deviceTypePath.value = ['server', 'personal']
  }
}

// Call initialization
initDeviceTypePath()

// Bastion host type: 'jumpserver' or plugin type (e.g., 'qizhi', 'tencent')
const bastionType = ref<string>(getBastionHostType(props.initialData?.asset_type) || 'jumpserver')

// Switch brand: 'cisco' or 'huawei'
const switchBrand = ref<'cisco' | 'huawei'>(getSwitchBrand(props.initialData?.asset_type) || 'cisco')

const applyBastionType = () => {
  formData.asset_type = getAssetTypeFromBastionType(bastionType.value)
}

// Computed properties for dynamic auth method display
const currentBastionSupportsPassword = computed(() => {
  if (!isOrganizationAsset(formData.asset_type)) return true // Personal assets always support password
  return bastionSupportsAuth(bastionType.value, 'password')
})

const currentBastionSupportsKey = computed(() => {
  if (!isOrganizationAsset(formData.asset_type)) return true // Personal assets always support key
  return bastionSupportsAuth(bastionType.value, 'keyBased')
})

// Show auth method selector: for personal assets, switches, or bastions with multiple auth options
const showAuthMethodSelector = computed(() => {
  const assetType = formData.asset_type
  // Personal server or switch - show selector
  if (assetType === 'person' || assetType?.startsWith('person-switch-')) return true
  // Built-in JumpServer is always keyBased.
  if (assetType === 'organization') return false
  // Plugin bastions: show selector when password auth is available (manual password vs password credential),
  // or when both password and key auth are supported.
  if (isOrganizationAsset(assetType)) {
    return currentBastionSupportsPassword.value
  }
  return false
})

// Jump host (ProxyJump) applies to personal servers and the built-in JumpServer bastion.
const supportsJumpHost = computed(() => formData.asset_type === 'person' || formData.asset_type === 'organization')

// The color tag is shown on terminal tabs, which only personal hosts carry it to.
const supportsColorTag = computed(() => formData.asset_type.startsWith('person'))

const formData = reactive<AssetFormData>({
  username: '',
  password: '',
  ip: '',
  label: '',
  group_name: 'Hosts', // Use default value to avoid using t() in reactive
  auth_type: 'password',
  keyChain: undefined,
  port: 22,
  asset_type: 'person',
  needProxy: false,
  proxyName: '',
  jumpHostUuid: '',
  colorTag: '',
  ...props.initialData
})

const cachedAuth = reactive<{
  password: string
  keyChain?: number
  passwordChain?: number
  manualUsername: string
  passwordCredentialUsername: string
}>({
  password: normalizeAssetAuthType(props.initialData?.auth_type) === 'password' ? (props.initialData?.password ?? '') : '',
  keyChain: props.initialData?.auth_type === 'keyBased' ? props.initialData?.keyChain : undefined,
  passwordChain: props.initialData?.auth_type === 'passwordCredential' ? props.initialData?.keyChain : undefined,
  manualUsername: props.initialData?.auth_type === 'passwordCredential' ? '' : (props.initialData?.username ?? ''),
  passwordCredentialUsername: props.initialData?.auth_type === 'passwordCredential' ? (props.initialData?.username ?? '') : ''
})

const validationErrors = reactive({
  ip: '',
  port: '',
  username: '',
  password: '',
  keyChain: ''
})

const rootRef = ref<HTMLElement | null>(null)
const hostInputRef = ref<{ focus?: () => void } | null>(null)

// Proxy and jump host are rarely needed, so they stay folded away unless the host already uses one.
const advancedOpen = ref(!!(props.initialData?.needProxy || props.initialData?.jumpHostUuid))

// The form as last loaded, to tell whether closing would throw away edits.
let cleanSnapshot = ''
const markClean = () => {
  cleanSnapshot = JSON.stringify(formData)
}

watch([() => formData.keyChain, () => formData.auth_type], () => {
  validationErrors.keyChain = ''
})

watch(
  () => props.initialData,
  (newData) => {
    if (!newData?.group_name) {
      formData.group_name = t('personal.defaultGroup')
    }
  },
  { immediate: true }
)

const syncAuthType = () => {
  if (!isOrganizationAsset(formData.asset_type)) return
  const resolved = resolveBastionAuthType(formData.asset_type, availableBastions.value, formData.auth_type)
  if (resolved !== formData.auth_type) {
    formData.auth_type = resolved
    markClean()
  }
}

watch([() => formData.asset_type, () => availableBastions.value], syncAuthType, { immediate: true })

watch(
  [() => props.isEditMode, () => formData.asset_type],
  ([editing, assetType]) => {
    // In edit mode, keep current auth type for all bastion hosts
    if (editing && isOrganizationAsset(assetType)) {
      // Preserve current auth_type from initial data
    }
  },
  { immediate: true }
)

// Handle device type change from Cascader
const handleDeviceTypeChange = (val: string[]) => {
  if (!val || val.length === 0) return

  if (val[0] === 'server') {
    if (val[1] === 'personal') {
      // Personal server
      formData.asset_type = 'person'
      formData.auth_type = 'password'
    } else if (val[1] === 'bastion') {
      // Bastion host
      applyBastionType()
    }
  } else if (val[0] === 'network' && val[1] === 'switch') {
    // Switching to network switch
    formData.asset_type = `person-switch-${switchBrand.value}` as AssetType
    formData.auth_type = 'password'
  }
}

// Handle bastion host type change (jumpserver/qizhi)
const handleBastionTypeChange = () => {
  if (deviceTypePath.value[0] === 'server' && deviceTypePath.value[1] === 'bastion') {
    applyBastionType()
  }
}

// Handle switch brand change (cisco/huawei)
const handleSwitchBrandChange = () => {
  if (deviceTypePath.value[0] === 'network' && deviceTypePath.value[1] === 'switch') {
    formData.asset_type = `person-switch-${switchBrand.value}` as AssetType
  }
}

const handleClose = () => {
  if (JSON.stringify(formData) === cleanSnapshot) {
    emit('close')
    return
  }
  Modal.confirm({
    title: t('common.unsavedChangesTitle'),
    content: t('common.unsavedChangesContent'),
    okText: t('common.discard'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    maskClosable: true,
    onOk: () => emit('close')
  })
}

// Escape inside an open dropdown only closes that dropdown.
const isInsideSelect = (event: KeyboardEvent) => !!(event.target as HTMLElement).closest('.ant-select')

const handleEscape = (event: KeyboardEvent) => {
  if (!isInsideSelect(event)) handleClose()
}

const handleEnterSubmit = (event: KeyboardEvent) => {
  if (event.isComposing || (event.target as HTMLElement).tagName !== 'INPUT' || isInsideSelect(event)) return
  handleSubmit()
}

const handleAuthChange = () => {
  const previousAuthType = lastAuthType.value
  const nextAuthType = normalizeAssetAuthType(formData.auth_type)

  if (previousAuthType === 'password') {
    cachedAuth.password = formData.password
    cachedAuth.manualUsername = formData.username
  } else if (previousAuthType === 'keyBased') {
    cachedAuth.keyChain = formData.keyChain
    cachedAuth.manualUsername = formData.username
  } else if (previousAuthType === 'passwordCredential') {
    cachedAuth.passwordChain = selectedPasswordChain.value ?? formData.keyChain
    cachedAuth.passwordCredentialUsername = formData.username
  }

  validationErrors.password = ''
  validationErrors.username = ''

  if (nextAuthType === 'password') {
    selectedPasswordChain.value = undefined
    formData.keyChain = undefined
    formData.password = cachedAuth.password
    formData.username = cachedAuth.manualUsername
  } else if (nextAuthType === 'passwordCredential') {
    selectedPasswordChain.value = cachedAuth.passwordChain
    formData.keyChain = cachedAuth.passwordChain
    formData.password = ''
    formData.username = cachedAuth.passwordCredentialUsername
  } else {
    selectedPasswordChain.value = undefined
    formData.keyChain = cachedAuth.keyChain
    formData.password = ''
    formData.username = cachedAuth.manualUsername
  }

  lastAuthType.value = nextAuthType
  emit('auth-change', nextAuthType)
}

const handleAddKeychain = () => {
  emit('add-keychain')
}

const handlePasswordChainChange = async (value?: number) => {
  selectedPasswordChain.value = value
  if (!value) {
    cachedAuth.passwordChain = undefined
    cachedAuth.passwordCredentialUsername = ''
    formData.keyChain = undefined
    formData.password = ''
    formData.username = ''
    return
  }

  try {
    const api = window.api as any
    const credential = await api.getKeyChainInfo({ id: value })
    if (!credential || credential.chain_type !== 'PASSWORD') {
      message.error(t('personal.passwordCredentialLoadFailed'))
      selectedPasswordChain.value = undefined
      cachedAuth.passwordChain = undefined
      formData.keyChain = undefined
      return
    }

    formData.password = credential.passphrase || ''
    formData.keyChain = value
    cachedAuth.passwordChain = value
    formData.username = credential.public_key || ''
    cachedAuth.passwordCredentialUsername = formData.username
    validationErrors.username = ''
    validationErrors.password = ''
    cachedAuth.password = formData.password
  } catch (error) {
    logger.error('Failed to load password credential', { error: error })
    message.error(t('personal.passwordCredentialLoadFailed'))
    selectedPasswordChain.value = undefined
    cachedAuth.passwordChain = undefined
    cachedAuth.passwordCredentialUsername = ''
    formData.keyChain = undefined
    formData.username = ''
  }
}

const handleGroupChange = (val: string | undefined) => {
  formData.group_name = typeof val === 'string' ? val : ''
}

// Inline group creation (single-select dropdown footer)
const customGroups = ref<string[]>([])
const isCreatingGroup = ref(false)
const newGroupName = ref('')
const newGroupInputRef = ref<any>(null)

const groupOptions = computed(() => {
  const seen = new Set<string>()
  const out: { label: string; value: string }[] = []
  const push = (name: string | undefined | null) => {
    if (!name) return
    const trimmed = String(name).trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    out.push({ label: trimmed, value: trimmed })
  }
  push(t('personal.defaultGroup'))
  ;(props.defaultGroups || []).forEach(push)
  customGroups.value.forEach(push)
  push(formData.group_name)
  return out
})

const startCreateGroup = () => {
  isCreatingGroup.value = true
  newGroupName.value = ''
  nextTick(() => newGroupInputRef.value?.focus())
}

const cancelCreateGroup = () => {
  isCreatingGroup.value = false
  newGroupName.value = ''
}

const confirmCreateGroup = () => {
  const name = newGroupName.value.trim()
  if (!name) return
  const existing = groupOptions.value.find((o) => o.value.toLowerCase() === name.toLowerCase())
  if (existing) {
    formData.group_name = existing.value
  } else {
    customGroups.value.push(name)
    formData.group_name = name
  }
  isCreatingGroup.value = false
  newGroupName.value = ''
}

const hasSpaces = (value: string): boolean => {
  return Boolean(value && value.includes(' '))
}

const validateField = (field: keyof typeof validationErrors, value: string) => {
  if (hasSpaces(value)) {
    switch (field) {
      case 'ip':
        validationErrors.ip = t('personal.validationIpNoSpaces')
        break
      case 'port':
        validationErrors.port = t('personal.validationPortNoSpaces')
        break
      case 'username':
        validationErrors.username = t('personal.validationUsernameNoSpaces')
        break
      case 'password':
        validationErrors.password = t('personal.validationPasswordNoSpaces')
        break
    }
  } else {
    validationErrors[field] = ''
  }
}

const validateForm = (): boolean => {
  // Validate required connection fields for all asset types
  let hasError = false

  if (!formData.ip || !formData.ip.trim()) {
    validationErrors.ip = t('personal.validationRemoteHostRequired')
    hasError = true
  }
  const port = Number(formData.port)
  if (!formData.port || port <= 0) {
    validationErrors.port = t('personal.validationPortRequired')
    hasError = true
  } else if (!Number.isInteger(port) || port > 65535) {
    validationErrors.port = t('personal.validationPortRange')
    hasError = true
  }
  if (formData.auth_type !== 'passwordCredential' && (!formData.username || !formData.username.trim())) {
    validationErrors.username = t('personal.validationUsernameRequired')
    hasError = true
  }

  if (hasError) {
    return false
  }

  // Validate auth credentials for all asset types
  if (formData.auth_type === 'password' && !formData.password) {
    validationErrors.password = t('personal.validationPasswordRequired')
    return false
  }
  if (formData.auth_type === 'passwordCredential' && !formData.keyChain) {
    validationErrors.keyChain = t('personal.validationPasswordCredentialRequired')
    return false
  }
  if (formData.auth_type === 'passwordCredential' && (!formData.username || !formData.username.trim())) {
    validationErrors.keyChain = t('personal.validationPasswordCredentialUsernameRequired')
    return false
  }
  if (formData.auth_type === 'keyBased' && !formData.keyChain) {
    validationErrors.keyChain = t('personal.validationKeychainRequired')
    return false
  }

  validateField('ip', formData.ip)
  validateField('port', String(formData.port))
  if (formData.auth_type !== 'passwordCredential') {
    validateField('username', formData.username)
  }
  validateField('password', formData.password)

  if (Object.values(validationErrors).some((error) => error !== '')) {
    return false
  }

  return true
}

const focusFirstError = () => {
  nextTick(() => rootRef.value?.querySelector<HTMLElement>('.ant-form-item-has-error input')?.focus())
}

const testing = ref(false)
const testResult = ref<ConnectionTestResult | null>(null)

const describeTestResult = (result: ConnectionTestResult) => {
  if (result.ok) return t(isOrganizationAsset(formData.asset_type) ? 'personal.testConnectionBastionSuccess' : 'personal.testConnectionSuccess')
  if (result.timedOut) return t('personal.testConnectionTimeout')
  return t('personal.testConnectionFailed', { error: result.error })
}

// A result only describes the values it was run with.
watch(formData, () => {
  testResult.value = null
})

const handleTestConnection = async () => {
  if (testing.value) return
  if (!validateForm()) {
    focusFirstError()
    return
  }
  testing.value = true
  testResult.value = null
  const result = await testAssetConnection({ ...formData })
  testing.value = false
  testResult.value = result
}

// Pasting "user@host:port" or an ssh command fills the host, port and username fields at once.
const handleHostPaste = (event: ClipboardEvent) => {
  const parsed = parseHostInput(event.clipboardData?.getData('text') ?? '')
  if (!parsed) return
  event.preventDefault()
  formData.ip = parsed.host
  validationErrors.ip = ''
  if (parsed.port) {
    formData.port = parsed.port
    validationErrors.port = ''
  }
  if (parsed.username && formData.auth_type !== 'passwordCredential') {
    formData.username = parsed.username
    validationErrors.username = ''
  }
}

const handleSubmit = () => {
  if (props.submitting) return
  if (!validateForm()) {
    focusFirstError()
    return
  }

  const submitData = { ...formData }
  if (!submitData.group_name || submitData.group_name.trim() === '') {
    submitData.group_name = t('personal.defaultGroup')
  }
  if (submitData.auth_type === 'password') {
    submitData.keyChain = undefined
  } else if (submitData.auth_type === 'passwordCredential') {
    submitData.password = ''
  }

  emit('submit', submitData)
}

const handleSshProxyStatusChange = async (checked: boolean) => {
  formData.needProxy = checked
}

const handleAddProxyConfig = () => {
  eventBus.emit('openUserTab', 'userConfig')
  setTimeout(() => {
    eventBus.emit('switchToTerminalTab')
    setTimeout(() => {
      eventBus.emit('openAddProxyConfigModal')
    }, 200)
  }, 100)
}

const handleIpInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  const value = target.value
  validateField('ip', value)
}

const handlePortInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  const value = target.value
  validateField('port', value)
}

const handleUsernameInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  const value = target.value
  validateField('username', value)
}

const handlePasswordInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  const value = target.value
  validateField('password', value)
}

watch(
  () => props.initialData,
  (newData) => {
    lastAuthType.value = normalizeAssetAuthType(newData?.auth_type)
    const defaultGroupName = t('personal.defaultGroup')
    cachedAuth.password = lastAuthType.value === 'password' ? (newData?.password ?? '') : ''
    cachedAuth.keyChain = newData?.auth_type === 'keyBased' ? newData?.keyChain : undefined
    cachedAuth.passwordChain = newData?.auth_type === 'passwordCredential' ? newData?.keyChain : undefined
    cachedAuth.manualUsername = newData?.auth_type === 'passwordCredential' ? '' : (newData?.username ?? '')
    cachedAuth.passwordCredentialUsername = newData?.auth_type === 'passwordCredential' ? (newData?.username ?? '') : ''
    selectedPasswordChain.value = cachedAuth.passwordChain
    Object.assign(formData, {
      username: '',
      password: '',
      ip: '',
      label: '',
      group_name: defaultGroupName,
      auth_type: 'password',
      keyChain: undefined,
      port: 22,
      asset_type: 'person',
      needProxy: false,
      proxyName: '',
      jumpHostUuid: '',
      colorTag: '',
      ...newData
    })
    Object.assign(validationErrors, {
      ip: '',
      port: '',
      username: '',
      password: '',
      keyChain: ''
    })
    selectedPasswordChain.value = cachedAuth.passwordChain
    if (newData?.needProxy || newData?.jumpHostUuid) {
      advancedOpen.value = true
    }
    markClean()
    if (lastAuthType.value === 'passwordCredential' && cachedAuth.passwordChain) {
      void handlePasswordChainChange(cachedAuth.passwordChain).then(markClean)
    }
  },
  { deep: true }
)

markClean()

onMounted(() => {
  if (!props.isEditMode) hostInputRef.value?.focus?.()
})
</script>

<style lang="less" scoped>
.asset-form-container {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-color);
}

.form-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 10px 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  flex-shrink: 0;
}

.panel-title {
  margin: 0;
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: 28px;
  color: var(--text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.panel-close {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-md);
  color: var(--text-color-tertiary);
  background-color: transparent;
  cursor: pointer;
  transition:
    color var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease);

  &:hover,
  &:focus-visible {
    outline: none;
    color: var(--text-color);
    background-color: var(--hover-bg-color);
  }
}

.form-content {
  flex: 1;
  padding: 12px 16px 0 16px;
  overflow: auto;
  color: var(--text-color);
  scrollbar-width: thin;
  scrollbar-color: var(--border-color-light) transparent;
}

.form-footer {
  padding: 12px 16px;
  border-top: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  flex-shrink: 0;
}

.footer-actions {
  display: flex;
  gap: 8px;
}

.test-button {
  flex-shrink: 0;
  height: 36px;
  border-radius: var(--radius-sm);
  color: var(--text-color);
  background-color: transparent;
  border-color: var(--border-color);

  &:hover:not(:disabled) {
    color: var(--primary-color);
    border-color: var(--primary-color);
  }
}

.test-result {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-bottom: 10px;
  font-size: var(--font-size-xs);
  line-height: 18px;

  :deep(.anticon) {
    margin-top: 3px;
  }
}

.test-result--success {
  color: var(--success-color);
}

.test-result--error {
  color: var(--error-color);
}

.test-result-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.submit-button {
  flex: 1;
  min-width: 0;
  height: 36px;
  border-radius: var(--radius-sm);
  background-color: var(--primary-color);
  border-color: var(--primary-color);

  &:hover {
    background-color: var(--primary-color-hover);
    border-color: var(--primary-color-hover);
  }
}

.form-section {
  margin-top: 24px;
  margin-bottom: 16px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 10px;
  font-size: var(--font-size-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-color-tertiary);
}

.section-toggle {
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    outline: none;
    color: var(--text-color);
  }
}

.section-toggle-icon {
  font-size: var(--font-size-3xs);
  transition: transform var(--motion-duration-base) var(--motion-ease);

  &.open {
    transform: rotate(90deg);
  }
}

.proxy-empty {
  width: 100%;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  text-align: center;
  background-color: var(--bg-color);
}

.proxy-empty-text {
  margin-bottom: 8px;
  color: var(--text-color-secondary);
}

.host-port-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  /* Allow row to shrink; paired labels each had min-width 250px from .custom-form, causing horizontal overflow */
  min-width: 0;
}

.host-field {
  flex: 1;
  min-width: 0;
}

.port-field {
  width: 80px;
  flex-shrink: 0;
}

.custom-form {
  color: var(--text-color);

  :deep(.ant-form-item) {
    margin-bottom: 8px;
  }

  :deep(.ant-form-item-label) {
    min-width: 250px;
    padding-bottom: 4px;

    > label {
      color: var(--text-color);
    }
  }

  /* Side-by-side host + port: global label min-width would require ~500px and triggers horizontal scroll */
  .host-port-row :deep(.ant-form-item) {
    min-width: 0;
  }

  .host-port-row :deep(.ant-form-item-label) {
    min-width: 0;
  }
}

:deep(.ant-form-item) {
  color: var(--text-color-secondary);
}

.custom-form :deep(.ant-input),
.custom-form :deep(.ant-input-password),
.custom-form :deep(.ant-select-selector),
.custom-form :deep(.ant-input-number-input) {
  color: var(--text-color);
  background-color: var(--bg-color) !important;
  border-color: var(--border-color) !important;

  &::placeholder {
    color: var(--text-color-tertiary);
  }
}

/* Same pill-shaped segmented control as the list filters. */
.custom-form :deep(.segmented-control) {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-md);
  background-color: var(--bg-color-secondary);

  .ant-radio-button-wrapper {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 8px;
    border: none !important;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-xs);
    line-height: 26px;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-color-secondary) !important;
    background: transparent !important;
    box-shadow: none !important;
    transition:
      color var(--motion-duration-base) var(--motion-ease),
      background-color var(--motion-duration-base) var(--motion-ease);

    &::before {
      display: none !important;
    }

    &:hover {
      color: var(--text-color) !important;
    }
  }

  .ant-radio-button-wrapper-checked {
    color: var(--text-color) !important;
    background: var(--active-bg-color) !important;
  }
}

.custom-form :deep(.ant-select-selector),
.custom-form :deep(.anticon.ant-input-password-icon),
.custom-form :deep(.ant-select-arrow) {
  color: var(--text-color);
}

.group-create-divider {
  margin: 4px 0;
}

.group-create-area {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
}

.group-create-action {
  flex-shrink: 0;
  padding: 0 6px;
}

/* Error input styles */
.error-input {
  border-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 20%, transparent) !important;
}

.error-input:focus {
  border-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 20%, transparent) !important;
}

.error-input:hover {
  border-color: var(--error-color) !important;
}

/* Special handling for password input fields */
:deep(.ant-input-password.error-input .ant-input) {
  border-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 20%, transparent) !important;
}

:deep(.ant-input-password.error-input .ant-input:focus) {
  border-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 20%, transparent) !important;
}

:deep(.ant-input-password.error-input .ant-input:hover) {
  border-color: var(--error-color) !important;
}

.color-tag-group {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px;
}

.color-tag-item {
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition:
    transform var(--motion-duration-base) var(--motion-ease),
    box-shadow var(--motion-duration-base) var(--motion-ease);

  &:hover {
    transform: scale(1.15);
  }

  &:focus-visible {
    outline: none;
  }

  &:focus-visible,
  &.active {
    box-shadow:
      0 0 0 2px var(--bg-color),
      0 0 0 4px var(--tag-color, var(--text-color-tertiary));
  }
}

/* "No tag" is an empty circle with a slash through it. */
.color-tag-item--none {
  border: 1px solid var(--text-color-tertiary);
  background: linear-gradient(
    to top right,
    transparent calc(50% - 1px),
    var(--text-color-tertiary) calc(50% - 1px),
    var(--text-color-tertiary) calc(50% + 1px),
    transparent calc(50% + 1px)
  );
}
</style>
