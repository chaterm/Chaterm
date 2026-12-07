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
            <span class="label-text">{{ $t('common.extensions') }}</span>
          </template>
        </a-form-item>
        <a-form-item
          :label="$t('user.autoCompleteStatus')"
          class="user_my-ant-form-item"
        >
          <a-switch
            :checked="userConfig.autoCompleteStatus === 1"
            class="user_my-ant-form-item-content"
            @change="handleAutoCompleteChange"
          />
        </a-form-item>
        <a-form-item>
          <template #label>
            {{ $t('user.visualVimEditor') }}
          </template>
          <a-switch
            :checked="userConfig.quickVimStatus === 1"
            @change="handleSwitchChange"
          />
        </a-form-item>

        <a-form-item
          :label="$t('user.aliasStatus')"
          class="user_my-ant-form-item"
        >
          <a-switch
            :checked="userConfig.aliasStatus === 1"
            class="user_my-ant-form-item-content"
            @change="(checked) => handleAliasStatusChange(checked)"
          />
        </a-form-item>
        <a-form-item
          :label="$t('user.highlightStatus')"
          class="user_my-ant-form-item"
        >
          <a-switch
            :checked="userConfig.highlightStatus === 1"
            class="user_my-ant-form-item-content"
            @change="handleHighlightChange"
          />
        </a-form-item>

        <!-- Keyword Highlighting Configuration -->
        <a-form-item
          :label="$t('user.keywordHighlight')"
          class="user_my-ant-form-item"
        >
          <a-button
            class="keyword-highlight-config-btn"
            :loading="keywordHighlightConfigLoading"
            @click="openKeywordHighlightConfig"
          >
            {{ $t('user.openConfig') }}
          </a-button>
        </a-form-item>
      </a-form>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import '@xterm/xterm/css/xterm.css'
import { notification } from 'ant-design-vue'
import { userConfigStore, remoteApplyGuard } from '@/services/userConfigStoreService'
import eventBus from '@/utils/eventBus'
import { captureExtensionUsage, ExtensionNames, ExtensionStatus } from '@/utils/telemetry'
import { useI18n } from 'vue-i18n'

const logger = createRendererLogger('settings.extensions')
const { t } = useI18n()

const userConfig = ref({
  autoCompleteStatus: 1,
  vimStatus: false,
  quickVimStatus: 1,
  commonVimStatus: 2,
  aliasStatus: 1,
  highlightStatus: 1
})

const keywordHighlightConfigLoading = ref(false)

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
    const savedConfig = await userConfigStore.getConfig({ strict: true })
    hasLoadedConfig = true
    if (savedConfig) {
      userConfig.value = {
        ...userConfig.value,
        ...savedConfig,
        vimStatus: !(savedConfig.commonVimStatus === 2 && savedConfig.quickVimStatus === 2)
      }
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
      autoCompleteStatus: userConfig.value.autoCompleteStatus,
      vimStatus: userConfig.value.vimStatus,
      quickVimStatus: userConfig.value.quickVimStatus,
      commonVimStatus: userConfig.value.commonVimStatus,
      aliasStatus: userConfig.value.aliasStatus,
      highlightStatus: userConfig.value.highlightStatus
    }

    await userConfigStore.saveConfig(configToStore)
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
  async (newValue, oldValue) => {
    if (remoteApplyGuard.isApplying || isLoadingConfig) return
    if (oldValue && newValue.aliasStatus !== oldValue.aliasStatus) {
      return
    }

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

const handleAutoCompleteChange = async (checked) => {
  const newValue = checked ? 1 : 2
  userConfig.value.autoCompleteStatus = newValue

  const status = checked ? ExtensionStatus.ENABLED : ExtensionStatus.DISABLED
  await captureExtensionUsage(ExtensionNames.AUTO_COMPLETE, status)
}

const handleSwitchChange = async (value) => {
  userConfig.value.quickVimStatus = value ? 1 : 2

  const status = value ? ExtensionStatus.ENABLED : ExtensionStatus.DISABLED
  await captureExtensionUsage(ExtensionNames.VIM_EDITOR, status)
}

const handleAliasStatusChange = async (checked) => {
  const newValue = checked ? 1 : 2
  const previousValue = userConfig.value.aliasStatus
  userConfig.value.aliasStatus = newValue

  try {
    if (!(await saveConfig())) {
      // Nothing was stored, so restore the switch and do not announce the change.
      userConfig.value.aliasStatus = previousValue
      return
    }
    eventBus.emit('aliasStatusChanged', newValue)

    const status = checked ? ExtensionStatus.ENABLED : ExtensionStatus.DISABLED
    await captureExtensionUsage(ExtensionNames.ALIAS, status)
  } catch (error) {
    logger.error('Failed to save alias status', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.saveAliasStatusFailed')
    })
  }
}

