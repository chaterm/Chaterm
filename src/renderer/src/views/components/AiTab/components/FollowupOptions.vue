<template>
  <div class="followup-options">
    <button
      v-for="(option, optionIndex) in options"
      :key="`option-${optionIndex}-${option}`"
      type="button"
      class="followup-option"
      :class="{ 'is-selected': isOptionSelected(message, option) }"
      :disabled="message.partial"
      @click="isMultiSelect(message) ? handleOptionToggle(message, option) : handleOptionChoose(message, option)"
    >
      <span class="followup-option-index">
        <ChatIcon
          v-if="isOptionSelected(message, option)"
          name="check"
        />
        <template v-else>{{ optionIndex + 1 }}</template>
      </span>
      <span class="followup-option-label">{{ option }}</span>
    </button>
    <div class="followup-custom">
      <ChatIcon
        name="edit"
        class="followup-custom-icon"
      />
      <a-textarea
        :value="getCustomInput(message)"
        :placeholder="$t('ai.enterCustomOption')"
        :auto-size="{ minRows: 1, maxRows: 4 }"
        :disabled="message.partial"
        class="followup-custom-input"
        @input="(e) => handleCustomInputChange(message, (e.target as HTMLTextAreaElement).value || '')"
        @keydown="(e: KeyboardEvent) => handleCustomInputKeydown(message, e)"
      />
      <a-button
        v-if="hasAnswer(message)"
        type="primary"
        size="small"
        class="followup-action-btn"
        :disabled="message.partial"
        @click="handleOptionSubmit(message)"
      >
        {{ $t('ai.submit') }}
      </a-button>
      <a-button
        v-else
        type="text"
        size="small"
        class="followup-action-btn followup-skip-btn"
        :disabled="message.partial"
        @click="handleOptionSkip(message)"
      >
        {{ $t('ai.skip') }}
      </a-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ChatIcon from './ChatIcon.vue'
import type { ChatMessage, MessageContent } from '../types'
import { useMessageOptions } from '../composables/useMessageOptions'

const props = defineProps<{
  message: ChatMessage
}>()

const options = computed(() => (props.message.content as MessageContent).options ?? [])

const {
  handleCustomInputChange,
  getCustomInput,
  isMultiSelect,
  isOptionSelected,
  handleOptionToggle,
  hasAnswer,
  handleOptionChoose,
  handleOptionSubmit,
  handleOptionSkip,
  handleCustomInputKeydown
} = useMessageOptions()
</script>

<style lang="less" scoped>
.followup-options {
  display: flex;
  flex-direction: column;
  // Same surface as the input box below so the card follows the theme and any custom background.
  background-color: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-lg);
  width: calc(100% - 16px);
  margin: 4px 8px 0 8px;
  overflow: hidden;

  .followup-option {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    width: 100%;
    padding: 8px 12px;
    border: none;
    border-bottom: 1px solid var(--border-color-light);
    background: transparent;
    color: var(--text-color);
    font-size: var(--font-size-xs);
    line-height: 1.5;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-duration-fast) var(--motion-ease);

    &:hover:not(:disabled) {
      background-color: var(--hover-bg-color);
    }

    &:disabled {
      cursor: default;
    }

    .followup-option-index {
      flex-shrink: 0;
      min-width: 18px;
      height: 18px;
      line-height: 18px;
      border-radius: var(--radius-sm);
      background-color: var(--bg-color-quaternary);
      color: var(--text-color-tertiary);
      font-size: var(--font-size-2xs);
      text-align: center;
    }

    &.is-selected .followup-option-index {
      background-color: var(--button-bg-color);
      color: #fff;
    }

    .followup-option-label {
      flex: 1;
      min-width: 0;
      white-space: normal;
      word-break: break-word;
    }
  }

  .followup-custom {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 8px 12px;

    .followup-custom-icon {
      flex-shrink: 0;
      margin-top: 3px;
      color: var(--text-color-tertiary);
    }

    .followup-custom-input {
      flex: 1;
      min-width: 0;
      padding: 0;
      border: none;
      background-color: transparent;
      box-shadow: none;
      color: var(--text-color);
      font-size: var(--font-size-xs);
      line-height: 1.5;
      resize: none;

      &:focus {
        border: none;
        box-shadow: none;
      }

      &::placeholder {
        color: var(--text-color-tertiary);
      }
    }

    .followup-action-btn {
      flex-shrink: 0;
      font-size: var(--font-size-xs);
      border-radius: var(--radius-md);

      &.ant-btn-primary {
        background-color: var(--button-bg-color);
        border-color: var(--button-bg-color);
        color: #fff;

        &:hover:not(:disabled) {
          background-color: var(--button-hover-bg);
          border-color: var(--button-hover-bg);
        }
      }
    }

    .followup-skip-btn {
      color: var(--text-color-secondary);
    }
  }
}
</style>
