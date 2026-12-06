<template>
  <div class="userInfo">
    <a-card
      :bordered="false"
      class="userInfo-container"
    >
      <a-form
        :colon="false"
        label-align="left"
        wrapper-align="right"
        :label-col="{ span: 7, offset: 0 }"
        :wrapper-col="{ span: 17, class: 'right-aligned-wrapper' }"
        class="custom-form"
      >
        <a-form-item>
          <template #label>
            <span class="label-text">{{ $t('user.privacy') }}</span>
          </template>
        </a-form-item>
        <a-form-item
          v-if="!telemetryPolicyHidden"
          :label="$t('user.telemetry')"
          class="user_my-ant-form-item"
        >
          <a-radio-group
            v-model:value="userConfig.telemetry"
            class="custom-radio-group"
            @change="updateTelemetry"
          >
            <a-radio value="enabled">{{ $t('user.telemetryEnabled') }}</a-radio>
            <a-radio value="disabled">{{ $t('user.telemetryDisabled') }}</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item
          v-if="!telemetryPolicyHidden"
          class="description-item"
          :label-col="{ span: 0 }"
          :wrapper-col="{ span: 24 }"
        >
          <div class="description">
            {{ $t('user.telemetryDescriptionText') }}
            <a
              :href="privacyUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="privacy-link"
            >
              {{ $t('user.privacyPolicy') }}.
            </a>
          </div>
        </a-form-item>
        <a-form-item
          :label="$t('quickCommand.hideCommandContent')"
          class="user_my-ant-form-item"
        >
          <a-radio-group
            v-model:value="quickCommandPrivacy.enabled"
            class="custom-radio-group"
            :aria-label="$t('quickCommand.hideCommandContent')"
          >
            <a-radio :value="true">{{ $t('user.secretRedactionEnabled') }}</a-radio>
            <a-radio :value="false">{{ $t('user.secretRedactionDisabled') }}</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item
          class="description-item"
          :label-col="{ span: 0 }"
          :wrapper-col="{ span: 24 }"
        >
          <div class="description">{{ $t('quickCommand.hideCommandContentDescription') }}</div>
        </a-form-item>
        <a-form-item
          :label="$t('user.secretRedaction')"
          class="user_my-ant-form-item"
        >
          <a-radio-group
            v-model:value="userConfig.secretRedaction"
            class="custom-radio-group"
            @change="changeSecretRedaction"
          >
            <a-radio value="enabled">{{ $t('user.secretRedactionEnabled') }}</a-radio>
            <a-radio value="disabled">{{ $t('user.secretRedactionDisabled') }}</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item
          class="description-item"
          :label-col="{ span: 0 }"
          :wrapper-col="{ span: 24 }"
        >
          <div class="description">
            {{ $t('user.secretRedactionDescription') }}
          </div>
          <a-collapse
            v-if="userConfig.secretRedaction === 'enabled'"
            class="patterns-collapse"
            size="small"
            ghost
          >
            <a-collapse-panel
              key="patterns"
              :header="$t('user.supportedPatterns')"
            >
              <div class="patterns-list">
                <div
                  v-for="pattern in secretPatterns"
                  :key="pattern.name"
                  class="pattern-item"
                >
                  <div class="pattern-name">
                    {{ pattern.name }}: <code>{{ pattern.regex }}</code>
                  </div>
                </div>
              </div>
            </a-collapse-panel>
          </a-collapse>
        </a-form-item>
        <a-form-item
          v-if="isUserLoggedIn && !dataSyncPolicyHidden"
          :label="$t('user.dataSync')"
          class="user_my-ant-form-item"
        >
          <a-radio-group
            v-model:value="userConfig.dataSync"
            class="custom-radio-group"
            @change="changeDataSync"
          >
            <a-radio value="enabled">{{ $t('user.dataSyncEnabled') }}</a-radio>
            <a-radio value="disabled">{{ $t('user.dataSyncDisabled') }}</a-radio>
          </a-radio-group>
        </a-form-item>

        <a-form-item
          v-if="isUserLoggedIn && !dataSyncPolicyHidden"
          class="description-item"
          :label-col="{ span: 0 }"
          :wrapper-col="{ span: 24 }"
        >
          <div class="description">
            {{ $t('user.dataSyncDescription') }}
          </div>
        </a-form-item>
        <a-form-item
          v-if="isUserLoggedIn && deployStatus === 0"
          class="account-management-item"
          :label-col="{ span: 0 }"
          :wrapper-col="{ span: 24 }"
        >
          <div class="account-management-section">
            <div class="account-management-content">
              <div class="account-management-header">{{ $t('user.accountManagement') }}</div>
              <div class="description account-management-description">
                {{ $t('user.deactivateAccountDescription') }}
              </div>
            </div>
            <div class="account-management-action">
              <a-button
                danger
                :loading="deactivateLoading"
                class="deactivate-account-button"
                @click="openDeactivateModal"
              >
                {{ $t('user.deactivateAccount') }}
              </a-button>
            </div>
          </div>
        </a-form-item>
      </a-form>
    </a-card>

    <a-modal
      v-model:open="deactivateModalOpen"
      wrap-class-name="deactivate-account-modal"
      :title="$t('user.deactivateAccountConfirmTitle')"
      :ok-text="$t('user.deactivateAccount')"
      :cancel-text="$t('common.cancel')"
      :confirm-loading="deactivateLoading"
      :ok-button-props="{ type: 'primary', danger: true, disabled: !canConfirmDeactivation }"
      @ok="handleDeactivateAccount"
      @cancel="closeDeactivateModal"
    >
      <div class="deactivate-modal-content">
        <p class="deactivate-modal-description">
          {{ $t('user.deactivateAccountConfirmDescription') }}
        </p>
        <a-input
          v-model:value="deactivateConfirmationInput"
          :placeholder="t('user.deactivateAccountInputPlaceholder', { keyword: deactivateAccountConfirmKeyword })"
        />
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, computed, nextTick } from 'vue'
import { notification } from 'ant-design-vue'
import { userConfigStore, remoteApplyGuard, getStoredUserConfigSnapshot, resolveDataSyncPreference } from '@/services/userConfigStoreService'
import { dataSyncService } from '@/services/dataSyncService'
import { chatSyncService } from '@/services/chatSyncService'
import { shortcutService } from '@/services/shortcutService'
import { useI18n } from 'vue-i18n'
import { getDeployStatus, getPrivacyPolicyUrl } from '@/utils/edition'
import { getUserInfo, removeToken } from '@/utils/permission'
import eventBus from '@/utils/eventBus'
import type { TelemetrySetting } from '@shared/TelemetrySetting'
import { deactivateAccount } from '@/api/user/user'
import { useRouter } from 'vue-router'
import { userInfoStore } from '@/store'
import { pinia } from '@/main'
import { useQuickCommandPrivacyStore } from '@/store/quickCommandPrivacyStore'

