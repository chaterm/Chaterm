import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import Dashboard from '../dashboard.vue'
import eventBus from '@/utils/eventBus'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('@/utils/eventBus', () => ({
  default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() }
}))

vi.mock('@/utils/branding', () => ({
  getDefaultBrandingConfig: () => ({ logoDarkUrl: 'dark.svg', logoLightUrl: 'light.svg' }),
  loadBrandingConfig: vi.fn().mockResolvedValue({ logoDarkUrl: 'dark.svg', logoLightUrl: 'light.svg' })
}))

vi.mock('@/services/shortcutService', () => ({
  shortcutService: {
    getShortcuts: () => ({ quickJump: 'Command+P' }),
    formatShortcut: (shortcut: string) => shortcut.replace('Command', '⌘')
  }
}))

describe('dashboard shortcut hints', () => {
  let wrapper: VueWrapper<any> | null = null

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    vi.clearAllMocks()
  })

  it('lists quick jump after the asset list, with its configured keys', async () => {
    wrapper = mount(Dashboard)
    await flushPromises()

    const items = wrapper.findAll('.shortcut-item').map((item) => ({
      description: item.find('.shortcut-description').text(),
      keys: item.findAll('kbd').map((key) => key.text())
    }))

    expect(items.map((item) => item.description)).toEqual([
      'shortcuts.hints.sendOrToggleAi',
      'shortcuts.hints.toggleLeftSidebar',
      'shortcuts.hints.quickJump',
      'shortcuts.hints.openSettings',
      'shortcuts.hints.openCommandDialog',
      'shortcuts.hints.toggleLayout'
    ])
    expect(items[2].keys).toEqual(['⌘', 'P'])
  })

  it('opens the quick jump palette when its row is clicked', async () => {
    wrapper = mount(Dashboard)
    await flushPromises()

    await wrapper.findAll('.shortcut-item')[2].trigger('click')

    expect(eventBus.emit).toHaveBeenCalledWith('toggleQuickJump')
  })

  describe('recent hosts', () => {
    const recentRouter = {
      key: 'recent_connections',
      title: 'recent',
      children: [
        { key: 'r1', title: 'web-01', uuid: 'u1', ip: '10.0.0.1', username: 'root', lastConnected: '2026-01-02' },
        { key: 'r2', title: 'db-01', uuid: 'u2', ip: '10.0.0.2', lastConnected: '2026-01-04' },
        { key: 'r3', title: 'zsh', uuid: 'u3', ip: '127.0.0.1', asset_type: 'shell', lastConnected: '2026-01-03' },
        { key: 'r4', title: 'old', uuid: 'u4', ip: '10.0.0.4', lastConnected: '2025-01-01' }
      ]
    }

    afterEach(() => {
      delete (window as any).api
    })

    it('lists the three most recent hosts and opens one on click', async () => {
      ;(window as any).api = {
        getLocalAssetRoute: vi.fn(async ({ params }: { params: string[] }) => ({ data: { routers: params[0] === 'person' ? [recentRouter] : [] } }))
      }
      wrapper = mount(Dashboard)
      await flushPromises()

      const rows = wrapper.findAll('.recent-item')
      expect(rows.map((row) => row.find('.recent-name').text())).toEqual(['db-01', 'zsh', 'web-01'])
      // A local shell has no address worth showing.
      expect(rows[1].find('.recent-address').exists()).toBe(false)
      expect(rows[2].find('.recent-address').text()).toBe('root@10.0.0.1')

      await rows[0].trigger('click')
      expect(eventBus.emit).toHaveBeenCalledWith('currentClickServer', expect.objectContaining({ key: 'r2' }))
      expect(eventBus.emit).toHaveBeenCalledWith('getAllOpenedHosts')
    })

    it('shows no recent section when the hosts cannot be loaded', async () => {
      ;(window as any).api = { getLocalAssetRoute: vi.fn().mockRejectedValue(new Error('ipc failed')) }
      wrapper = mount(Dashboard)
      await flushPromises()

      expect(wrapper.find('.recent-list').exists()).toBe(false)
    })
  })
})
