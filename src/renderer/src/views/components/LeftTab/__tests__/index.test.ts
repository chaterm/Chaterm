import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LeftTab from '../index.vue'
import { menuTabsData } from '../constants/data'
import { userInfoStore } from '@/store/index'

vi.mock('@/utils/permission', () => ({
  removeToken: vi.fn()
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: vi.fn()
  })
}))

vi.mock('@/api/user/user', () => ({
  userLogOut: vi.fn()
}))

vi.mock('@/store/index', () => ({
  userInfoStore: vi.fn(() => ({
    stashMenu: 'workspace',
    updateStashMenu: vi.fn(),
    userInfo: {
      name: 'Tester',
      email: 'tester@example.com'
    }
  }))
}))

vi.mock('@/main', () => ({
  pinia: {}
}))

vi.mock('@/utils/eventBus', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn()
  }
}))

vi.mock('@/services/shortcutService', () => ({
  shortcutService: {
    init: vi.fn()
  }
}))

vi.mock('@/services/dataSyncService', () => ({
  dataSyncService: {
    getInitializationStatus: vi.fn(() => false),
    disableDataSync: vi.fn(),
    reset: vi.fn()
  }
}))

vi.mock('@/services/chatSyncService', () => ({
  chatSyncService: {
    disable: vi.fn()
  }
}))

vi.mock('@/utils/convertFileLocalResourceSrc', () => ({
  convertFileLocalResourceSrc: (value: string) => value
}))

describe('LeftTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(globalThis as any).createRendererLogger = vi.fn(() => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn()
    }))
    ;(window as any).api = {
      getPluginViews: vi.fn(async () => []),
      onPluginMetadataChanged: vi.fn(() => vi.fn())
    }
    window.localStorage.clear()
  })

  it('includes database in menuTabsData', () => {
    expect(menuTabsData.some((item) => item.key === 'database')).toBe(true)
  })

  it('emits toggle-menu when database menu is clicked', async () => {
    const wrapper = mount(LeftTab, {
      global: {
        stubs: {
          'a-tooltip': {
            template: '<div><slot /></div>'
          }
        },
        mocks: {
          $t: (key: string) => key
        }
      }
    })

    const databaseIndex = menuTabsData.findIndex((item) => item.key === 'database')
    expect(databaseIndex).toBeGreaterThan(-1)

    const menuItems = wrapper.findAll('.term_menu')
    await menuItems[databaseIndex].trigger('click')

    const emitted = wrapper.emitted('toggle-menu')
    expect(emitted).toBeTruthy()
    expect(emitted?.[0]?.[0]).toMatchObject({
      menu: 'database',
      type: 'dif',
      isPlugin: false
    })
  })

  it('moves the highlight when the layout switches the visible panel', async () => {
    const wrapper = mount(LeftTab, {
      props: { currentMenu: 'database' },
      global: {
        stubs: {
          'a-tooltip': {
            template: '<div><slot /></div>'
          }
        },
        mocks: {
          $t: (key: string) => key
        }
      }
    })
    const databaseIndex = menuTabsData.findIndex((item) => item.key === 'database')
    const workspaceIndex = menuTabsData.findIndex((item) => item.key === 'workspace')
    await wrapper.findAll('.term_menu')[databaseIndex].trigger('click')
    expect(wrapper.findAll('.term_menu')[databaseIndex].classes()).toContain('active')

    await wrapper.setProps({ currentMenu: 'workspace' })

    expect(wrapper.findAll('.term_menu')[workspaceIndex].classes()).toContain('active')
    expect(wrapper.findAll('.term_menu')[databaseIndex].classes()).not.toContain('active')
  })

  it('shows the notification entry below settings and opens the notification settings tab', async () => {
    const wrapper = mount(LeftTab, {
      global: {
        stubs: {
          'a-tooltip': {
            template: '<div><slot /></div>'
          }
        },
        mocks: {
          $t: (key: string) => key
        }
      }
    })

    const bottomItems = wrapper.findAll('.bottom-menu .setting_menu')
    expect(bottomItems).toHaveLength(3)
    expect(bottomItems[2].attributes('data-testid')).toBe('notification-entry')
    expect(wrapper.findAll('.term_menu')).toHaveLength(menuTabsData.length - 3)

    await bottomItems[2].trigger('click')

    expect(wrapper.emitted('open-user-tab')?.[0]).toEqual(['notificationConfig'])
  })

  it('marks the user entry with a ring and crown for an active subscription only', () => {
    const mountOptions = {
      global: {
        stubs: { 'a-tooltip': { template: '<div><slot /></div>' } },
        mocks: { $t: (key: string) => key }
      }
    }
    const plain = mount(LeftTab, mountOptions)
    expect(plain.find('.user-menu-trigger').classes()).not.toContain('is-vip')
    expect(plain.find('.vip-crown').exists()).toBe(false)

    vi.mocked(userInfoStore).mockReturnValueOnce({
      stashMenu: 'workspace',
      updateStashMenu: vi.fn(),
      userInfo: { name: 'Tester', subscription: 'pro', subscriptionExpiresAt: '2999-01-01' }
    } as unknown as ReturnType<typeof userInfoStore>)
    const wrapper = mount(LeftTab, mountOptions)

    expect(wrapper.find('.user-menu-trigger').classes()).toContain('is-vip')
    expect(wrapper.find('.user-menu-trigger .vip-crown').exists()).toBe(true)
  })

  it('marks the AI menu as an onboarding entry and opens the AI sidebar menu action', async () => {
    const wrapper = mount(LeftTab, {
      global: {
        stubs: {
          'a-tooltip': {
            template: '<div><slot /></div>'
          }
        },
        mocks: {
          $t: (key: string) => key
        }
      }
    })

    const aiMenu = wrapper.find('[data-onboarding-id="left-ai-toggle"]')
    expect(aiMenu.exists()).toBe(true)

    await aiMenu.trigger('click')

    const emitted = wrapper.emitted('toggle-menu')
    expect(emitted).toBeTruthy()
    expect(emitted?.[0]?.[0]).toMatchObject({
      menu: 'ai',
      type: 'dif',
      isPlugin: false
    })
  })
})