const logger = createRendererLogger('settings.privacy')
const { t } = useI18n()
const router = useRouter()
const userStore = userInfoStore(pinia)
const quickCommandPrivacy = useQuickCommandPrivacyStore()

const privacyUrl = getPrivacyPolicyUrl()
const deactivateModalOpen = ref(false)
const deactivateLoading = ref(false)
const deactivateConfirmationInput = ref('')

const userConfig = ref({
  secretRedaction: 'disabled',
  dataSync: 'enabled',
  telemetry: 'enabled'
})

const deactivateAccountConfirmKeyword = computed(() => t('user.deactivateAccountConfirmKeyword'))
const canConfirmDeactivation = computed(
  () => deactivateConfirmationInput.value.trim() === deactivateAccountConfirmKeyword.value && !deactivateLoading.value
)

const isUserLoggedIn = computed(() => {
  const token = localStorage.getItem('ctm-token')
  const isSkippedLogin = localStorage.getItem('login-skipped') === 'true'
  try {
    const userInfo = getUserInfo()
    return !!(token && token !== 'guest_token' && !isSkippedLogin && userInfo?.uid)
  } catch (error) {
    logger.error('Failed to read user info', { error: error })
    return false
  }
})

const parsePolicyEnabled = (raw: unknown): boolean | null => {
  if (typeof raw !== 'string') return null
  const normalized = raw.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return null
}
const telemetryPolicyEnabled = parsePolicyEnabled(import.meta.env.RENDERER_TELEMETRY_ENABLED)
const dataSyncPolicyEnabled = parsePolicyEnabled(import.meta.env.RENDERER_DATA_SYNC_ENABLED)
const telemetryPolicyHidden = computed(() => telemetryPolicyEnabled === false)
const dataSyncPolicyHidden = computed(() => dataSyncPolicyEnabled === false)
const deployStatus = computed(() => getDeployStatus())

