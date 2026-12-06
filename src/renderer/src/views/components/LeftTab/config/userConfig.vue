<template>
  <div class="user-config">
    <div class="user-config-title"> {{ $t('common.userConfig') }}</div>
    <a-divider style="border-color: var(--border-color); margin: 0 0 0 0" />
    <div class="tabs-container">
      <div
        class="settings-side-nav-target"
        data-onboarding-id="settings-side-nav"
      ></div>
      <a-tabs
        v-model:active-key="activeKey"
        tab-position="left"
        class="user-config-tab"
      >
        <a-tab-pane
          key="0"
          force-render
          type="card"
        >
          <template #tab>
            <span
              class="settings-tab-label"
              data-onboarding-id="settings-general-tab"
            >
              <SettingsNavIcon name="general" />
              <span>{{ $t('user.general') }}</span>
            </span>
          </template>
          <General />
        </a-tab-pane>
        <a-tab-pane
          key="1"
          force-render
          type="card"
        >
          <template #tab>
            <span
              class="settings-tab-label"
              data-onboarding-id="settings-terminal-tab"
            >
              <SettingsNavIcon name="terminal" />
              <span>{{ $t('user.terminal') }}</span>
            </span>
          </template>
          <Terminal />
        </a-tab-pane>
        <a-tab-pane
          key="2"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="extensions" />
              <span>{{ $t('user.extensions') }}</span>
            </span>
          </template>
          <Extensions />
        </a-tab-pane>
        <a-tab-pane
          key="3"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="models" />
              <span>{{ $t('user.models') }}</span>
            </span>
          </template>
          <Model />
        </a-tab-pane>
        <a-tab-pane
          v-if="deployStatus === 0"
          key="4"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="billing" />
              <span>{{ $t('user.billing') }}</span>
            </span>
          </template>
          <Billing />
        </a-tab-pane>
        <a-tab-pane
          key="5"
          type="card"
        >
          <template #tab>
            <span
              class="settings-tab-label"
              data-onboarding-id="settings-ai-preferences-tab"
            >
              <SettingsNavIcon name="aiPreferences" />
              <span>{{ $t('user.aiPreferences') }}</span>
            </span>
          </template>
          <AI />
        </a-tab-pane>
        <a-tab-pane
          key="6"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="mcp" />
              <span>{{ $t('mcp.title') }}</span>
            </span>
          </template>
          <Mcp />
        </a-tab-pane>
        <a-tab-pane
          key="8"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="rules" />
              <span>{{ $t('user.rules') }}</span>
            </span>
          </template>
          <Rules />
        </a-tab-pane>
        <a-tab-pane
          key="9"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="shortcuts" />
              <span>{{ $t('user.shortcuts') }}</span>
            </span>
          </template>
          <Shortcuts />
        </a-tab-pane>
        <a-tab-pane
          key="13"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="trustedDevices" />
              <span>{{ $t('user.trustedDevices') }}</span>
            </span>
          </template>
          <TrustedDevices :is-active="activeKey === '13'" />
        </a-tab-pane>
        <a-tab-pane
          key="10"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="privacy" />
              <span>{{ $t('user.privacy') }}</span>
            </span>
          </template>
          <Privacy />
        </a-tab-pane>
        <a-tab-pane
          key="11"
          type="card"
        >
          <template #tab>
            <span class="settings-tab-label">
              <SettingsNavIcon name="about" />
              <span>{{ $t('user.about') }}</span>
            </span>
          </template>
          <About />
        </a-tab-pane>
        <a-tab-pane
          key="12"
          type="card"
        >
          <template #tab>
            <span class="documentation-tab-label">
              <SettingsNavIcon name="documentation" />
              {{ $t('user.documentation') }}
              <ExportOutlined class="export-outlined-icon" />
            </span>
          </template>
          <div></div>
        </a-tab-pane>
      </a-tabs>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import General from '@/views/components/LeftTab/setting/general.vue'
