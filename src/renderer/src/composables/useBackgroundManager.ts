import { computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { userConfigStore } from '@/store/userConfigStore'
import { userConfigStore as userConfigService } from '@/services/userConfigStoreService'
import { applyThemeToDocument } from '@/themes/applyTheme'
import { resolveThemePreset } from '../../../shared/themes/resolve'
import { getSystemTheme } from '@/utils/themeUtils'
import { convertFileLocalResourceSrc } from '@/utils/convertFileLocalResourceSrc'
import { getSystemBackgroundIndex } from '@/utils/systemBackground'
import type { ThemeId } from '../../../shared/themes/types'

/**
 * Manage application background image and related styles
 * Including background image, brightness, opacity, etc.
 */
export function useBackgroundManager() {
  const configStore = userConfigStore()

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
  // Only authenticated routes have an initialized user database; elsewhere KV reads
  // are served from the guest database. Reloading after each navigation to such a
  // route also covers login and account switch.
  const loadBackground = async () => {
    const bg = (await userConfigService.getConfig()).background
    configStore.updateBackgroundMode(bg.mode)
    configStore.updateBackgroundImage(bg.mode === 'image' ? bg.image : '')
    configStore.updateBackgroundOpacity(bg.opacity)
    configStore.updateBackgroundBrightness(bg.brightness)
  }

  const router = useRouter()
  // The app mounts after the initial navigation, so load for the current route too.
  if (router.currentRoute.value.meta.requiresAuth) {
    void loadBackground()
  }
  const removeAfterEach = router.afterEach((to, _from, failure) => {
    if (!failure && to.meta.requiresAuth) {
      void loadBackground()
    }
  })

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
    removeAfterEach()
    cleanup()
  })

  return {
    backgroundStyle,
    cleanup
  }
}