const secretPatterns = computed(() => [
  {
    name: t('user.ipv4Address'),
    regex: '\\b((25[0-5]|(2[0-4]|1\\d|[1-9]|)\\d)\\.?\\b){4}\\b'
  },
  {
    name: t('user.ipv6Address'),
    regex: '\\b((([0-9A-Fa-f]{1,4}:){1,6}:)|(([0-9A-Fa-f]{1,4}:){7}))([0-9A-Fa-f]{1,4})\\b'
  },
  {
    name: t('user.slackAppToken'),
    regex: '\\bxapp-[0-9]+-[A-Za-z0-9_]+-[0-9]+-[a-f0-9]+\\b'
  },
  {
    name: t('user.phoneNumber'),
    regex: '\\b(\\+\\d{1,2}\\s)?\\(?\\d{3}\\)?[\\s.-]\\d{3}[\\s.-]\\d{4}\\b'
  },
  {
    name: t('user.awsAccessId'),
    regex: '\\b(AKIA|A3T|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{12,}\\b'
  },
  {
    name: t('user.macAddress'),
    regex: '\\b((([a-zA-Z0-9]{2}[-:]){5}([a-zA-Z0-9]{2}))|(([a-zA-Z0-9]{2}:){5}([a-zA-Z0-9]{2})))\\b'
  },
  {
    name: t('user.googleApiKey'),
    regex: '\\bAIza[0-9A-Za-z-_]{35}\\b'
  },
  {
    name: t('user.googleOAuthId'),
    regex: '\\b[0-9]+-[0-9A-Za-z_]{32}\\.apps\\.googleusercontent\\.com\\b'
  },
  {
    name: t('user.githubClassicPersonalAccessToken'),
    regex: '\\bghp_[A-Za-z0-9_]{36}\\b'
  },
  {
    name: t('user.githubFineGrainedPersonalAccessToken'),
    regex: '\\bgithub_pat_[A-Za-z0-9_]{82}\\b'
  },
  {
    name: t('user.githubOAuthAccessToken'),
    regex: '\\bgho_[A-Za-z0-9_]{36}\\b'
  },
  {
    name: t('user.githubUserToServerToken'),
    regex: '\\bghu_[A-Za-z0-9_]{36}\\b'
  },
  {
    name: t('user.githubServerToServerToken'),
    regex: '\\bghs_[A-Za-z0-9_]{36}\\b'
  },
  {
    name: t('user.stripeKey'),
    regex: '\\b(?:r|s)k_(test|live)_[0-9a-zA-Z]{24}\\b'
  },
  {
    name: t('user.firebaseAuthDomain'),
    regex: '\\b([a-z0-9-]){1,30}(\\.firebaseapp\\.com)\\b'
  },
  {
    name: t('user.jsonWebToken'),
    regex: '\\b(ey[a-zA-Z0-9_\\-=]{10,}\\.){2}[a-zA-Z0-9_\\-=]{10,}\\b'
  },
  {
    name: t('user.openaiApiKey'),
    regex: '\\bsk-[a-zA-Z0-9]{48}\\b'
  },
  {
    name: t('user.anthropicApiKey'),
    regex: '\\bsk-ant-api\\d{0,2}-[a-zA-Z0-9\\-]{80,120}\\b'
  },
  {
    name: t('user.fireworksApiKey'),
    regex: '\\bfw_[a-zA-Z0-9]{24}\\b'
  }
])