import Terminal from '@/views/components/LeftTab/setting/terminal.vue'
import Extensions from '@/views/components/LeftTab/setting/extensions.vue'
import AI from '@/views/components/LeftTab/setting/ai.vue'
import Billing from '@/views/components/LeftTab/setting/billing.vue'
import Model from '@/views/components/LeftTab/setting/model.vue'
import Shortcuts from '@/views/components/LeftTab/setting/shortcuts.vue'
import Privacy from '@/views/components/LeftTab/setting/privacy.vue'
import TrustedDevices from '@/views/components/LeftTab/setting/trustedDevices.vue'
import Rules from '@/views/components/LeftTab/setting/rules.vue'
import About from '@/views/components/LeftTab/setting/about.vue'
import Mcp from '@/views/components/LeftTab/setting/mcp.vue'
import { ExportOutlined } from '@ant-design/icons-vue'
import SettingsNavIcon from '@/views/components/LeftTab/setting/SettingsNavIcon.vue'
import eventBus from '@/utils/eventBus'
import { getDeployStatus, getDocsBaseUrl } from '@/utils/edition'

const activeKey = ref('0')

const deployStatus = getDeployStatus()

const switchToTerminalTab = () => {
  activeKey.value = '1'
}

const switchToGeneralSettingsTab = () => {
  activeKey.value = '0'
}

const switchToModelSettingsTab = () => {
  activeKey.value = '3'
}

const switchToAiPreferencesTab = () => {
  activeKey.value = '5'
}

// Watch for documentation tab click and redirect
watch(activeKey, (newKey) => {
  if (newKey === '12') {
    const baseUrl = getDocsBaseUrl()
    window.open(`${baseUrl}/`, '_blank')
    // Reset to previous tab or default tab after opening documentation
    activeKey.value = '0'
  }
})

onMounted(() => {
  eventBus.on('switchToGeneralSettingsTab', switchToGeneralSettingsTab)
  eventBus.on('switchToTerminalTab', switchToTerminalTab)
  eventBus.on('switchToModelSettingsTab', switchToModelSettingsTab)
  eventBus.on('switchToAiPreferencesTab', switchToAiPreferencesTab)
})

onBeforeUnmount(() => {
  eventBus.off('switchToGeneralSettingsTab', switchToGeneralSettingsTab)
  eventBus.off('switchToTerminalTab', switchToTerminalTab)
  eventBus.off('switchToModelSettingsTab', switchToModelSettingsTab)
  eventBus.off('switchToAiPreferencesTab', switchToAiPreferencesTab)
})
</script>

<style lang="less" scoped>
.user-config {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-color);
}

.user-config-title {
  line-height: 30px;
  font-size: var(--font-size-lg);
  font-weight: 600;
  margin-left: 10px;
  flex-shrink: 0;
  color: var(--text-color);
}

.tabs-container {
  flex: 1;
  position: relative;
  overflow: hidden;
}

.settings-side-nav-target {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 120px;
  pointer-events: none;
}

.user-config-tab {
  color: var(--text-color);
  height: 100%;

  :deep(.ant-tabs) {
    height: 100%;
  }

  :deep(.ant-tabs-content) {
    height: 100%;
  }

  :deep(.ant-tabs-nav) {
    height: 100%;
    width: 120px;
    background-color: var(--bg-color);

    &::before {
      display: none;
    }
  }

  :deep(.ant-tabs-content-holder) {
    height: 100%;
    overflow: auto;
    background-color: var(--bg-color);

    &::-webkit-scrollbar {
      display: none;
    }

    -ms-overflow-style: none;
    scrollbar-width: none;
  }

  :deep(.ant-tabs-tabpane) {
    padding-left: 0 !important;
    height: 100%;
    overflow: auto;
    background-color: var(--bg-color);

    &::-webkit-scrollbar {
      display: none;
    }

    -ms-overflow-style: none;
    scrollbar-width: none;
  }

  :deep(.ant-tabs-nav-list) {
    border-right: 1px solid var(--bg-color);
    height: 100%;
  }

  :deep(.ant-tabs-tab) {
    padding: 4px 10px !important;
    margin: 0 !important;
    min-height: 30px;
    font-size: var(--font-size-sm);
    color: var(--text-color-secondary);
    border-radius: var(--radius-md);

    &:hover {
      background-color: var(--hover-bg-color);
    }
  }

  :deep(.ant-tabs-tab-active) {
    background-color: var(--hover-bg-color);
    .ant-tabs-tab-btn {
      color: var(--primary-color) !important;
    }
  }

  :deep(.ant-tabs-content-holder) {
    height: 100%;
    overflow: auto;
  }

  :deep(.ant-tabs-tabpane) {
    height: 100%;
  }
}

