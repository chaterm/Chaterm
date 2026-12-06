<template>
  <div class="subagents-card">
    <div class="subagents-title">
      <ChatIcon
        name="subagents"
        class="subagents-title-icon"
      />
      <span class="subagents-title-text">{{ $t('ai.subagentsTitle', { count: agents.length }) }}</span>
      <span class="subagents-progress">{{ finishedCount }}/{{ agents.length }}</span>
    </div>
    <div
      v-for="agent in agents"
      :key="agent.taskId"
      class="subagent"
      :class="{ expanded: expandedId === agent.taskId }"
    >
      <div
        class="subagent-row"
        @click="toggle(agent)"
      >
        <span
          class="subagent-status"
          :class="`status-${agent.status}`"
          :title="$t(`ai.subagentStatus.${agent.status}`)"
          :aria-label="$t(`ai.subagentStatus.${agent.status}`)"
        >
          <component :is="STATUS_ICONS[agent.status]" />
        </span>
        <span class="subagent-host">{{ agent.host }}</span>
        <span class="subagent-task">{{ agent.task }}</span>
        <span
          v-if="agent.durationMs !== undefined"
          class="subagent-duration"
          >{{ formatSubagentDuration(agent.durationMs) }}</span
        >
        <ChatIcon
          name="chevronRight"
          class="subagent-arrow"
        />
      </div>
      <div
        v-if="expandedId === agent.taskId"
        class="subagent-body"
      >
        <div class="subagent-task-full">{{ agent.task }}</div>
        <div
          v-if="steps.length === 0"
          class="subagent-empty"
        >
          {{ $t(loadFailed ? 'ai.subagentLoadFailed' : loading ? 'ai.subagentLoading' : 'ai.subagentNoSteps') }}
        </div>
        <pre
          v-for="(step, index) in steps"
          :key="index"
          class="subagent-step"
          :class="`step-${step.kind}`"
          >{{ step.text }}</pre>
        <a-button
          class="subagent-open"
          type="link"
          size="small"
          @click="emit('open', agent)"
        >
          {{ $t('ai.subagentOpenConversation') }}
          <ChatIcon name="export" />
        </a-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  CheckCircleFilled,
  ClockCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  LoadingOutlined,
  MinusCircleFilled
} from '@ant-design/icons-vue'
import type { SubagentInfo } from '@shared/ExtensionMessage'
import ChatIcon from './ChatIcon.vue'
import { formatSubagentDuration, toSubagentSteps, type SubagentStep } from '../subagents'

// How often the steps of a subagent that is still running are read again.
const REFRESH_INTERVAL_MS = 2000
// The newest messages of a subagent are enough to follow it; the full conversation opens in its own tab.
const STEP_MESSAGE_LIMIT = 200

const STATUS_ICONS = {
  queued: ClockCircleOutlined,
  running: LoadingOutlined,
  success: CheckCircleFilled,
  failed: CloseCircleFilled,
  timeout: ClockCircleFilled,
  cancelled: MinusCircleFilled
}

const props = defineProps<{ agents: SubagentInfo[] }>()
const emit = defineEmits<{ open: [agent: SubagentInfo] }>()

// Waiting for a slot or running: the subagent has not finished yet.
const isPending = (status: SubagentInfo['status'] | undefined) => status === 'queued' || status === 'running'

const finishedCount = computed(() => props.agents.filter((agent) => !isPending(agent.status)).length)

const expandedId = ref<string | null>(null)
const steps = ref<SubagentStep[]>([])
const loading = ref(false)
const loadFailed = ref(false)
let refreshTimer: ReturnType<typeof setInterval> | undefined

const loadSteps = async (taskId: string) => {
  try {
    const page = await window.api.chatermGetChatermMessagesPage({ taskId, limit: STEP_MESSAGE_LIMIT, beforeCursor: null })
    // The row may have been collapsed or switched while the request was in flight.
    if (expandedId.value !== taskId) return
    steps.value = toSubagentSteps(page.messages)
    loadFailed.value = false
  } catch {
    if (expandedId.value === taskId) loadFailed.value = true
  } finally {
    if (expandedId.value === taskId) loading.value = false
  }
}

