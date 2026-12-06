<template>
  <div
    v-if="supported"
    class="model-run-options"
    data-testid="model-run-options"
    @mousedown.prevent
  >
    <div class="model-run-options-row">
      <span class="model-run-options-label">{{ t('ai.reasoningEffort') }}</span>
      <div class="model-run-options-levels">
        <button
          v-for="level in EFFORT_LEVELS"
          :key="level.value"
          type="button"
          class="model-run-option"
          :class="{ active: effort === level.value }"
          :aria-pressed="effort === level.value"
          :data-testid="`reasoning-effort-${level.value}`"
          @click="toggleEffort(level.value)"
        >
          {{ level.label }}
        </button>
      </div>
    </div>
    <div class="model-run-options-row">
      <span class="model-run-options-label">{{ t('ai.outputSpeed') }}</span>
      <button
        type="button"
        class="model-run-option"
        :class="{ active: fastMode }"
        :aria-pressed="fastMode"
        data-testid="fast-mode-toggle"
        @click="toggleFastMode"
      >
        <ChatIcon
          name="bolt"
          class="model-run-option-icon"
        />
        {{ t('ai.fastMode') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ChatIcon from './ChatIcon.vue'
import { EFFORT_LEVELS, useModelRunOptions } from '../composables/useModelRunOptions'

defineProps<{
  /** Whether the selected model's provider applies these options. */
  supported: boolean
}>()

const { t } = useI18n()
const { effort, fastMode, toggleEffort, toggleFastMode } = useModelRunOptions()
</script>

<style lang="less" scoped>
.model-run-options {
  margin-top: 4px;
  padding: 6px 8px 4px;
  border-top: 1px solid var(--border-color);
}

.model-run-options-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 26px;
}

.model-run-options-label {
  flex-shrink: 0;
  font-size: var(--font-size-xs);
  color: var(--text-color-tertiary);
}

.model-run-options-levels {
  display: flex;
  align-items: center;
  gap: 2px;
}

.model-run-option {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  font-size: var(--font-size-xs);
  line-height: 22px;
  color: var(--text-color-tertiary);
  cursor: pointer;
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease),
    color var(--motion-duration-fast) var(--motion-ease);

  &:hover {
    color: var(--text-color);
    background-color: var(--hover-bg-color);
  }

  &.active {
    color: var(--primary-color);
    background-color: color-mix(in srgb, var(--primary-color) 15%, transparent);
  }
}

.model-run-option-icon {
  font-size: var(--font-size-2xs);
}
</style>
