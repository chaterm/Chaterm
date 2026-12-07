import { ref } from 'vue'
import { createGlobalState } from '@vueuse/core'
import { getGlobalState, updateGlobalState } from '@renderer/agent/storage/state'

// Level names are API identifiers and stay untranslated.
export const EFFORT_LEVELS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'XHigh' },
  { value: 'max', label: 'Max' }
]

// Providers whose request handlers apply these options.
const SUPPORTED_PROVIDERS = ['anthropic', 'openai', 'litellm', 'default']

export function supportsRunOptions(apiProvider: string | undefined): boolean {
  return SUPPORTED_PROVIDERS.includes(apiProvider || 'default')
}

/**
 * Reasoning effort and fast mode picked in the chat model selector.
 * Shared so the selector footer and the selected-model badges stay in sync.
 */
export const useModelRunOptions = createGlobalState(() => {
  const effort = ref<string | undefined>()
  const fastMode = ref(false)

  const load = async () => {
    effort.value = (await getGlobalState('chatReasoningEffort')) as string | undefined
    fastMode.value = Boolean(await getGlobalState('chatFastMode'))
  }
  void load()

  // Clicking the active level clears it, which falls back to the model default.
  const toggleEffort = async (level: string) => {
    effort.value = effort.value === level ? undefined : level
    await updateGlobalState('chatReasoningEffort', effort.value)
  }

  const toggleFastMode = async () => {
    fastMode.value = !fastMode.value
    await updateGlobalState('chatFastMode', fastMode.value)
  }

  return { effort, fastMode, toggleEffort, toggleFastMode }
})
