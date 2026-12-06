<template>
  <div
    v-if="changes.length > 0"
    class="file-changes-summary"
  >
    <div
      class="file-changes-summary-header"
      @click="expanded = !expanded"
    >
      <ChatIcon name="diff" />
      <span class="file-changes-count">{{ $t('ai.fileChangesSummary', { count: changes.length }) }}</span>
      <span class="file-changes-added">+{{ totals.added }}</span>
      <span class="file-changes-removed">-{{ totals.removed }}</span>
    </div>
    <div
      v-if="expanded"
      class="file-changes-list"
    >
      <FileChangeCard
        v-for="(change, index) in changes"
        :key="index"
        :change="change"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ChatIcon from './ChatIcon.vue'
import type { FileChangeInfo } from '@shared/ExtensionMessage'
import FileChangeCard from './FileChangeCard.vue'
import { sumFileChangeLines } from '../fileChanges'

const props = defineProps<{ changes: FileChangeInfo[] }>()

const expanded = ref(false)

const totals = computed(() => sumFileChangeLines(props.changes))
</script>

<style scoped lang="less">
.file-changes-summary {
  margin-bottom: 6px;
  font-size: var(--font-size-xs);
}

.file-changes-summary-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  color: var(--text-color-secondary);
  cursor: pointer;
  user-select: none;
}

.file-changes-added {
  color: var(--success-color);
}

.file-changes-removed {
  color: var(--error-color);
}

.file-changes-list {
  max-height: 240px;
  padding: 0 8px;
  overflow: auto;

  // The list already insets its cards.
  :deep(.file-change-card) {
    margin: 4px 0;
  }
}
</style>
