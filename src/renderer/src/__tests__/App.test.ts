import { describe, it, expect, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { ConfigProvider } from 'ant-design-vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('../components/global/mfa', () => ({ MfaDialog: { template: '<div />' }, setupGlobalMfaListeners: vi.fn() }))
vi.mock('../components/global/user-selection', () => ({
  UserSelectionDialog: { template: '<div />' },
  setupGlobalUserSelectionListeners: vi.fn()
}))
vi.mock('../components/global/onboarding', () => ({ OnboardingSpotlight: { template: '<div />' } }))
vi.mock('../components/global/version-prompt/VersionPromptModal.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../components/global/update-card/UpdateCard.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../composables/useNotificationListener', () => ({ useNotificationListener: vi.fn() }))
vi.mock('../composables/useBackgroundManager', () => ({ useBackgroundManager: () => ({ backgroundStyle: {} }) }))
vi.mock('../composables/useSystemThemeSync', () => ({ useSystemThemeSync: vi.fn() }))
vi.mock('../composables/useVersionPrompt', () => ({ useVersionPrompt: () => ({ promptStore: {} }) }))
vi.mock('../services/dataSyncService', () => ({ dataSyncService: { disableDataSync: vi.fn(), reset: vi.fn() } }))
vi.mock('../utils/permission', () => ({ removeToken: vi.fn() }))

import App from '../App.vue'
import { applyThemeToDocument } from '../themes/applyTheme'
import { buildAntdTheme } from '../themes/antdTheme'
import { THEME_PRESETS } from '../../../shared/themes/presets'

describe('App', () => {
  it('drives the Ant Design theme from the active theme preset', async () => {
    const wrapper = shallowMount(App, { global: { stubs: { 'router-view': true } } })
    const provider = wrapper.findComponent(ConfigProvider)

    applyThemeToDocument(THEME_PRESETS['flexoki-light'])
    await nextTick()
    expect(provider.props('theme')).toEqual(buildAntdTheme(THEME_PRESETS['flexoki-light']))

    applyThemeToDocument(THEME_PRESETS.dark)
    await nextTick()
    expect(provider.props('theme')).toEqual(buildAntdTheme(THEME_PRESETS.dark))
  })
})
