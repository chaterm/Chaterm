import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import CommandSelectPopup from '../CommandSelectPopup.vue'
import ContextSelectPopup from '../ContextSelectPopup.vue'
import SkeletonRows from '@/components/global/skeleton/SkeletonRows.vue'
import { commandSelectInjectionKey } from '../../composables/useCommandSelect'
import { contextInjectionKey } from '../../composables/useContext'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}))

const globalOptions = {
  stubs: { teleport: true, 'a-input': true, 'a-button': true, ChatIcon: true },
  mocks: { $t: (key: string) => key }
}

const mountCommandPopup = (loading: boolean) =>
  mount(CommandSelectPopup, {
    global: {
      ...globalOptions,
      provide: {
        [commandSelectInjectionKey as symbol]: {
          showCommandPopup: ref(true),
          searchValue: ref(''),
          keyboardSelectedIndex: ref(0),
          popupPosition: ref(null),
          popupReady: ref(true),
          searchInputRef: ref(null),
          filteredCommandOptions: ref([]),
          commandOptionsLoading: ref(loading),
          onCommandClick: vi.fn(),
          handleSearchKeyDown: vi.fn()
        }
      }
    }
  })

const mountContextPopup = (level: 'docs' | 'skills' | 'chats', loading: boolean) =>
  mount(ContextSelectPopup, {
    global: {
      ...globalOptions,
      provide: {
        [contextInjectionKey as symbol]: {
          showContextPopup: ref(true),
          currentMenuLevel: ref(level),
          searchValue: ref(''),
          hovered: ref(null),
          keyboardSelectedIndex: ref(0),
          popupPosition: ref(null),
          popupReady: ref(true),
          currentMode: ref('create'),
          searchInputRef: ref(null),
          chatTypeValue: ref('agent'),
          hosts: ref([]),
          filteredHostOptions: ref([]),
          hostOptionsLoading: ref(false),
          displayedOpenedHosts: ref([]),
          filteredDocsOptions: ref([]),
          docsOptionsLoading: ref(loading),
          filteredChatsOptions: ref([]),
          chatsOptionsLoading: ref(loading),
          filteredSkillsOptions: ref([]),
          skillsOptionsLoading: ref(loading),
          allVisibleHostsSelected: ref(false)
        }
      }
    }
  })

describe('select popup loading state', () => {
  it('shows skeleton rows while commands load, then the empty state', () => {
    const loading = mountCommandPopup(true)
    expect(loading.findComponent(SkeletonRows).props('label')).toBe('ai.loading')
    expect(loading.find('.select-empty').exists()).toBe(false)

    const loaded = mountCommandPopup(false)
    expect(loaded.findComponent(SkeletonRows).exists()).toBe(false)
    expect(loaded.find('.select-empty').exists()).toBe(true)
  })

  it.each(['docs', 'skills', 'chats'] as const)('shows skeleton rows while %s load, then the empty state', (level) => {
    const loading = mountContextPopup(level, true)
    expect(loading.findComponent(SkeletonRows).props('label')).toBe('ai.loading')
    expect(loading.find('.select-empty').exists()).toBe(false)

    const loaded = mountContextPopup(level, false)
    expect(loaded.findComponent(SkeletonRows).exists()).toBe(false)
    expect(loaded.find('.select-empty').exists()).toBe(true)
  })
})
