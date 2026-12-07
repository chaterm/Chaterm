import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DatabaseWorkspaceTabs from '../components/DatabaseWorkspaceTabs.vue'
import { buildOverviewTab } from '../mock/data'

describe('DatabaseWorkspaceTabs', () => {
  it('shows the translated name for the overview tab and the stored title for other tabs', () => {
    const overview = buildOverviewTab()
    const wrapper = mount(DatabaseWorkspaceTabs, {
      props: {
        tabs: [overview, { ...overview, id: 'tab-sql', kind: 'sql', title: 'query 1' }],
        activeTabId: overview.id,
        aiPaneOpen: false,
        canToggleAiPane: false
      },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          'a-dropdown': { template: '<div><slot /><slot name="overlay" /></div>' },
          'a-menu': { template: '<div><slot /></div>' },
          'a-menu-item': { template: '<div class="menu-item-stub"><slot /></div>' }
        }
      }
    })

    expect(wrapper.findAll('.db-tabs__title').map((el) => el.text())).toEqual(['database.overview', 'query 1'])
    expect(wrapper.findAll('.menu-item-stub').map((el) => el.text())).toEqual(['database.overview', 'query 1'])
  })
})
