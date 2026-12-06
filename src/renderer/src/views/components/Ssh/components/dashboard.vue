<template>
  <div class="dashboard-container">
    <div class="shortcuts-content">
      <img
        class="logo"
        :src="logoSrc"
        alt="logo"
      />
      <div class="shortcuts-list">
        <div
          v-for="shortcut in shortcuts"
          :key="shortcut.id"
          class="shortcut-item"
          @click="handleShortcutClick(shortcut.id)"
        >
          <div class="shortcut-description">
            {{ shortcut.description }}
          </div>

          <div class="shortcut-key">
            <kbd
              v-for="key in shortcut.keys"
              :key="key"
              class="key"
              >{{ key }}</kbd
            >
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { shortcutActions, shortcutHintKeys } from '@/config/shortcutActions'
import { shortcutService } from '@/services/shortcutService'
import type { ShortcutConfig } from '@/services/userConfigStoreService'
import { useI18n } from 'vue-i18n'
import { getDefaultBrandingConfig, loadBrandingConfig } from '@/utils/branding'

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

// Get shortcuts to display
const shortcuts = computed(() => {
  const targetIds = ['sendOrToggleAi', 'toggleLeftSidebar', 'quickJump', 'openSettings', 'openCommandDialog', 'toggleLayout']
  return targetIds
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
  justify-content: center;
  align-items: flex-start;
  min-height: 100vh;
  padding-top: 20vh;
}

.shortcuts-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  padding: 32px 40px;
  @media (max-width: 600px) {
    padding: 20px 10px;
    gap: 20px;
  }
}

.logo {
  width: 100px;
  height: 100px;
  margin-bottom: 8px;
  transition: filter var(--motion-duration-slow) var(--motion-ease);
  &:hover {
    transform: scale(1.05);
    filter: drop-shadow(0 0 1.2em #6988e6aa);
  }
}

.shortcuts-title {
  font-size: var(--font-size-xl);
  font-weight: bold;
  background: linear-gradient(90deg, #00eaff 0%, var(--primary-color) 100%);
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  margin: 0;
  letter-spacing: 1px;
  text-align: center;
}

.shortcuts-list {
  display: flex;
  flex-direction: column;
  gap: 0px;
  width: 100%;
  max-width: 400px;
}

.shortcut-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 20px;
  border-radius: var(--radius-lg);
  transition:
    background-color var(--motion-duration-base) var(--motion-ease),
    transform var(--motion-duration-base) var(--motion-ease);
  cursor: pointer;

  &:hover {
    background: var(--hover-bg-color);
    transform: translateX(4px);
  }

  &:active {
    transform: translateX(2px);
    background: var(--active-bg-color);
  }

  @media (max-width: 600px) {
    flex-direction: column;
    gap: 8px;
    text-align: center;
  }
}

.shortcut-key {
  display: flex;
  gap: 4px;
  align-items: center;
}

.key {
  display: inline-block;
  padding: 1px;
  // Derived from the theme text color so the keycaps read in light and dark themes alike.
  background: color-mix(in srgb, var(--text-color) 6%, transparent);
  border: 1px solid color-mix(in srgb, var(--text-color) 16%, transparent);
  border-bottom-width: 2px;
  border-radius: var(--radius-sm);
  font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Fira Code', monospace;
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: color-mix(in srgb, var(--text-color) 60%, transparent);
  min-width: 24px;
  text-align: center;
}

.shortcut-description {
  font-size: var(--font-size-md);
  color: color-mix(in srgb, var(--text-color) 55%, transparent);
  font-weight: 500;
  margin-right: 80px;

  @media (max-width: 600px) {
    font-size: var(--font-size-sm);
    margin-right: 0;
  }
}
</style>