const stopRefreshing = () => {
  clearInterval(refreshTimer)
  refreshTimer = undefined
}

const toggle = (agent: SubagentInfo) => {
  stopRefreshing()
  steps.value = []
  loadFailed.value = false
  if (expandedId.value === agent.taskId) {
    expandedId.value = null
    return
  }
  expandedId.value = agent.taskId
  loading.value = true
  void loadSteps(agent.taskId)
  if (isPending(agent.status)) {
    refreshTimer = setInterval(() => void loadSteps(agent.taskId), REFRESH_INTERVAL_MS)
  }
}

// Once the expanded subagent finishes, read its steps one last time and stop refreshing.
watch(
  () => props.agents.find((agent) => agent.taskId === expandedId.value)?.status,
  (status, previous) => {
    if (isPending(previous) && status && !isPending(status) && expandedId.value) {
      stopRefreshing()
      void loadSteps(expandedId.value)
    }
  }
)

onBeforeUnmount(stopRefreshing)
</script>

<style scoped lang="less">
// Block-level items of a chat message start 12px inside the panel; the row padding puts the text on the 20px line of the prose.
.subagents-card {
  margin: 6px 12px;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  font-size: var(--font-size-xs);
}

.subagents-title {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  color: var(--text-color-secondary);
  background: var(--bg-color-secondary);
}

.subagents-title-icon {
  color: var(--text-color-tertiary);
}

.subagents-title-text {
  flex: 1;
}

.subagents-progress,
.subagent-duration {
  color: var(--text-color-tertiary);
  font-variant-numeric: tabular-nums;
}

.subagent {
  border-top: 1px solid var(--border-color);
}

.subagent-row {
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

.subagent-status {
  display: inline-flex;
  flex-shrink: 0;
  font-size: var(--font-size-sm);

  &.status-queued {
    color: var(--text-color-tertiary);
  }

  &.status-running {
    color: var(--info-color);
  }

  &.status-success {
    color: var(--success-color);
  }

  &.status-failed {
    color: var(--error-color);
  }

  &.status-timeout {
    color: var(--warning-color);
  }

  &.status-cancelled {
    color: var(--text-color-tertiary);
  }
}

.subagent-host {
  flex-shrink: 0;
  max-width: 45%;
  overflow: hidden;
  color: var(--text-color);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subagent-task {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-color-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subagent-arrow {
  flex-shrink: 0;
  color: var(--text-color-tertiary);
  font-size: 10px;
  transition: transform var(--motion-duration-fast) var(--motion-ease);

  .subagent.expanded & {
    transform: rotate(90deg);
  }
}

.subagent-body {
  max-height: 360px;
  // Lines up with the host name of the row above.
  margin: 2px 8px 8px 14px;
  padding-left: 14px;
  overflow: auto;
  border-left: 1px solid var(--border-color-light);
}

.subagent-task-full {
  margin-bottom: 8px;
  color: var(--text-color-tertiary);
  line-height: 1.5;
  white-space: pre-wrap;
}

.subagent-empty {
  margin-bottom: 6px;
  color: var(--text-color-tertiary);
}

.subagent-step {
  margin: 0 0 6px;
  // The app styles every <pre> as a boxed code block; only command output keeps that look here.
  padding: 0;
  background: transparent;
  border-radius: 0;
  color: var(--text-color);
  font-family: inherit;
  font-size: var(--font-size-xs);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;

  &.step-command,
  &.step-output {
    font-family: Menlo, Monaco, Consolas, monospace;
  }

  &.step-command {
    margin-bottom: 4px;

    &::before {
      color: var(--text-color-tertiary);
      content: '$ ';
    }
  }

  &.step-output {
    max-height: 160px;
    padding: 6px 8px;
    overflow: auto;
    color: var(--text-color-secondary);
    // Command output is often a table; wrapping would break its columns, so it scrolls sideways instead.
    white-space: pre;
    background: var(--command-output-bg);
    border-radius: var(--radius-sm);
  }

  &.step-error {
    color: var(--error-color);
  }

  &.step-report {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px dashed var(--border-color-light);
  }
}

.subagent-open {
  height: auto;
  padding: 0;
  font-size: var(--font-size-xs);
}
</style>
