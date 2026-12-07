<template>
  <div
    class="skeleton-rows"
    role="status"
    :aria-label="label"
  >
    <div
      v-for="n in rows"
      :key="n"
      class="skeleton-rows__line"
      :style="{ width: LINE_WIDTHS[(n - 1) % LINE_WIDTHS.length] }"
    ></div>
  </div>
</template>

<script setup lang="ts">
// Placeholder rows shown while a list loads. `label` keeps the loading state
// announced to assistive tech now that there is no visible text.
withDefaults(defineProps<{ label: string; rows?: number }>(), { rows: 3 })

// Uneven widths read as text rather than as a block.
const LINE_WIDTHS = ['72%', '54%', '64%']
</script>

<style lang="less" scoped>
.skeleton-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 8px 10px;
}

.skeleton-rows__line {
  height: 10px;
  border-radius: var(--radius-sm);
  background: linear-gradient(90deg, var(--hover-bg-color) 25%, var(--active-bg-color) 50%, var(--hover-bg-color) 75%);
  background-size: 200% 100%;
  animation: skeleton-rows-shimmer 1.4s ease-in-out infinite;
}

@keyframes skeleton-rows-shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-rows__line {
    animation: none;
  }
}
</style>
