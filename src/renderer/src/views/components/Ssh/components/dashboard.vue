<template>
  <div class="dashboard-container">
    <div class="dashboard-content">
      <div class="hero">
        <img
          class="logo"
          :src="logoSrc"
          alt="logo"
        />
      </div>
      <section
        v-if="recentHosts.length > 0"
        class="recent-list"
      >
        <div class="section-title">{{ t('common.recentConnections') }}</div>
        <div class="panel">
          <button
            v-for="host in recentHosts"
            :key="host.key"
            type="button"
            class="row recent-item"
            @click="openRecentHost(host)"
          >
            <span class="row-icon"><LaptopOutlined /></span>
            <span class="recent-name">{{ host.title }}</span>
            <span
              v-if="hostSubtitle(host)"
              class="recent-address"
              >{{ hostSubtitle(host) }}</span
            >
            <ArrowRightOutlined class="row-arrow" />
          </button>
        </div>
      </section>
      <section class="shortcuts-list">
        <div class="section-title">{{ t('user.shortcuts') }}</div>
        <div class="panel">
          <button
            v-for="shortcut in shortcuts"
            :key="shortcut.id"
            type="button"
            class="row shortcut-item"
            @click="handleShortcutClick(shortcut.id)"
          >
            <span class="row-icon"><component :is="SHORTCUT_ICONS[shortcut.id]" /></span>
            <span class="shortcut-description">{{ shortcut.description }}</span>
            <span class="shortcut-key">
              <kbd
                v-for="key in shortcut.keys"
                :key="key"
                class="key"
                >{{ key }}</kbd
              >
            </span>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { shortcutActions, shortcutHintKeys } from '@/config/shortcutActions'
import { shortcutService } from '@/services/shortcutService'
import type { ShortcutConfig } from '@/services/userConfigStoreService'
import { useI18n } from 'vue-i18n'
import {
  ArrowRightOutlined,
  CodeOutlined,
  DatabaseOutlined,
  LaptopOutlined,
  MessageOutlined,
  SearchOutlined,
  SettingOutlined,
  SwapOutlined
} from '@ant-design/icons-vue'
import eventBus from '@/utils/eventBus'
import { getDefaultBrandingConfig, loadBrandingConfig } from '@/utils/branding'
import { collectRecentHosts, hostSubtitle, type QuickJumpHostNode } from '@/components/global/quick-jump/quickJumpItems'

const logger = createRendererLogger('ssh.dashboard')
const brandingConfig = ref(getDefaultBrandingConfig())

// Reactive theme tracking
const isDark = ref(document.documentElement.className.includes('theme-dark'))

const logoSrc = computed(() => (isDark.value ? brandingConfig.value.logoDarkUrl : brandingConfig.value.logoLightUrl))

const { t } = useI18n()

// Store current shortcuts configuration
const currentShortcuts = ref<ShortcutConfig | null>(null)

// Detect if it's Mac system
const isMac = computed(() => {
  return navigator.platform.toUpperCase().indexOf('MAC') >= 0
})

// Load shortcuts configuration
const loadShortcuts = async () => {
  try {
    currentShortcuts.value = shortcutService.getShortcuts()
  } catch (error) {
    logger.error('Failed to load shortcuts', { error: error })
  }
}

// Get current shortcut for an action
const getCurrentShortcut = (actionId: string): string => {
  return currentShortcuts.value?.[actionId] || ''
}

// The shortcuts to display, in order, each with the icon that leads its row.
const SHORTCUT_ICONS: Record<string, typeof LaptopOutlined> = {
  sendOrToggleAi: MessageOutlined,
  toggleLeftSidebar: DatabaseOutlined,
  quickJump: SearchOutlined,
  openSettings: SettingOutlined,
  openCommandDialog: CodeOutlined,
  toggleLayout: SwapOutlined
}

