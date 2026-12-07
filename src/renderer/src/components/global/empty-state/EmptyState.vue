<template>
  <div
    class="empty-state"
    :class="{ 'empty-state--compact': compact }"
  >
    <div
      v-if="$slots.icon"
      class="empty-icon"
    >
      <slot name="icon"></slot>
    </div>
    <div class="empty-title">{{ title }}</div>
    <div
      v-if="description"
      class="empty-description"
    >
      {{ description }}
    </div>
    <div
      v-if="$slots.default"
      class="empty-actions"
    >
      <slot></slot>
    </div>
  </div>
</template>

<script setup lang="ts">
// Shared empty state for lists and panels. The default slot holds the actions.
// `compact` is for an empty section inside a larger panel, where the full-size
// padding would push the surrounding content apart.
defineProps<{ title: string; description?: string; compact?: boolean }>()
</script>

<style lang="less" scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  text-align: center;
}

.empty-icon {
  margin-bottom: 16px;
  font-size: 48px;
  line-height: 1;
  color: var(--text-color-tertiary);
  opacity: 0.6;
}

.empty-title {
  font-size: var(--font-size-md);
  color: var(--text-color-secondary);
}

.empty-description {
  max-width: 320px;
  margin-top: 8px;
  color: var(--text-color-tertiary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
}

.empty-actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.empty-state--compact {
  padding: 20px 0;

  .empty-title {
    font-size: var(--font-size-sm);
    color: var(--text-color-tertiary);
  }
}
</style>
