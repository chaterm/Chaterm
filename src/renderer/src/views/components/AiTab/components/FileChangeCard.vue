<template>
  <div
    class="file-change-card"
    :class="{ expanded, reverted: change.reverted }"
  >
    <div
      class="file-change-header"
      @click="expanded = !expanded"
    >
      <component
        :is="change.isNew ? FileAddOutlined : FileTextOutlined"
        class="file-change-icon"
      />
      <span
        class="file-change-path"
        :title="change.path"
        ><span class="file-change-dir">{{ pathParts.dir }}</span
        ><span class="file-change-name">{{ pathParts.name }}</span></span
      >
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
        v-if="change.removed !== undefined && !(change.isNew && change.removed === 0)"
        class="file-change-removed"
        >-{{ change.removed }}</span
      >
      <span
        v-if="change.reverted"
        class="file-change-reverted"
        >{{ $t('ai.fileChangeReverted') }}</span
      >
      <span
        v-else-if="revertible && change.backup"
        class="file-change-actions"
        @click.stop
      >
        <a-popconfirm
          :title="$t('ai.fileChangeRevertConfirm')"
          :ok-text="$t('ai.fileChangeRevert')"
          :cancel-text="$t('common.cancel')"
          :disabled="disabled"
          @confirm="emit('revert')"
        >
          <a-button
            class="file-change-revert"
            type="link"
            size="small"
            :disabled="disabled"
          >
            <ChatIcon name="undo" />
            {{ $t('ai.fileChangeRevert') }}
          </a-button>
        </a-popconfirm>
      </span>
      <ChatIcon
        name="chevronRight"
        class="file-change-arrow"
      />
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
import { FileAddOutlined, FileTextOutlined } from '@ant-design/icons-vue'
import ChatIcon from './ChatIcon.vue'
import type { FileChangeInfo } from '@shared/ExtensionMessage'

// `revertible` is set where the card stands for one message of the chat, which is what an undo targets.
const props = defineProps<{ change: FileChangeInfo; revertible?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ revert: [] }>()

const expanded = ref(false)

// The file name stays visible when the row is narrow; the directory in front of it is what gets cut off.
const pathParts = computed(() => {
  const split = props.change.path.lastIndexOf('/') + 1
  return { dir: props.change.path.slice(0, split), name: props.change.path.slice(split) }
})

const diffLines = computed(() => (props.change.diff ? props.change.diff.split('\n') : []))

const diffLineClass = (line: string): string => {
  if (line.startsWith('@@')) return 'diff-hunk'
  if (line.startsWith('+')) return 'diff-added'
  if (line.startsWith('-')) return 'diff-removed'
  return 'diff-context'
}
</script>

<style scoped lang="less">
// Block-level items of a chat message start 12px inside the panel.
.file-change-card {
  margin: 4px 12px;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  font-size: var(--font-size-xs);
}

.file-change-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  cursor: pointer;
  user-select: none;
  transition: background-color var(--motion-duration-fast) var(--motion-ease);

  &:hover {
    background: var(--hover-bg-color);
  }
}

.file-change-path {
  display: flex;
  flex: 1;
  // Enough room for a recognisable part of the file name, however long the host next to it is.
  min-width: 96px;
  color: var(--text-color);
  white-space: nowrap;

  .file-change-card.reverted & {
    color: var(--text-color-tertiary);
    text-decoration: line-through;
  }
}

.file-change-dir {
  flex-shrink: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-color-tertiary);
  text-overflow: ellipsis;
}

.file-change-name {
  flex-shrink: 0;
  max-width: 100%;
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
}

.file-change-icon,
.file-change-arrow,
.file-change-no-diff {
  color: var(--text-color-tertiary);
}

.file-change-host,
.file-change-new,
.file-change-reverted {
  flex-shrink: 0;
  padding: 0 6px;
  color: var(--text-color-secondary);
  line-height: 18px;
  white-space: nowrap;
  background: var(--hover-bg-color);
  border-radius: var(--radius-lg);
}

.file-change-host {
  flex-shrink: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-change-added,
.file-change-removed {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.file-change-added,
.diff-added {
  color: var(--success-color);
}

.file-change-removed,
.diff-removed {
  color: var(--error-color);
}

.file-change-actions {
  flex-shrink: 0;
}

.file-change-revert {
  height: auto;
  padding: 0;
  font-size: var(--font-size-xs);
}

.file-change-arrow {
  flex-shrink: 0;
  font-size: var(--font-size-3xs);
  transition: transform var(--motion-duration-fast) var(--motion-ease);

  .file-change-card.expanded & {
    transform: rotate(90deg);
  }
}

.file-change-body {
  border-top: 1px solid var(--border-color);
}

.file-change-diff {
  max-height: 320px;
  margin: 0;
  // The app styles every <pre> as a boxed code block; the diff fills the card instead.
  padding: 6px 0;
  overflow: auto;
  color: var(--text-color);
  font-family: Menlo, Monaco, Consolas, monospace;
  font-size: var(--font-size-xs);
  line-height: 1.5;
  background: transparent;
  border-radius: 0;

  // Each line is a full-width row so its tint also covers the part scrolled into view.
  > span {
    display: block;
    width: max-content;
    min-width: 100%;
    padding: 0 10px;
  }
}

.diff-hunk {
  color: var(--text-color-tertiary);
}

.diff-added {
  background: color-mix(in srgb, var(--success-color) 12%, transparent);
}

.diff-removed {
  background: color-mix(in srgb, var(--error-color) 12%, transparent);
}

.file-change-no-diff {
  padding: 8px 10px;
}
</style>