// Compact density shared by every settings page. The pages keep their own layout;
// this only tightens titles, row spacing and control heights so they all match.
.user-config-tab :deep(.ant-tabs-tabpane) {
  font-size: var(--font-size-sm);

  // Limit the reading width: on a wide window a label and its control would
  // otherwise sit at opposite edges of the pane. The About page centers itself.
  > :not(.about-container) {
    max-width: 760px;
  }

  // Page and section titles
  .label-text,
  .section-header h3 {
    font-size: 15px;
    font-weight: bold;
  }

  // Same offset as the first .label-text of the form-based pages, so the title
  // does not move when switching between settings pages.
  .section-header {
    margin-top: 16px;
    margin-bottom: 8px;
    margin-left: 20px;
  }

  .section-header .section-description {
    margin-top: 2px;
    font-size: var(--font-size-xs);
  }

  .ant-card-body {
    padding: 8px 16px;
  }

  // Form rows
  .ant-form-item,
  .custom-form .ant-form-item {
    margin-bottom: 4px !important;
  }

  .ant-form-item-label > label {
    height: 28px;
    font-size: var(--font-size-sm);
  }

  .ant-form-item-control-input {
    min-height: 28px;
  }

  // Descriptions sit right under the row they explain.
  .custom-form .description-item,
  .custom-form .telemetry-description-item {
    margin-top: -6px;
    margin-bottom: 6px !important;
  }

  .editor-settings-section {
    margin-top: 16px;
  }

  // Controls
  .ant-select-single:not(.ant-select-customize-input) .ant-select-selector {
    height: 26px;
  }

  .ant-select-single .ant-select-selector .ant-select-selection-item,
  .ant-select-single .ant-select-selector .ant-select-selection-placeholder {
    font-size: var(--font-size-sm);
    line-height: 24px;
  }

  .ant-select-single {
    height: 26px;
    font-size: var(--font-size-sm);
  }

  .ant-select-single .ant-select-selector .ant-select-selection-search-input {
    height: 24px;
    font-size: var(--font-size-sm);
  }

  .ant-input-number {
    font-size: var(--font-size-sm);
  }

  .ant-input-number .ant-input-number-input {
    height: 24px;
    padding: 0 8px;
  }

  .ant-input,
  .ant-input-affix-wrapper,
  .ant-radio-wrapper,
  .ant-checkbox-wrapper {
    font-size: var(--font-size-sm);
  }

  .ant-input:not(textarea),
  .ant-input-affix-wrapper {
    padding-top: 2px;
    padding-bottom: 2px;
  }

  .ant-btn:not(.ant-btn-sm):not(.ant-btn-icon-only):not(.ant-btn-circle):not(.ant-btn-text):not(.ant-btn-link) {
    height: 26px;
    padding: 0 12px;
    font-size: var(--font-size-sm);
    line-height: 24px;
  }

  // AI preferences, models, rules
  .setting-item {
    margin-bottom: 4px;
  }

  .setting-description,
  .setting-description-no-padding {
    margin-top: 2px;
  }

  .model-list {
    gap: 2px;
  }

  .add-model-switch {
    margin-top: 8px;
    margin-bottom: 8px;
  }

  // Shortcuts
  .shortcuts-container .table-row {
    padding: 2px 6px;
  }

  .shortcuts-container .shortcut-display {
    min-height: 24px;
  }

  .shortcuts-container .key-chip {
    height: 20px;
  }

  .shortcuts-container .action-name {
    font-size: var(--font-size-sm);
  }

  // MCP
  .mcp-container .mcp-toolbar-card {
    margin-bottom: 8px;
  }

  .mcp-container .toolbar-title {
    font-size: var(--font-size-md);
  }

  .mcp-container .server-list {
    gap: 8px;
  }

  .mcp-container .server-list .ant-collapse-header {
    padding: 8px 12px !important;
  }

  // About
  .about-container .about-update-btn-wrapper {
    margin-top: 16px;
  }

  .about-container .about-update-btn {
    height: 30px;
    font-size: var(--font-size-sm);
  }

  .about-container .log-diagnostics {
    margin-top: 16px;
  }

  .about-container .log-diagnostics,
  .about-container .feedback-section {
    padding: 12px;
  }
}

.documentation-tab-label {
  display: flex;
  align-items: center;
}

.settings-tab-label {
  display: inline-flex;
  align-items: center;
}

.export-outlined-icon {
  font-size: var(--font-size-xs);
  opacity: 0.4;
  color: var(--text-color-secondary);
}
</style>