const handleHighlightChange = async (checked) => {
  const newValue = checked ? 1 : 2
  userConfig.value.highlightStatus = newValue

  const status = checked ? ExtensionStatus.ENABLED : ExtensionStatus.DISABLED
  await captureExtensionUsage(ExtensionNames.HIGHLIGHT, status)
}

// Handle opening keyword highlight configuration file
const openKeywordHighlightConfig = async () => {
  try {
    keywordHighlightConfigLoading.value = true
    // Open tab via eventBus
    eventBus.emit('open-user-tab', 'keywordHighlightEditor')
  } catch (error) {
    logger.error('Failed to open keyword highlight config editor', { error: error })
    notification.error({
      message: t('user.error'),
      description: t('user.openConfigFailed')
    })
  } finally {
    keywordHighlightConfigLoading.value = false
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
  background-color: var(--bg-color);
  border-radius: var(--radius-md);
  overflow: hidden;
  padding: 4px;
  box-shadow: var(--shadow-md);
  color: var(--text-color);
}

:deep(.ant-card) {
  height: 100%;
}

:deep(.ant-card-body) {
  height: 100%;
  display: flex;
  flex-direction: column;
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

.custom-form :deep(.ant-form-item) {
  margin-bottom: 14px !important;
}

.custom-form :deep(.ant-input),
.custom-form :deep(.ant-input-password input) {
  color: var(--text-color);
  border-color: var(--border-color);
  background-color: var(--bg-color-secondary);
}

.custom-form :deep(.ant-input-number-handler-wrap) {
  display: none;
}

.custom-form :deep(.ant-input-number-input) {
  padding-right: 0;
  color: var(--text-color);
  background-color: var(--bg-color-secondary);
}

.custom-form :deep(.ant-radio-wrapper) {
  color: var(--text-color);
}

.custom-form :deep(.ant-badge-status-success .ant-badge-status-dot) {
  background-color: var(--success-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--success-color) 10%, transparent);
}

.custom-form :deep(.ant-badge-status-error .ant-badge-status-dot) {
  background-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 10%, transparent);
}

.custom-form :deep(.ant-badge-status-text) {
  color: var(--text-color);
}

.custom-form :deep(.ant-radio-wrapper) {
  color: var(--text-color);
}

.custom-form :deep(.ant-form-item-explain-error) {
  color: var(--error-color);
}

.custom-form :deep(.ant-form-item-required::before) {
  color: var(--error-color);
}

.user_my-ant-form-item {
  -webkit-box-sizing: border-box;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  color: var(--text-color);
  font-size: 30px;
  font-variant: tabular-nums;
  line-height: 1.5;
  list-style: none;
  -webkit-font-feature-settings: 'tnum';
  font-feature-settings: 'tnum';
  vertical-align: top;
}

.user_avatar {
  margin: 0 auto;
  width: 104px;
  height: 104px;
  margin-bottom: 20px;
  border-radius: 50%;
  overflow: hidden;

  img {
    height: 100%;
    width: 100%;
  }
}

.registration_type {
  text-align: center;
  font-weight: bold;
}

.divider-container {
  width: calc(65%);
  margin: -10px calc(16%);
}

:deep(.right-aligned-wrapper) {
  text-align: right;
  color: var(--text-color);
}

.label-text {
  font-size: var(--font-size-xl);
  font-weight: bold;
  line-height: 1.3;
}

.checkbox-md :deep(.ant-checkbox-inner) {
  width: 20px;
  height: 20px;
}

.keyword-highlight-config-btn {
  width: 100px;
  background-color: var(--bg-color-octonary) !important;
  color: var(--text-color) !important;
  border: none !important;
  box-shadow: none !important;
  transition: background var(--motion-duration-base) var(--motion-ease);
}

.keyword-highlight-config-btn:hover,
.keyword-highlight-config-btn:focus {
  background-color: var(--bg-color-novenary) !important;
  color: var(--text-color) !important;
}

.theme-light .keyword-highlight-config-btn {
  background-color: #e2e8f0 !important;
  border-color: var(--border-color) !important;
  color: var(--text-color) !important;
}

.theme-light .keyword-highlight-config-btn:hover,
.theme-light .keyword-highlight-config-btn:focus {
  background-color: #cbd5e1 !important;
  border-color: #cbd5e1 !important;
  color: var(--text-color) !important;
}
</style>
