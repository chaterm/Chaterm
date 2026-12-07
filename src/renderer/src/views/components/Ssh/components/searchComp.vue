<template>
  <div class="search-bar">
    <div class="search-input-container">
      <div class="search-icon">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M21 21L16.514 16.506L21 21ZM19 10.5C19 15.194 15.194 19 10.5 19C5.806 19 2 15.194 2 10.5C2 5.806 5.806 2 10.5 2C15.194 2 19 5.806 19 10.5Z"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
      <input
        ref="searchInput"
        v-model="searchTerm"
        class="search-input"
        :class="{ invalid: isInvalidRegex }"
        :placeholder="t('term.searchPlaceholder')"
        @keydown.enter.prevent="findNext"
        @keydown.esc.prevent="closeSearch"
      />
    </div>
    <div class="search-toggles">
      <button
        v-for="toggle in toggles"
        :key="toggle.key"
        class="search-button search-toggle"
        :class="{ active: toggle.model.value }"
        :data-toggle="toggle.key"
        :title="t(toggle.title)"
        :aria-pressed="toggle.model.value"
        @click="toggle.model.value = !toggle.model.value"
      >
        {{ toggle.label }}
      </button>
    </div>
    <div
      v-if="searchTerm && searchResultsCount > 0"
      class="search-results"
    >
      <span class="results-text">{{ currentResultIndex }}/{{ searchResultsCount }}</span>
    </div>
    <div class="search-controls">
      <button
        class="search-button"
        :title="t('term.searchPrevious')"
        :disabled="searchResultsCount === 0"
        @click="findPrevious"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M15 18L9 12L15 6"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <button
        class="search-button"
        :title="t('term.searchNext')"
        :disabled="searchResultsCount === 0"
        @click="findNext"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M9 18L15 12L9 6"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <div class="separator"></div>
      <button
        class="search-button close-button"
        :title="`${t('common.close')} (Esc)`"
        @click="closeSearch"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M18 6L6 18M6 6L18 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, nextTick, onBeforeUnmount, watch } from 'vue'
import { SearchAddon } from '@xterm/addon-search'
import type { IDisposable } from '@xterm/xterm'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const emit = defineEmits(['closeSearch'])
const searchTerm = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const searchResultsCount = ref(0)
const currentResultIndex = ref(0)

// The addon only tracks and reports results when decorations are enabled, so
// these options are what make `onDidChangeResults` fire at all. Fixed hex values
// (the API requires #RRGGBB) chosen to stay legible on both light and dark
// terminal themes.
const SEARCH_DECORATIONS = {
  matchBackground: '#623315',
  matchOverviewRuler: '#d18616',
  activeMatchBackground: '#9e6a03',
  activeMatchColorOverviewRuler: '#f8c555'
} as const

const caseSensitive = ref(false)
const wholeWord = ref(false)
const regex = ref(false)

const toggles = [
  { key: 'caseSensitive', label: 'Aa', title: 'term.searchCaseSensitive', model: caseSensitive },
  { key: 'wholeWord', label: 'ab', title: 'term.searchWholeWord', model: wholeWord },
  { key: 'regex', label: '.*', title: 'term.searchRegex', model: regex }
]

const searchOptions = computed(() => ({
  caseSensitive: caseSensitive.value,
  wholeWord: wholeWord.value,
  regex: regex.value,
  decorations: SEARCH_DECORATIONS
}))

// The addon compiles the term itself and throws on a malformed pattern, which
// happens on almost every keystroke while a regex is being typed.
const isInvalidRegex = computed(() => {
  if (!regex.value || !searchTerm.value) return false
  try {
    new RegExp(searchTerm.value)
    return false
  } catch {
    return true
  }
})

let resultsListener: IDisposable | null = null

const props = defineProps({
  searchAddon: {
    type: Object as () => SearchAddon | null,
    required: true
  }
})

// Not gated on searchResultsCount: the count arrives asynchronously via
// onDidChangeResults, so gating navigation on it would drop the first Enter.
const findNext = () => {
  if (props.searchAddon && searchTerm.value && !isInvalidRegex.value) {
    props.searchAddon.findNext(searchTerm.value, searchOptions.value)
  }
}

const findPrevious = () => {
  if (props.searchAddon && searchTerm.value && !isInvalidRegex.value) {
    props.searchAddon.findPrevious(searchTerm.value, searchOptions.value)
  }
}

const resetResults = () => {
  searchResultsCount.value = 0
  currentResultIndex.value = 0
}

const closeSearch = () => {
  if (props.searchAddon) {
    props.searchAddon.clearDecorations()
  }
  resetResults()
  emit('closeSearch')
}

onMounted(() => {
  // resultIndex is 0-based and -1 when the highlight threshold is exceeded.
  resultsListener =
    props.searchAddon?.onDidChangeResults(({ resultIndex, resultCount }) => {
      searchResultsCount.value = resultCount
      currentResultIndex.value = resultIndex >= 0 ? resultIndex + 1 : 0
    }) ?? null

  nextTick(() => {
    searchInput.value?.focus()
  })
})

onBeforeUnmount(() => {
  resultsListener?.dispose()
  resultsListener = null
})

watch([searchTerm, searchOptions], ([newTerm, options], [, previousOptions]) => {
  if (!props.searchAddon) return

  if (newTerm && !isInvalidRegex.value) {
    // The addon only recomputes its matches when the term changes: it stores
    // the new options before comparing them with the previous ones, so an
    // option toggle alone looks unchanged. Clearing drops its cached term.
    if (options !== previousOptions) {
      props.searchAddon.clearDecorations()
    }
    props.searchAddon.findNext(newTerm, { ...options, incremental: true })
  } else {
    props.searchAddon.clearDecorations()
    resetResults()
  }
})
</script>