const shortcuts = computed(() => {
  return Object.keys(SHORTCUT_ICONS)
    .map((id) => {
      const action = shortcutActions.find((a) => a.id === id)
      if (!action) return null

      // Get user-configured shortcut or fallback to default
      const userShortcut = getCurrentShortcut(id)
      const shortcutKey = userShortcut || (isMac.value ? action.defaultKey.mac : action.defaultKey.other)

      // Use shortcutService to format the shortcut consistently with settings page
      const formattedShortcut = shortcutService.formatShortcut(shortcutKey, id)
      const keys = formattedShortcut.split('+').map((k) => k.trim())
      // Get i18n key for this shortcut hint
      const hintKey = shortcutHintKeys[id as keyof typeof shortcutHintKeys]
      const description = hintKey ? t(`shortcuts.hints.${hintKey}`) : ''

      return {
        id,
        keys,
        description
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
})

// The most recently connected hosts, so an empty workspace offers a way back into a session.
const RECENT_HOST_LIMIT = 3
const recentHosts = ref<QuickJumpHostNode[]>([])

const loadRecentHosts = async () => {
  try {
    const trees = await Promise.all(
      ['person', 'organization'].map(async (param) => {
        const res = await window.api.getLocalAssetRoute({ searchType: 'tree', params: [param] })
        return (res?.data?.routers || []) as QuickJumpHostNode[]
      })
    )
    recentHosts.value = collectRecentHosts(trees).slice(0, RECENT_HOST_LIMIT)
  } catch (error) {
    logger.error('Failed to load recent hosts', { error })
  }
}

// Same events the asset tree and the quick jump palette emit to open a host.
const openRecentHost = (host: QuickJumpHostNode) => {
  eventBus.emit('currentClickServer', host)
  eventBus.emit('getAllOpenedHosts')
}

// Handle shortcut click event
const handleShortcutClick = (actionId: string) => {
  const action = shortcutActions.find((a) => a.id === actionId)
  if (action && action.handler) {
    action.handler()
  }
}

// Load shortcuts on component mount
onMounted(() => {
  loadShortcuts()
  void loadRecentHosts()
  void loadBrandingConfig().then((config) => {
    brandingConfig.value = config
  })

  // Observe theme changes on document.documentElement
  const observer = new MutationObserver(() => {
    isDark.value = document.documentElement.className.includes('theme-dark')
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })

  // Listen for window focus to refresh shortcuts when user returns from settings
  const handleWindowFocus = () => {
    loadShortcuts()
  }

  window.addEventListener('focus', handleWindowFocus)

  // Cleanup listeners on unmount
  onUnmounted(() => {
    observer.disconnect()
    window.removeEventListener('focus', handleWindowFocus)
  })
})
</script>

<style lang="less" scoped>
.dashboard-container {
  display: flex;
  height: 100%;
  padding: 32px 24px;
  overflow-y: auto;
}

// Auto margins center the content and, unlike align-items, keep its top reachable
// by scrolling when the window is shorter than the content.
.dashboard-content {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  max-width: 440px;
  margin: auto;

  > * {
    animation: dashboard-rise var(--motion-duration-slow) var(--motion-ease) backwards;
  }

  > :nth-child(2) {
    animation-delay: 0.05s;
  }

  > :nth-child(3) {
    animation-delay: 0.1s;
  }
}

@keyframes dashboard-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}

.hero {
  display: flex;
  justify-content: center;
  padding-bottom: 4px;
}

.logo {
  width: 72px;
  height: 72px;
  transition: transform var(--motion-duration-slow) var(--motion-ease);

  &:hover {
    transform: scale(1.05);
  }
}

// On a short window the shortcut list takes priority over the recent hosts.
@media (max-height: 720px) {
  .recent-list {
    display: none;
  }
}

.section-title {
  padding: 0 12px 8px;
  color: var(--text-color-tertiary);
  font-size: var(--font-size-2xs);
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

// Both lists sit on a faint raised surface derived from the text color, so it reads
// in light and dark themes and over a background image alike.
.panel {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--text-color) 3%, transparent);
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 36px;
  padding: 0 10px 0 8px;
  border: none;
  border-radius: var(--radius-lg);
  background: transparent;
  color: color-mix(in srgb, var(--text-color) 78%, transparent);
  font-family: inherit;
  font-size: var(--font-size-sm);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease),
    color var(--motion-duration-fast) var(--motion-ease);

  &:hover {
    background: var(--hover-bg-color);
    color: var(--text-color);

    .row-icon {
      color: var(--primary-color);
    }

    .row-arrow {
      opacity: 1;
      transform: none;
    }

    .key {
      color: var(--text-color);
    }
  }

  &:active {
    background: var(--active-bg-color);
  }
}
.row-icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--text-color) 6%, transparent);
  color: var(--text-color-tertiary);
  font-size: var(--font-size-xs);
  transition: color var(--motion-duration-fast) var(--motion-ease);
}

.recent-name {
  flex-shrink: 0;
  max-width: 55%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recent-address {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-color-tertiary);
  font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Fira Code', monospace;
  font-size: var(--font-size-2xs);
}

// Shown on hover only, sliding in from the left to hint that the row opens a session.
.row-arrow {
  flex-shrink: 0;
  margin-left: auto;
  color: var(--text-color-tertiary);
  font-size: var(--font-size-xs);
  opacity: 0;
  transform: translateX(-4px);
  transition:
    opacity var(--motion-duration-fast) var(--motion-ease),
    transform var(--motion-duration-fast) var(--motion-ease);
}

.shortcut-description {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shortcut-key {
  display: flex;
  flex-shrink: 0;
  gap: 4px;
  align-items: center;
}

.key {
  box-sizing: border-box;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  // Derived from the theme text color so the keycaps read in light and dark themes alike.
  border: 1px solid color-mix(in srgb, var(--text-color) 14%, transparent);
  border-bottom-width: 2px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--text-color) 6%, transparent);
  color: color-mix(in srgb, var(--text-color) 60%, transparent);
  font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Fira Code', monospace;
  font-size: var(--font-size-2xs);
  font-weight: 500;
  line-height: 19px;
  text-align: center;
  transition: color var(--motion-duration-fast) var(--motion-ease);
}
</style>
