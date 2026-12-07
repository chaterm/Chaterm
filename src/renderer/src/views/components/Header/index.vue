<template>
  <div class="term_tab">
    <div class="term_tab_left">
      <div
        class="mode-switcher"
        :class="{ 'mode-switcher-mac': platform.includes('darwin') }"
      >
        <div
          class="mode-segmented"
          :class="`mode-segmented-${currentMode}`"
          role="tablist"
        >
          <span class="mode-segmented-thumb"></span>
          <a-tooltip
            v-for="mode in modeOptions"
            :key="mode.key"
            :title="t(mode.labelKey)"
          >
            <button
              type="button"
              role="tab"
              class="mode-button"
              :class="{ active: currentMode === mode.key }"
              :aria-selected="currentMode === mode.key"
              :aria-label="t(mode.labelKey)"
              @click="handleModeSelect(mode.key)"
            >
              <component :is="mode.icon" />
            </button>
          </a-tooltip>
        </div>
      </div>
    </div>
    <div class="term_tab_Info">
      <div
        v-if="!enterpriseUpdateDisabled && updateStore.phase === 'ready'"
        class="update-badge"
        @click="updateStore.install"
      >
        <div class="update-icon">
          <ArrowDownOutlined />
        </div>
        <span class="update-text">{{ t('update.clickUpdate') }}</span>
        <div class="update-arrow">
          <RightOutlined />
        </div>
      </div>
      <div
        v-if="currentMode === 'agents'"
        class="toggle-right-btn"
        @click="toggleAgentsSidebarLeft('agentsLeft')"
      >
        <img
          v-if="isAgentsLeftSidebarCollapsed"
          src="@/assets/menu/left_bar_open.svg"
          alt=""
          :class="platform.includes('darwin') ? 'sidebar-toggle-icon_mac' : 'sidebar-toggle-icon'"
        />
        <img
          v-else
          src="@/assets/menu/left_bar_close.svg"
          alt=""
          :class="platform.includes('darwin') ? 'sidebar-toggle-icon_mac' : 'sidebar-toggle-icon'"
        />
      </div>
      <div
        v-if="currentMode !== 'agents'"
        class="toggle-right-btn"
        @click="toggleSidebarLeft('left')"
      >
        <img
          v-if="isLeftSidebarCollapsed"
          src="@/assets/menu/left_bar_open.svg"
          alt=""
          :class="platform.includes('darwin') ? 'sidebar-toggle-icon_mac' : 'sidebar-toggle-icon'"
        />
        <img
          v-else
          src="@/assets/menu/left_bar_close.svg"
          alt=""
          :class="platform.includes('darwin') ? 'sidebar-toggle-icon_mac' : 'sidebar-toggle-icon'"
        />
      </div>
      <div
        v-if="currentMode !== 'agents'"
        class="toggle-right-btn"
        data-onboarding-id="right-ai-toggle"
        @click="toggleSidebarRight('right')"
      >
        <img
          v-if="isRightSidebarCollapsed"
          src="@/assets/menu/right_bar_open.svg"
          alt=""
          :class="platform.includes('darwin') ? 'sidebar-toggle-icon_mac' : 'sidebar-toggle-icon'"
        />
        <img
          v-else
          src="@/assets/menu/right_bar_close.svg"
          alt=""
          :class="platform.includes('darwin') ? 'sidebar-toggle-icon_mac' : 'sidebar-toggle-icon'"
        />
      </div>
      <TitleBar />
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref, onMounted, getCurrentInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDownOutlined, RightOutlined, RobotOutlined, CodeOutlined } from '@ant-design/icons-vue'
import { useDeviceStore } from '@/store/useDeviceStore'
import { useUpdateStore } from '@/store/updateStore'
import { userConfigStore } from '@/services/userConfigStoreService'
import { isEnterpriseDeployEnabled } from '@/utils/edition'
import TitleBar from './titleBar.vue'

import eventBus from '@/utils/eventBus'

const api = window.api as any
const { t } = useI18n()
const logger = createRendererLogger('header')

const platform = ref<string>('')
const deviceStore = useDeviceStore()
const updateStore = useUpdateStore()
const instance = getCurrentInstance()!
const { appContext } = instance

const isLeftSidebarCollapsed = ref(true)
const isRightSidebarCollapsed = ref(false)
const isAgentsLeftSidebarCollapsed = ref(true)
const currentMode = ref<'terminal' | 'agents'>('terminal')
const emit = defineEmits(['toggle-sidebar', 'mode-change'])
const enterpriseUpdateDisabled = isEnterpriseDeployEnabled()
const modeOptions: { key: 'terminal' | 'agents'; labelKey: string; icon: typeof CodeOutlined }[] = [
  { key: 'terminal', labelKey: 'common.terminalMode', icon: CodeOutlined },
  { key: 'agents', labelKey: 'common.agentsMode', icon: RobotOutlined }
]
const toggleSidebarRight = (params) => {
  emit('toggle-sidebar', params)
  isRightSidebarCollapsed.value = !isRightSidebarCollapsed.value
}

const toggleSidebarLeft = (params: 'left' | 'right') => {
  emit('toggle-sidebar', params)
}

const toggleAgentsSidebarLeft = (params: 'agentsLeft') => {
  emit('toggle-sidebar', params)
}

