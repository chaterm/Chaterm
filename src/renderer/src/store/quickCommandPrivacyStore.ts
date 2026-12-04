import { defineStore } from 'pinia'

const STORAGE_KEY = 'quick-command-privacy'
export const QUICK_COMMAND_MASK = '******'

export const useQuickCommandPrivacyStore = defineStore(STORAGE_KEY, {
  state: () => ({ enabled: false }),
  actions: {
    syncFromStorage(event: StorageEvent): void {
      if (event.key === STORAGE_KEY && event.storageArea === window.localStorage) {
        this.$hydrate()
      }
    }
  },
  persist: { pick: ['enabled'] }
})
