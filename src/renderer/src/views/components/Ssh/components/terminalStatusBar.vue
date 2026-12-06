<template>
  <div class="terminal-status-bar">
    <span
      class="status-item status-connection"
      :class="{ connected: props.connected }"
      :title="props.connected ? t('term.statusConnected') : t('term.statusDisconnected')"
    >
      <span class="status-dot"></span>
      <span class="status-text">{{ props.user ? `${props.user}@${props.host}` : props.host }}</span>
    </span>
    <span
      v-if="props.cwd"
      class="status-item status-cwd"
      :title="props.cwd"
    >
      <span class="status-text">{{ props.cwd }}</span>
    </span>
    <span class="status-spacer"></span>
    <button
      v-if="props.recording"
      class="status-item status-recording"
      :title="props.logFilePath"
      @click="emit('revealLog')"
    >
      <span class="status-dot"></span>
      {{ t('term.statusRecording') }}
    </button>
    <span
      v-if="props.latencyMs !== null"
      class="status-item status-latency"
      :class="latencyLevel"
      :title="t('term.statusLatency')"
    >
      {{ props.latencyMs }} ms
    </span>
    <span
      class="status-item"
      :title="t('term.statusEncoding')"
    >
      {{ props.encoding }}
    </span>
    <span
      class="status-item"
      :title="t('term.statusSize')"
    >
      {{ props.cols }}x{{ props.rows }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    host: string
    user?: string
    cwd?: string
    latencyMs?: number | null
    encoding?: string
    cols: number
    rows: number
    connected: boolean
    recording?: boolean
    logFilePath?: string
  }>(),
  { user: '', cwd: '', latencyMs: null, encoding: 'UTF-8', recording: false, logFilePath: '' }
)

const emit = defineEmits<{ revealLog: [] }>()

const latencyLevel = computed(() => {
  const value = props.latencyMs ?? 0
  if (value >= 300) return 'slow'
  if (value >= 100) return 'medium'
  return 'fast'
})
</script>

<style scoped lang="less">
.terminal-status-bar {
  flex: 0 0 22px;
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 0 8px 0 0;
  font-size: var(--font-size-2xs);
  line-height: 22px;
  color: var(--text-color-secondary);
  border-top: 1px solid var(--border-color-light);
  user-select: none;
  white-space: nowrap;
}

.status-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
  min-width: 0;
}

.status-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-connection {
  flex: 0 1 auto;
}

// The working directory is the first thing to shrink in a narrow split pane.
.status-cwd {
  flex: 0 1 auto;
  color: var(--text-color-tertiary);
}

.status-spacer {
  flex: 1 1 0;
}

.status-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #8c8c8c;
}

.status-connection.connected .status-dot {
  background: var(--success-color);
}

.status-recording {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--error-color);
  font-size: inherit;
  line-height: inherit;
  cursor: pointer;

  .status-dot {
    background: var(--error-color);
  }
}

.status-latency {
  font-variant-numeric: tabular-nums;

  &.fast {
    color: var(--success-color);
  }

  &.medium {
    color: var(--warning-color);
  }

  &.slow {
    color: var(--error-color);
  }
}
</style>
