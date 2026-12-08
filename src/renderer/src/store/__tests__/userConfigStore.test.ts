import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { getDefaultLanguage } from '@utils/edition'
import { userConfigStore } from '../userConfigStore'

describe('userConfigStore', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('starts from the language saved for vue-i18n, before the config has been loaded', () => {
    localStorage.setItem('lang', 'en-US')

    expect(userConfigStore().getUserConfig.language).toBe('en-US')
  })

  it('starts from the edition default when no language has been saved', () => {
    expect(userConfigStore().getUserConfig.language).toBe(getDefaultLanguage())
  })
})
