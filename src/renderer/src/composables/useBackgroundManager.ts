import { computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { userConfigStore } from '@/store/userConfigStore'
import { userConfigStore as userConfigService } from '@/services/userConfigStoreService'
import { applyThemeToDocument } from '@/themes/applyTheme'
import { resolveThemePreset } from '../../../shared/themes/resolve'
import { getSystemTheme } from '@/utils/themeUtils'
import { convertFileLocalResourceSrc } from '@/utils/convertFileLocalResourceSrc'
import { getSystemBackgroundIndex } from '@/utils/systemBackground'
import eventBus from '@/utils/eventBus'
import type { ThemeId } from '../../../shared/themes/types'

/**
 * Manage application background image and related styles
 * Including background image, brightness, opacity, etc.
 */
export function useBackgroundManager() {
  const configStore = userConfigStore()
  let loadRequestId = 0

  const resolveBackgroundImage = (imagePath: string): string => {
    if (!imagePath) {
      return imagePath
    }

    const index = getSystemBackgroundIndex(imagePath)
    if (index !== null) {
      return new URL(`../assets/backgroup/wall-${index}.jpg`, import.meta.url).href
    }

    return convertFileLocalResourceSrc(imagePath)
  }

  // Load background config from SQLite into Pinia Store so the background displays
  // correctly even if the settings page is never opened.
  // Only an initialized user database holds the user's config; before that, KV reads
  // are served from the guest database. The router guard emits userDatabaseInitialized
  // after each successful init, which also covers login and account switch.
  const loadBackgroundConfig = async (): Promise<void> => {
    const requestId = ++loadRequestId
    try {
      const savedConfig = await userConfigService.getConfig()
      if (requestId !== loadRequestId || !savedConfig?.background) return

      const bg = savedConfig.background
      if (savedConfig.theme) {
        configStore.updateTheme(savedConfig.theme)
      }
      configStore.updateBackgroundMode(bg.mode)
      configStore.updateBackgroundImage(bg.mode === 'image' ? bg.image : '')
      configStore.updateBackgroundOpacity(bg.opacity)
      configStore.updateBackgroundBrightness(bg.brightness)
      configStore.updateBackgroundBlur(bg.blur ?? 0)
    } catch {
      // Silently ignore - will use default empty background
    }
  }

  const reloadBackgroundConfig = () => loadBackgroundConfig()
  eventBus.on('userDatabaseInitialized', reloadBackgroundConfig)

  // The app mounts after the initial navigation, so the event for it has already
  // fired. Load for the current route if it is authenticated.
  const router = useRouter()
  if (router.currentRoute.value.meta.requiresAuth) {
    void loadBackgroundConfig()
  }

  // Calculate background style
  const backgroundStyle = computed(() => {
    const bgImage = resolveBackgroundImage(configStore.getUserConfig.background.image)
    if (bgImage) {
      const brightness = configStore.getUserConfig.background.brightness ?? 1.0
      const blur = configStore.getUserConfig.background.blur ?? 0
      if (blur > 0) {
        // A blurred layer fades to transparent near its edges, so it is grown
        // past the window by twice the radius to keep the faded part off screen.
        const bleed = blur * 2
        return {
          backgroundImage: `url('${bgImage}')`,
          opacity: 1,
          filter: `brightness(${brightness}) blur(${blur}px)`,
          top: `-${bleed}px`,
          left: `-${bleed}px`,
          width: `calc(100% + ${bleed * 2}px)`,
          height: `calc(100% + ${bleed * 2}px)`
        }
      }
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
