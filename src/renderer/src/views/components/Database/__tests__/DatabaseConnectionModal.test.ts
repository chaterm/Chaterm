import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import DatabaseConnectionModal from '../components/DatabaseConnectionModal.vue'
import type { DatabaseConnectionDraft } from '../types'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}))

const draft: DatabaseConnectionDraft = {
  id: 'conn-1',
  name: 'pg-2',
  env: 'Development',
  dbType: 'PostgreSQL',
  host: '127.0.0.1',
  port: 5432,
  authentication: 'UserAndPassword',
  user: 'postgres',
  password: '',
  database: '',
  url: '',
  filePath: '',
  readonly: false
}

const mountModal = () =>
  mount(DatabaseConnectionModal, {
    props: { visible: true, draft, groups: [], saveError: null },
    global: {
      stubs: { teleport: true, transition: false },
      mocks: { $t: (key: string) => key }
    }
  })

describe('DatabaseConnectionModal save error', () => {
  it('shows the save error from the parent as error feedback', async () => {
    const wrapper = mountModal()
    expect(wrapper.find('.db-conn-feedback').exists()).toBe(false)

    await wrapper.setProps({ saveError: 'group not found' })
    await nextTick()

    const feedback = wrapper.find('.db-conn-feedback')
    expect(feedback.classes()).toContain('db-conn-feedback--error')
    expect(feedback.text()).toBe('database.saveFailed: group not found')
  })

  it('ignores a cleared save error', async () => {
    const wrapper = mountModal()
    await wrapper.setProps({ saveError: '' })
    await nextTick()

    expect(wrapper.find('.db-conn-feedback').exists()).toBe(false)
  })
})