// True while loadSavedConfig assigns the loaded values, so the deep watcher below
// does not write them straight back to storage.
let isLoadingConfig = false
// False until the stored config has been read once. Saving before that would write
// the form defaults over the stored config. A later reload (sync or reopening the
// page) retries the read.
let hasLoadedConfig = false

const loadSavedConfig = async () => {
  isLoadingConfig = true
  try {
    const rawConfig = await getStoredUserConfigSnapshot()
    const savedConfig = await userConfigStore.getConfig({ strict: true })
    hasLoadedConfig = true
    if (savedConfig) {
      const resolvedDataSync = resolveDataSyncPreference(rawConfig, isUserLoggedIn.value)

      if (!rawConfig?.dataSync && isUserLoggedIn.value) {
        await userConfigStore.saveConfig({
          ...savedConfig,
          dataSync: 'enabled'
        } as any)
      }

      userConfig.value = {
        ...userConfig.value,
        ...savedConfig,
        secretRedaction: (savedConfig.secretRedaction || 'enabled') as 'enabled' | 'disabled',
        dataSync: resolvedDataSync,
        telemetry: ((savedConfig as any).telemetry || 'unset') as 'unset' | 'enabled' | 'disabled'
      } as any
      if (telemetryPolicyEnabled === false) {
        userConfig.value.telemetry = 'disabled'
      }
      if (dataSyncPolicyEnabled === false) {
        userConfig.value.dataSync = 'disabled'
      }
      await saveConfig()
    }
  } catch (error) {
    logger.error('Failed to load config', { error: error })
    notification.error({
      message: t('user.loadConfigFailed'),
      description: t('user.loadConfigFailedDescription')
    })
  } finally {
    await nextTick()
    isLoadingConfig = false
  }
}

// Resolves to false when nothing was stored (config not loaded yet, or the save failed).
const saveConfig = async (): Promise<boolean> => {
  if (!hasLoadedConfig) return false
  try {
    const configToStore = {
      secretRedaction: (userConfig.value.secretRedaction || 'enabled') as 'enabled' | 'disabled',
      dataSync: (userConfig.value.dataSync || 'enabled') as 'enabled' | 'disabled',
      telemetry: ((userConfig.value as any).telemetry || 'unset') as 'unset' | 'enabled' | 'disabled'
    }
    await userConfigStore.saveConfig(configToStore as any)
    return true
  } catch (error) {
    logger.error('Failed to save config', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveConfigFailedDescription')
    })
    return false
  }
}

watch(
  () => userConfig.value,
  async () => {
    if (remoteApplyGuard.isApplying || isLoadingConfig) return
    await saveConfig()
  },
  { deep: true }
)

const reloadConfigOnSync = async () => {
  await loadSavedConfig()
}

onMounted(async () => {
  await loadSavedConfig()
  eventBus.on('userConfigSyncApplied', reloadConfigOnSync)
})

onBeforeUnmount(() => {
  eventBus.off('userConfigSyncApplied', reloadConfigOnSync)
})

const updateTelemetry = async () => {
  try {
    if (telemetryPolicyEnabled === false) {
      userConfig.value.telemetry = 'disabled'
    }
    await window.api.sendToMain({
      type: 'telemetrySetting',
      telemetrySetting: userConfig.value.telemetry as TelemetrySetting
    })

    await saveConfig()
  } catch (error) {
    logger.error('Failed to change telemetry setting', { error: error })
    notification.error({
      message: t('user.telemetryUpdateFailed'),
      description: t('user.telemetryUpdateFailedDescription')
    })
  }
}

const changeSecretRedaction = async () => {
  await saveConfig()
}

