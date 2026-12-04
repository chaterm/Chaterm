import { computed, watch, onUnmounted } from 'vue'
import { userConfigStore } from '@/store/userConfigStore'
import { userConfigStore as userConfigService } from '@/services/userConfigStoreService'
import { applyThemeToDocument } from '@/themes/applyTheme'
import { resolveThemePreset } from '../../../shared/themes/resolve'
import { getSystemTheme } from '@/utils/themeUtils'
import { convertFileLocalResourceSrc } from '@/utils/convertFileLocalResourceSrc'
import eventBus from '@/utils/eventBus'
import type { ThemeId } from '../../../shared/themes/types'

/**
 * Manage application background image and related styles
 * Including background image, brightness, opacity, etc.
 */
export function useBackgroundManager() {
  const configStore = userConfigStore()
  const SYSTEM_BG_KEY_PREFIX = 'system-bg:'
  let loadRequestId = 0

  const resolveBackgroundImage = (imagePath: string): string => {
    if (!imagePath) {
      return imagePath
    }

    let index: number | null = null
    if (imagePath.startsWith(SYSTEM_BG_KEY_PREFIX)) {
      const parsed = Number(imagePath.slice(SYSTEM_BG_KEY_PREFIX.length))
      index = Number.isNaN(parsed) ? null : parsed
    } else {
      const match = imagePath.match(/wall-(\d+)\.jpg/)
      if (match) {
        const parsed = Number(match[1])
        index = Number.isNaN(parsed) ? null : parsed
      }
    }

    if (index !== null) {
      return new URL(`../assets/backgroup/wall-${index}.jpg`, import.meta.url).href
    }

    return convertFileLocalResourceSrc(imagePath)
  }

  // Read the config again after the router has initialized the active user's
  // database. The first read can happen before that switch and use the guest DB.
  const loadBackgroundConfig = async (): Promise<void> => {
    const requestId = ++loadRequestId
    try {
      const savedConfig = await userConfigService.getConfig()
      if (requestId !== loadRequestId || !savedConfig?.background) return

      if (savedConfig.theme) {
        configStore.updateTheme(savedConfig.theme)
      }
      configStore.updateBackgroundMode(savedConfig.background.mode)
      configStore.updateBackgroundImage(savedConfig.background.image)
      configStore.updateBackgroundOpacity(savedConfig.background.opacity)
      configStore.updateBackgroundBrightness(savedConfig.background.brightness)
    } catch {
      // Silently ignore - will use default empty background
    }
  }

  const reloadBackgroundConfig = () => loadBackgroundConfig()
  eventBus.on('userDatabaseInitialized', reloadBackgroundConfig)
  void loadBackgroundConfig()

  // Calculate background style
  const backgroundStyle = computed(() => {
    const bgImage = resolveBackgroundImage(configStore.getUserConfig.background.image)
    if (bgImage) {
      const brightness = configStore.getUserConfig.background.brightness ?? 1.0
      return {
        backgroundImage: `url('${bgImage}')`,
        opacity: 1, // Background layer itself is fully opaque, opacity is applied to content layer via CSS variable
        filter: `brightness(${brightness})`
      }
    }
    return {}
  })

  // Re-apply the current theme so translucent/solid background tokens are
  // rewritten to match the new has-custom-bg state. Without this, toggling the
  // background image leaves UI variables in the wrong format until the user
  // changes theme manually.
  const reapplyCurrentTheme = () => {
    const themeId = configStore.getUserConfig.theme as ThemeId
    if (!themeId) return
    const preset = resolveThemePreset(themeId, getSystemTheme() as 'dark' | 'light')
    applyThemeToDocument(preset)
  }

  // Watch background image and opacity to update body class and CSS variables.
  watch(
    () => [configStore.getUserConfig.background.image, configStore.getUserConfig.background.opacity],
    ([bgImage, opacity]) => {
      if (bgImage) {
        document.body.classList.add('has-custom-bg')
        if (opacity === undefined || opacity === null) {
          document.documentElement.style.removeProperty('--custom-opacity')
        } else {
          document.documentElement.style.setProperty('--custom-opacity', String(opacity))
        }
      } else {
        document.body.classList.remove('has-custom-bg')
        document.documentElement.style.removeProperty('--custom-opacity')
      }
      reapplyCurrentTheme()
    },
    { immediate: true }
  )

  // Cleanup function: remove CSS variables and classes
  const cleanup = () => {
    document.body.classList.remove('has-custom-bg')
    document.documentElement.style.removeProperty('--custom-opacity')
    reapplyCurrentTheme()
  }

  // Automatically cleanup when component unmounts
  onUnmounted(() => {
    eventBus.off('userDatabaseInitialized', reloadBackgroundConfig)
    cleanup()
  })

  return {
    backgroundStyle,
    cleanup
  }
}
