import { onUnmounted } from 'vue'
import { userConfigStore } from '@/store/userConfigStore'
import { userConfigStore as userConfigService } from '@/services/userConfigStoreService'
import { applyThemeToDocument } from '@/themes/applyTheme'
import { addSystemThemeListener } from '@/utils/themeUtils'
import { getSystemBackgroundIndex, getSystemBackgroundTuning } from '@/utils/systemBackground'
import { createRendererLogger } from '@/utils/logger'
import eventBus from '@/utils/eventBus'
import { resolveThemePreset } from '../../../shared/themes/resolve'
import type { Appearance } from '../../../shared/themes/types'

const logger = createRendererLogger('systemThemeSync')

/**
 * Follow the system light/dark appearance while the user's theme is `auto`.
 * Mounted once in App.vue so it works on every page, not only in settings.
 */
export function useSystemThemeSync() {
  const configStore = userConfigStore()

  // Built-in backgrounds carry an opacity and brightness tuned per appearance.
  // Custom images keep whatever the user set.
  const retuneSystemBackground = async (appearance: Appearance): Promise<void> => {
    const background = configStore.getUserConfig.background
    const index = getSystemBackgroundIndex(background.image)
    if (background.mode !== 'image' || index === null) return

    const tuning = getSystemBackgroundTuning(index, appearance)
    configStore.updateBackgroundOpacity(tuning.opacity)
    configStore.updateBackgroundBrightness(tuning.brightness)

    const saved = await userConfigService.getConfig()
    await userConfigService.saveConfig({ background: { ...saved.background, ...tuning } })
  }

  const followSystemAppearance = (appearance: Appearance): void => {
    if (configStore.getUserConfig.theme !== 'auto') return
    // The media query and the main process both report a change; apply it once.
    if (document.documentElement.classList.contains(`theme-${appearance}`)) return

    const preset = resolveThemePreset('auto', appearance)
    applyThemeToDocument(preset)
    retuneSystemBackground(appearance).catch((error) => {
      logger.error('Failed to retune system background', { error })
    })
    eventBus.emit('updateTheme', { themeId: 'auto', appearance, preset })
    eventBus.emit('systemAppearanceChanged', appearance)
    // Recolor the native window background.
    void window.api.updateTheme('auto')
    logger.info('System appearance changed, theme updated', { appearance })
  }

  const removeMediaListener = addSystemThemeListener(followSystemAppearance)
  const removeIpcListener = window.api.onSystemThemeChanged((appearance) => followSystemAppearance(appearance as Appearance))

  onUnmounted(() => {
    removeMediaListener()
    removeIpcListener()
  })
}