const changeDataSync = async () => {
  if (dataSyncPolicyEnabled === false) {
    userConfig.value.dataSync = 'disabled'
    await saveConfig()
    await dataSyncService.disableDataSync()
    return
  }
  const isEnabled = userConfig.value.dataSync === 'enabled'
  if (!(await saveConfig())) {
    // Nothing was stored, so restore the previous choice and leave sync unchanged.
    userConfig.value.dataSync = isEnabled ? 'disabled' : 'enabled'
    return
  }

  try {
    let success = false

    if (isEnabled) {
      success = await dataSyncService.enableDataSync()
    } else {
      success = await dataSyncService.disableDataSync()
    }

    if (success) {
      notification.success({
        message: t('user.dataSyncUpdateSuccess'),
        description: isEnabled ? t('user.dataSyncEnabledSuccess') : t('user.dataSyncDisabledSuccess')
      })
    } else {
      notification.error({
        message: t('user.dataSyncUpdateFailed'),
        description: t('user.retryLater')
      })
    }
  } catch (error) {
    logger.error('Failed to change data sync setting', { error: error })
    notification.error({
      message: t('user.dataSyncUpdateFailed'),
      description: t('user.retryLater')
    })
  }
}

const openDeactivateModal = () => {
  deactivateConfirmationInput.value = ''
  deactivateModalOpen.value = true
}

const closeDeactivateModal = () => {
  if (deactivateLoading.value) return
  deactivateConfirmationInput.value = ''
  deactivateModalOpen.value = false
}

const cleanupLocalAccountState = async () => {
  try {
    if (dataSyncService.getInitializationStatus()) {
      await dataSyncService.disableDataSync()
      dataSyncService.reset()
    } else {
      await chatSyncService.disable()
      chatSyncService.reset()
    }
  } catch (error) {
    logger.error('Failed to clean sync state after account deactivation', { error })
  }

  userStore.deleteInfo()
  removeToken()
  shortcutService.init()
}

const handleDeactivateAccount = async () => {
  if (!canConfirmDeactivation.value) return

  const currentUser = getUserInfo()
  const uid = Number(currentUser?.uid)

  if (!uid) {
    notification.error({
      message: t('user.deactivateAccountFailed'),
      description: t('user.deactivateAccountUserMissing')
    })
    return
  }

  deactivateLoading.value = true

  try {
    await deactivateAccount({ uid })
    await cleanupLocalAccountState()
    deactivateConfirmationInput.value = ''
    deactivateModalOpen.value = false
    notification.success({
      message: t('user.deactivateAccountSuccess'),
      description: t('user.deactivateAccountSuccessDescription')
    })
    await router.push('/login')
  } catch (error: any) {
    logger.error('Failed to deactivate account', { error })
    notification.error({
      message: t('user.deactivateAccountFailed'),
      description: error?.message || t('user.retryLater')
    })
  } finally {
    deactivateLoading.value = false
  }
}
</script>

<style scoped>
.userInfo {
  width: 100%;
  height: 100%;
}

.userInfo-container {
  width: 100%;
  height: 100%;
  background-color: var(--bg-color) !important;
  border-radius: var(--radius-md);
  overflow: hidden;
  padding: 4px;
  box-shadow: var(--shadow-md);
  color: var(--text-color);
}

:deep(.ant-card) {
  height: 100%;
  background-color: var(--bg-color) !important;
}

:deep(.ant-card-body) {
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-color);
}

.custom-form {
  color: var(--text-color);
  align-content: center;
}

.custom-form :deep(.ant-form-item-label) {
  padding-right: 20px;
}

.custom-form :deep(.ant-form-item-label > label) {
  color: var(--text-color);
}

.custom-form :deep(.ant-input),
.custom-form :deep(.ant-input-number),
.custom-form :deep(.ant-radio-wrapper) {
  color: var(--text-color);
}

.custom-form :deep(.ant-input-number) {
  background-color: var(--input-number-bg);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  transition:
    border-color var(--motion-duration-slow) var(--motion-ease),
    box-shadow var(--motion-duration-slow) var(--motion-ease),
    background-color var(--motion-duration-slow) var(--motion-ease);
  width: 100px !important;
}