<style scoped lang="less">
.search-bar {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 1000;
  background: var(--bg-color-secondary);
  backdrop-filter: blur(20px);
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  padding: 0px 4px;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.2),
    0 2px 8px rgba(0, 0, 0, 0.1);
  min-width: 340px;
  max-width: 480px;
  transition:
    background-color var(--motion-duration-base) var(--motion-ease),
    border-color var(--motion-duration-base) var(--motion-ease),
    box-shadow var(--motion-duration-base) var(--motion-ease);
  animation: slideIn 0.3s cubic-bezier(0.4, 0, 0.2, 1);

  &:focus-within {
    border-color: #007aff;
    box-shadow:
      0 8px 32px rgba(0, 0, 0, 0.3),
      0 2px 8px rgba(0, 0, 0, 0.2),
      0 0 0 3px rgba(0, 122, 255, 0.2);
  }
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.search-input-container {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  margin-right: 8px;
}

.search-icon {
  position: absolute;
  left: 4px;
  top: 55%;
  transform: translateY(-50%);
  color: var(--text-color-tertiary);
  z-index: 1;
  pointer-events: none;
  transition: color var(--motion-duration-base) var(--motion-ease);
}

.search-input {
  width: 100%;
  background: transparent;
  border: none;
  color: var(--text-color);
  outline: none;
  padding: 6px 8px 6px 28px;
  border-radius: 0;
  font-size: var(--font-size-sm);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  transition:
    color var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease),
    border-color var(--motion-duration-base) var(--motion-ease);
  min-height: 24px;

  &:focus {
    background: transparent;

    & + .search-icon {
      color: #007aff;
    }
  }

  &::placeholder {
    color: var(--text-color-quaternary);
    font-weight: 400;
  }

  &:hover {
    background: transparent;
  }
}

.search-results {
  flex-shrink: 0;
  margin-right: 4px;
  background: var(--bg-color-quaternary);
  border-radius: var(--radius-sm);
  padding: 1px 6px;
  font-size: var(--font-size-3xs);
  color: var(--text-color-secondary);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-weight: 500;
  backdrop-filter: blur(10px);
  border: 1px solid var(--border-color-light);
  white-space: nowrap;

  .results-text {
    font-size: var(--font-size-3xs);
    font-weight: 600;
    letter-spacing: 0.3px;
  }
}

.search-controls {
  display: flex;
  align-items: center;
  gap: 2px;
}

.search-toggles {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-right: 8px;
}

.search-toggle {
  border-radius: var(--radius-sm);
  font-family: Menlo, Consolas, monospace;
  font-size: var(--font-size-2xs);

  &.active {
    background: rgba(0, 122, 255, 0.18);
    border-color: #007aff;
    color: #007aff;
  }
}

.search-input.invalid {
  color: var(--error-color);
}

.search-button {
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-color-secondary);
  cursor: pointer;
  min-width: 24px;
  height: 24px;
  padding: 0;
  border-radius: var(--radius-xl);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-xs);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  transition:
    color var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease),
    border-color var(--motion-duration-base) var(--motion-ease),
    outline-color var(--motion-duration-base) var(--motion-ease),
    box-shadow var(--motion-duration-base) var(--motion-ease),
    opacity var(--motion-duration-base) var(--motion-ease),
    transform var(--motion-duration-base) var(--motion-ease);
  position: relative;

  &:hover:not(:disabled) {
    background: var(--hover-bg-color);
    color: var(--text-color);
    transform: translateY(-1px);
  }

  &:active:not(:disabled) {
    background: var(--active-bg-color);
    transform: translateY(0) scale(0.95);
  }

  &:focus {
    outline: none;
    border-color: #007aff;
    box-shadow: 0 0 0 2px rgba(0, 122, 255, 0.2);
  }

  &:disabled {
    color: var(--text-color-quinary);
    cursor: not-allowed;
    opacity: 0.5;
  }

  svg {
    transition: transform var(--motion-duration-base) var(--motion-ease);
  }

  &:hover svg {
    transform: scale(1.1);
  }
}

.separator {
  width: 1px;
  height: 16px;
  background: var(--border-color-light);
  margin: 0 3px;
  opacity: 0.6;
}

.close-button {
  color: var(--text-color-tertiary);

  &:hover:not(:disabled) {
    background: var(--error-color);
    border-color: var(--error-color);
    color: white;
  }

  &:active:not(:disabled) {
    background: #d70015;
    transform: translateY(0) scale(0.95);
  }
}

// Responsive design
@media (max-width: 768px) {
  .search-bar {
    min-width: 280px;
    max-width: calc(100vw - 24px);
    right: 12px;
    left: 12px;
  }

  .search-input {
    font-size: var(--font-size-lg); // Prevent iOS zoom
  }
}

// Dark theme optimization
.theme-dark & {
  .search-bar {
    background: rgba(30, 30, 30, 0.95);
    border-color: rgba(65, 65, 65, 0.8);
  }

  .search-input {
    border-color: rgba(65, 65, 65, 0.6);

    &:focus {
      background: rgba(30, 30, 30, 0.95);
    }
  }
}

// Light theme optimization
.theme-light & {
  .search-bar {
    background: rgba(245, 245, 245, 0.95);
    border-color: rgba(232, 232, 232, 0.8);
  }

  .search-input {
    background: rgba(250, 250, 250, 0.8);
    border-color: rgba(232, 232, 232, 0.6);

    &:focus {
      background: rgba(255, 255, 255, 0.95);
    }
  }
}
</style>
