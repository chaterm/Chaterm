<template>
  <div class="item-panel-root">
    <div class="panel_header">
      <span class="panel_title">{{ $t('scheduledTask.title') }}</span>
    </div>
    <div class="item-toolbar">
      <a-input
        v-model:value="search"
        class="item-search"
        :placeholder="$t('common.search')"
      >
        <template #suffix>
          <SearchOutlined />
        </template>
      </a-input>
      <a-tooltip :title="$t('scheduledTask.add')">
        <a-button
          size="small"
          class="item-add-button"
          @click="openTask('')"
        >
          <template #icon><PlusOutlined /></template>
        </a-button>
      </a-tooltip>
    </div>

    <div class="item-list">
      <div
        v-for="task in filteredTasks"
        :key="task.id"
        class="item-row"
        :class="{ active: selectedId === task.id, disabled: !task.enabled }"
        @click="openTask(task.id, task.name)"
      >
        <span
          class="task-status-dot"
          :class="`is-${task.lastRun?.status ?? 'none'}`"
        />
        <div class="item-row-main">
          <div class="item-row-title">{{ task.name }}</div>
          <div class="item-row-sub">{{ describeSchedule(task.schedule, t) }}</div>
        </div>
        <span
          v-if="task.allowWrites"
          class="task-write-tag"
          >{{ $t('scheduledTask.writesAllowedTag') }}</span
        >
      </div>
      <EmptyState
        v-if="filteredTasks.length === 0"
        compact
        :title="$t('scheduledTask.empty')"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PlusOutlined, SearchOutlined } from '@ant-design/icons-vue'
import type { ScheduledTask } from '@shared/scheduled-task'
import eventBus from '@/utils/eventBus'
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import { describeSchedule } from './scheduleText'

const logger = createRendererLogger('scheduledTasks.panel')
const { t } = useI18n()

// How often the list is reloaded so the run status stays current.
const REFRESH_INTERVAL_MS = 30_000

const tasks = ref<ScheduledTask[]>([])
const search = ref('')
const selectedId = ref('')
let refreshTimer: ReturnType<typeof setInterval> | undefined

const filteredTasks = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return keyword ? tasks.value.filter((task) => task.name.toLowerCase().includes(keyword)) : tasks.value
})

const loadTasks = async () => {
  try {
    tasks.value = await window.api.listScheduledTasks()
  } catch (error) {
    logger.error('Failed to load scheduled tasks', { error: error })
  }
}

// An empty id opens the form for a new task.
const openTask = (id: string, name?: string) => {
  selectedId.value = id
  eventBus.emit('openUserTab', { key: 'scheduledTaskDetail', title: name || t('scheduledTask.add'), props: { itemId: id } })
}

onMounted(() => {
  void loadTasks()
  refreshTimer = setInterval(() => void loadTasks(), REFRESH_INTERVAL_MS)
  eventBus.on('scheduledTasksChanged', loadTasks)
})

onBeforeUnmount(() => {
  clearInterval(refreshTimer)
  eventBus.off('scheduledTasksChanged', loadTasks)
})
</script>

<style scoped lang="less">
@import '../../../assets/item-panel.less';

.task-status-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-color-tertiary);

  &.is-success {
    background: var(--success-color);
  }

  &.is-failed,
  &.is-timeout {
    background: var(--error-color);
  }

  &.is-running {
    background: var(--info-color);
  }
}

.task-write-tag {
  flex-shrink: 0;
  padding: 0 6px;
  border: 1px solid var(--error-color);
  border-radius: var(--radius-sm);
  color: var(--error-color);
  font-size: var(--font-size-2xs);
  line-height: 18px;
}
</style>