.custom-form :deep(.ant-input-number:hover),
.custom-form :deep(.ant-input-number:focus),
.custom-form :deep(.ant-input-number-focused) {
  background-color: var(--input-number-hover-bg);
  border-color: var(--primary-color);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 20%, transparent);
}

.custom-form :deep(.ant-input-number-input) {
  height: 32px;
  padding: 4px 8px;
  background-color: transparent;
  color: var(--text-color);
}

.label-text {
  font-size: var(--font-size-xl);
  font-weight: bold;
  line-height: 1.3;
}

.user_my-ant-form-item {
  -webkit-box-sizing: border-box;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  color: rgba(0, 0, 0, 0.65);
  font-size: 30px;
  font-variant: tabular-nums;
  line-height: 1.5;
  list-style: none;
  -webkit-font-feature-settings: 'tnum';
  font-feature-settings: 'tnum';
  margin-bottom: 14px;
  vertical-align: top;
  color: #ffffff;
}

.divider-container {
  width: calc(65%);
  margin: -10px calc(16%);
}

:deep(.right-aligned-wrapper) {
  text-align: right;
  color: #ffffff;
}

.checkbox-md :deep(.ant-checkbox-inner) {
  width: 20px;
  height: 20px;
}

.description-item {
  margin-top: -15px;
  margin-bottom: 14px;
}

.account-management-item {
  margin-top: 18px;
}

.description-item :deep(.ant-form-item-control) {
  margin-left: 0 !important;
  max-width: 100% !important;
}

.description {
  font-size: var(--font-size-xs);
  color: var(--text-color-secondary);
  line-height: 1.4;
  opacity: 0.8;
  text-align: left;
  margin: 0;
  padding: 0;
  word-wrap: break-word;
}

.description a,
.privacy-link {
  color: var(--primary-color);
  text-decoration: none;
  transition: color var(--motion-duration-slow) var(--motion-ease);
}

.description a:hover,
.privacy-link:hover {
  color: var(--primary-color-hover);
  text-decoration: underline;
}

.account-management-section {
  border: 1px solid var(--border-color);
  background-color: var(--bg-color-secondary);
  border-radius: 10px;
  padding: 16px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.account-management-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.account-management-header {
  font-size: var(--font-size-md);
  font-weight: 600;
  color: var(--text-color);
}

.account-management-description {
  margin-right: 8px;
}

.account-management-action {
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
}

.deactivate-account-button {
  width: fit-content;
}

.account-management-section :deep(.ant-btn.ant-btn-dangerous) {
  color: var(--error-color);
  border-color: var(--border-color-light);
  background-color: transparent;
  box-shadow: none;
}

.account-management-section :deep(.ant-btn.ant-btn-dangerous:hover),
.account-management-section :deep(.ant-btn.ant-btn-dangerous:focus) {
  color: #fff;
  border-color: var(--error-color);
  background-color: var(--error-color);
}

.account-management-section :deep(.ant-btn.ant-btn-dangerous[disabled]),
.account-management-section :deep(.ant-btn.ant-btn-dangerous[disabled]:hover) {
  color: var(--text-color-tertiary);
  border-color: var(--border-color);
  background-color: transparent;
}

.deactivate-modal-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.deactivate-modal-description {
  margin: 0;
  color: var(--text-color-secondary);
  line-height: 1.6;
}

.deactivate-modal-content :deep(.ant-input) {
  background-color: var(--bg-color);
  border: 1px solid var(--border-color);
}

.deactivate-modal-content :deep(.ant-input:hover),
.deactivate-modal-content :deep(.ant-input:focus),
.deactivate-modal-content :deep(.ant-input-focused) {
  border-color: var(--error-color);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 12%, transparent);
}

@media (max-width: 768px) {
  .account-management-section {
    align-items: flex-start;
    flex-direction: column;
  }

  .account-management-action {
    width: 100%;
    justify-content: flex-start;
  }
}

.patterns-collapse {
  margin-top: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background-color: var(--bg-color-secondary);
}