const switchIcon = (dir, value) => {
  if (dir == 'left') {
    isLeftSidebarCollapsed.value = value
  } else if (dir == 'right') {
    isRightSidebarCollapsed.value = value
  } else if (dir == 'agentsLeft') {
    isAgentsLeftSidebarCollapsed.value = value
  }
}
const handleModeChange = async (mode: 'terminal' | 'agents') => {
  currentMode.value = mode
  emit('mode-change', mode)

  // Update default layout in user config
  try {
    await userConfigStore.saveConfig({ defaultLayout: mode })
    // Notify settings page to update display
    eventBus.emit('defaultLayoutChanged', mode)
  } catch (error) {
    logger.error('Failed to update default layout', { error: error })
  }
}

const handleModeSelect = async (mode: 'terminal' | 'agents') => {
  if (mode === currentMode.value) return
  await handleModeChange(mode)
}

defineExpose({
  switchIcon,
  setMode: (mode: 'terminal' | 'agents') => {
    currentMode.value = mode
  }
})

onMounted(async () => {
  platform.value = await api.getPlatform()
  try {
    const localIP = await api.getLocalIP()
    deviceStore.setDeviceIp(localIP)
  } catch (error) {
    logger.error('Failed to obtain IP address', { error: error })
  }
  try {
    const macAddress = await api.getMacAddress()
    deviceStore.setMacAddress(macAddress)
  } catch (error) {
    logger.error('Failed to obtain MAC address', { error: error })
  }
  const userConfig = await userConfigStore.getConfig()
  logger.debug('User config loaded on mount')
  appContext.config.globalProperties.$i18n.locale = userConfig.language
  eventBus.on('updateRightIcon', (value: boolean) => {
    isRightSidebarCollapsed.value = value
  })
  updateStore.start()
})
</script>
<style lang="less">
.term_tab {
  height: 28px;
  width: 100%;
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--splitter-color);
  justify-content: space-between;
  -webkit-app-region: drag;
  .term_logo_content {
    width: 18px;
    height: 18px;
    margin-left: 8px;
    .term_logo {
      width: 100%;
      height: 100%;
    }
  }
}

.term_tab_left {
  height: 100%;
  display: flex;
  align-items: center;
  position: relative;
  flex-shrink: 0;

  .mode-switcher {
    -webkit-app-region: no-drag;
    display: flex;
    align-items: center;

    // Two-segment control: the thumb slides under the selected mode. Kept
    // monochrome so the title bar carries no accent color.
    .mode-segmented {
      position: relative;
      display: flex;
      align-items: center;
      height: 20px;
      padding: 2px;
      margin: 0 4px;
      border-radius: var(--radius-md);
      background-color: var(--hover-bg-color);
    }

    .mode-segmented-thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 26px;
      height: 16px;
      border-radius: var(--radius-sm);
      background-color: var(--active-bg-color);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
      transition: transform var(--motion-duration-base) var(--motion-ease);
    }

    .mode-segmented-agents .mode-segmented-thumb {
      transform: translateX(26px);
    }

    .mode-button {
      position: relative;
      width: 26px;
      height: 16px;
      padding: 0;
      border: none;
      background: transparent;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--text-color-tertiary);
      transition: color var(--motion-duration-base) var(--motion-ease);

      .anticon {
        font-size: var(--font-size-xs);
        line-height: 1;
      }

      &:hover,
      &.active {
        color: var(--text-color);
      }
    }

    &.mode-switcher-mac {
      padding-left: 78px; // Reserve space for macOS window controls (close, minimize, maximize)
    }
  }
}

.term_tab_Info {
  height: 100%;
  flex: 1;
  display: flex;
  align-items: center;
  position: relative;
  justify-content: flex-end;

  .update-badge {
    -webkit-app-region: no-drag;
    margin-right: 20px;
    padding: 2px 5px;
    background: var(--hover-bg-color);
    border-radius: var(--radius-lg);
    font-size: var(--font-size-3xs);
    font-weight: 500;
    color: var(--text-color);
    display: flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;

    .update-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      border: 2px solid var(--primary-color);
      font-size: 7px;
      flex-shrink: 0;
    }

    .update-text {
      font-size: var(--font-size-2xs);
      white-space: nowrap;
    }

    .update-arrow {
      display: flex;
      align-items: center;
      color: #999999;
      font-size: var(--font-size-3xs);
    }
  }
  .toggle-right-btn {
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color var(--motion-duration-base) var(--motion-ease);
    background: transparent;
    border-radius: var(--radius-sm);
    margin-right: 4px;
    -webkit-app-region: no-drag;
    &:hover {
      background: var(--hover-bg-color);
    }

    &:active {
      background: var(--active-bg-color);
    }
  }

  .sidebar-toggle-icon,
  .sidebar-toggle-icon_mac {
    width: 16px;
    height: 16px;
    display: block;
    opacity: 0.45;
    transition: opacity var(--motion-duration-base) var(--motion-ease);
    filter: var(--icon-filter);
  }

  .toggle-right-btn:hover {
    .sidebar-toggle-icon,
    .sidebar-toggle-icon_mac {
      opacity: 0.6;
    }
  }

  .ip-display {
    color: #4caf50;
    font-family: 'Courier New', monospace;
    font-size: 0.9em;
    margin-right: 18px;
  }

  .logout {
    color: var(--text-color);
    font-family: 'Courier New', monospace;
    font-size: 0.9em;
    cursor: pointer;
    line-height: 34px;
    margin: 0;
    margin-right: 18px;
  }
}
</style>
