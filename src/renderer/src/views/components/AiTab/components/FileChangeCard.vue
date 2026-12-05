<template>
  <div class="file-change-card">
    <div
      class="file-change-header"
      @click="expanded = !expanded"
    >
      <FileTextOutlined class="file-change-icon" />
      <span class="file-change-path">{{ change.path }}</span>
      <span
        v-if="change.host"
        class="file-change-host"
        >{{ change.host }}</span
      >
      <span
        v-if="change.isNew"
        class="file-change-new"
        >{{ $t('ai.fileChangeNew') }}</span
      >
      <span
        v-if="change.added !== undefined"
        class="file-change-added"
        >+{{ change.added }}</span
      >
      <span
        v-if="change.removed !== undefined"
        class="file-change-removed"
        >-{{ change.removed }}</span
      >
    </div>
    <div
      v-if="expanded"
      class="file-change-body"
    >
      <pre
        v-if="diffLines.length > 0"
        class="file-change-diff"
      ><span
          v-for="(line, index) in diffLines"
          :key="index"
          :class="diffLineClass(line)"
        >{{ line }}
</span></pre>
      <div
        v-else
        class="file-change-no-diff"
      >
        {{ $t('ai.fileChangeNoDiff') }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileTextOutlined } from '@ant-design/icons-vue'
import type { FileChangeInfo } from '@shared/ExtensionMessage'

const props = defineProps<{ change: FileChangeInfo }>()

const expanded = ref(false)

const diffLines = computed(() => (props.change.diff ? props.change.diff.split('\n') : []))

const diffLineClass = (line: string): string => {
  if (line.startsWith('@@')) return 'diff-hunk'
  if (line.startsWith('+')) return 'diff-added'
  if (line.startsWith('-')) return 'diff-removed'
  return 'diff-context'
}
</script>

<style scoped lang="less">
.file-change-card {
  margin: 4px 0;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  font-size: 12px;
}

.file-change-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  cursor: pointer;
  user-select: none;
}

.file-change-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-color);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-change-icon,
.file-change-host,
.file-change-new,
.file-change-no-diff {
  color: var(--text-color-secondary);
}

.file-change-added,
.diff-added {
  color: #52c41a;
}

.file-change-removed,
.diff-removed {
  color: #ff4d4f;
}

.diff-hunk {
  color: var(--text-color-tertiary);
}

.file-change-body {
  border-top: 1px solid var(--border-color);
}

.file-change-diff {
  max-height: 320px;
  margin: 0;
  padding: 8px 10px;
  overflow: auto;
  color: var(--text-color);
  font-family: Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
}

.file-change-no-diff {
  padding: 8px 10px;
}
</style>
