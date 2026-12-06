<template>
  <button
    class="scroll-to-bottom-button"
    type="button"
    :title="t('ssh.scrollToBottom')"
    :aria-label="t('ssh.scrollToBottom')"
    @mousedown.prevent
    @click="emit('scroll')"
  >
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M12 5V19M12 19L6 13M12 19L18 13"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <span
      v-if="hasNewOutput"
      class="scroll-to-bottom-dot"
    ></span>
  </button>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ hasNewOutput: boolean }>()
const emit = defineEmits<{ (e: 'scroll'): void }>()

const { t } = useI18n()
</script>

<style scoped lang="less">
.scroll-to-bottom-button {
  position: absolute;
  right: 28px;
  bottom: 16px;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--text-color-secondary);
  cursor: pointer;
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
  border-radius: 50%;
  box-shadow: var(--shadow-md);

  &:hover {
    color: var(--text-color);
  }
}

.scroll-to-bottom-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 8px;
  height: 8px;
  background: var(--primary-color);
  border-radius: 50%;
}
</style>