.patterns-collapse :deep(.ant-collapse-header) {
  background-color: var(--bg-color-secondary);
  color: var(--text-color);
  padding: 8px 12px;
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.patterns-collapse :deep(.ant-collapse-content-box) {
  padding: 12px;
  background-color: var(--bg-color);
}

.patterns-list {
  max-height: 300px;
  overflow-y: auto;
}

.pattern-item {
  margin-bottom: 8px;
  padding: 8px;
  background-color: var(--bg-color-secondary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.pattern-item:last-child {
  margin-bottom: 0;
}

.pattern-name {
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--text-color);
  margin-bottom: 4px;
}

.pattern-name code {
  background-color: var(--bg-color);
  color: var(--text-color-secondary);
  padding: 2px 4px;
  border-radius: var(--radius-sm);
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
  font-size: var(--font-size-3xs);
  word-break: break-all;
  border: 1px solid var(--border-color);
}
</style>

<style>
.deactivate-account-modal .ant-modal-content {
  background-color: var(--bg-color-secondary) !important;
}

.deactivate-account-modal .ant-modal-header,
.deactivate-account-modal .ant-modal-body,
.deactivate-account-modal .ant-modal-footer {
  background-color: transparent !important;
  color: var(--text-color);
}

.deactivate-account-modal .ant-modal-title,
.deactivate-account-modal .ant-modal-close,
.deactivate-account-modal .ant-modal-close-x,
.deactivate-account-modal .ant-modal-close-icon {
  color: var(--text-color);
}

.deactivate-account-modal .ant-modal-body {
  color: var(--text-color);
}

.deactivate-account-modal .ant-modal-footer {
  margin: 0 !important;
  border-top: none !important;
  padding: 12px 0 !important;
  display: flex !important;
  justify-content: flex-end !important;
}

.deactivate-account-modal .ant-modal-footer .ant-btn {
  background-color: var(--bg-color);
  color: var(--text-color);
  border-color: var(--border-color-light);
  box-shadow: none;
}

.deactivate-account-modal .ant-modal-footer .ant-btn:hover,
.deactivate-account-modal .ant-modal-footer .ant-btn:focus {
  background-color: var(--hover-bg-color);
  color: var(--text-color);
  border-color: var(--border-color-light);
}

.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous:not(.ant-btn-primary),
.deactivate-account-modal .ant-modal-footer .ant-btn-color-dangerous:not(.ant-btn-primary),
.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous.ant-btn-variant-outlined:not(.ant-btn-primary) {
  background-color: transparent;
  color: var(--error-color);
  border-color: color-mix(in srgb, var(--error-color) 45%, transparent);
}

.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous.ant-btn-primary,
.deactivate-account-modal .ant-modal-footer .ant-btn-color-dangerous.ant-btn-primary {
  background-color: var(--error-color);
  color: #ffffff;
  border-color: var(--error-color);
}

.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous:hover,
.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous:focus,
.deactivate-account-modal .ant-modal-footer .ant-btn-color-dangerous:hover,
.deactivate-account-modal .ant-modal-footer .ant-btn-color-dangerous:focus {
  background-color: var(--error-color);
  opacity: 0.85;
  color: #ffffff;
  border-color: var(--error-color);
}

.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous:disabled,
.deactivate-account-modal .ant-modal-footer .ant-btn-dangerous[disabled],
.deactivate-account-modal .ant-modal-footer .ant-btn-color-dangerous:disabled,
.deactivate-account-modal .ant-modal-footer .ant-btn-color-dangerous[disabled] {
  background-color: transparent;
  color: var(--text-color-secondary);
  border-color: var(--border-color-light);
  opacity: 0.72;
}

.deactivate-account-modal .ant-input {
  background-color: var(--bg-color);
  border-color: var(--border-color);
}

.deactivate-account-modal .ant-input:hover,
.deactivate-account-modal .ant-input:focus,
.deactivate-account-modal .ant-input-focused {
  border-color: var(--error-color);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 12%, transparent);
}
</style>
