import { afterEach, describe, expect, it } from 'vitest'
import { createPinia } from 'pinia'
import { createApp, nextTick } from 'vue'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import { useQuickCommandPrivacyStore } from '../quickCommandPrivacyStore'

const key = useQuickCommandPrivacyStore.$id

const createStore = () => {
  const pinia = createPinia().use(piniaPluginPersistedstate)
  createApp({}).use(pinia)
  return useQuickCommandPrivacyStore(pinia)
}

describe('quick command privacy', () => {
  afterEach(() => localStorage.removeItem(key))

  it('defaults to off and remembers both switch states in a new store', async () => {
    const store = createStore()
    expect(store.enabled).toBe(false)

    store.enabled = true
    await nextTick()
    expect(localStorage.getItem(key)).toBe('{"enabled":true}')

    const reopened = createStore()
    expect(reopened.enabled).toBe(true)
    reopened.enabled = false
    await nextTick()
    expect(createStore().enabled).toBe(false)
  })

  it('only rehydrates for changes to the preference in local storage', () => {
    const store = createStore()
    localStorage.setItem(key, '{"enabled":true}')

    store.syncFromStorage(new StorageEvent('storage', { key: 'other-setting', storageArea: localStorage }))
    store.syncFromStorage(new StorageEvent('storage', { key, storageArea: sessionStorage }))
    expect(store.enabled).toBe(false)

    store.syncFromStorage(new StorageEvent('storage', { key, storageArea: localStorage }))
    expect(store.enabled).toBe(true)
  })
})
