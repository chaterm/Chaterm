<template>
  <div class="item-detail-root">
    <div class="item-detail-header">
      <h3>{{ isNew ? $t('scheduledTask.add') : form.name }}</h3>
      <span
        class="task-mode-tag"
        :class="{ 'is-write': form.allowWrites }"
        >{{ form.allowWrites ? $t('scheduledTask.writesAllowedTag') : $t('scheduledTask.readOnlyTag') }}</span
      >
      <template v-if="!isNew">
        <a-button
          size="small"
          class="run-now-btn"
          :disabled="runs[0]?.status === 'running'"
          @click="runNow"
        >
          {{ $t('scheduledTask.runNow') }}
        </a-button>
        <a-button
          size="small"
          danger
          class="delete-btn"
          @click="confirmDelete"
        >
          {{ $t('common.delete') }}
        </a-button>
      </template>
      <a-button
        size="small"
        type="primary"
        class="save-btn"
        :loading="saving"
        @click="save"
      >
        {{ $t('common.save') }}
      </a-button>
    </div>
    <p class="item-detail-hint task-description">{{ $t('scheduledTask.description') }}</p>
    <div
      v-if="isNew"
      class="task-templates"
    >
      <span class="item-detail-hint">{{ $t('scheduledTask.templates.title') }}</span>
      <a-button
        v-for="template in TASK_TEMPLATES"
        :key="template.key"
        size="small"
        class="template-btn"
        @click="applyTemplate(template)"
      >
        {{ $t(`scheduledTask.templates.${template.key}.name`) }}
      </a-button>
    </div>

    <div class="item-detail-section">
      <a-form layout="vertical">
        <a-form-item :label="$t('scheduledTask.name')">
          <a-input
            v-model:value="form.name"
            class="task-name-input"
          />
        </a-form-item>
        <a-form-item :label="$t('scheduledTask.prompt')">
          <a-textarea
            v-model:value="form.prompt"
            class="task-prompt-input"
            :placeholder="$t('scheduledTask.promptPlaceholder')"
            :auto-size="{ minRows: 4, maxRows: 12 }"
          />
        </a-form-item>
        <a-form-item :label="$t('scheduledTask.hosts')">
          <a-select
            v-model:value="form.hostUuids"
            mode="multiple"
            class="task-hosts-select"
            :options="hostSelectOptions"
            :placeholder="$t('scheduledTask.hostsPlaceholder')"
            option-filter-prop="label"
          />
        </a-form-item>
        <a-form-item :label="$t('scheduledTask.schedule')">
          <div class="schedule-row">
            <a-select
              v-model:value="form.kind"
              class="schedule-kind-select"
              :options="kindOptions"
            />
            <a-input-number
              v-if="form.kind === 'hourly'"
              v-model:value="form.minute"
              :min="0"
              :max="59"
              :addon-before="$t('scheduledTask.minute')"
            />
            <a-select
              v-if="form.kind === 'weekly'"
              v-model:value="form.weekday"
              class="schedule-weekday-select"
              :options="weekdayOptions"
            />
            <a-input
              v-if="form.kind === 'daily' || form.kind === 'weekly'"
              v-model:value="form.time"
              class="schedule-time-input"
              placeholder="08:00"
            />
            <a-input
              v-if="form.kind === 'once'"
              v-model:value="form.at"
              class="schedule-at-input"
              placeholder="YYYY-MM-DD HH:mm"
            />
            <a-input
              v-if="form.kind === 'cron'"
              v-model:value="form.expression"
              class="schedule-cron-input"
              :placeholder="$t('scheduledTask.cronPlaceholder')"
            />
          </div>
        </a-form-item>
        <div class="form-columns">
          <a-form-item :label="$t('scheduledTask.model')">
            <a-select
              v-model:value="form.modelName"
              class="task-model-select"
              allow-clear
              :options="modelSelectOptions"
              :placeholder="$t('scheduledTask.modelDefault')"
            />
          </a-form-item>
          <a-form-item :label="$t('scheduledTask.timeout')">
            <a-input-number
              v-model:value="form.timeoutMinutes"
              class="task-timeout-input"
              :min="1"
              :max="MAX_RUN_TIMEOUT_MINUTES"
              :precision="0"
            />
          </a-form-item>
        </div>
        <a-form-item :label="$t('scheduledTask.enabled')">
          <a-switch
            v-model:checked="form.enabled"
            size="small"
            class="task-enabled-switch"
          />
        </a-form-item>
        <a-form-item :label="$t('scheduledTask.allowWrites')">
          <a-switch
            :checked="form.allowWrites"
            size="small"
            class="allow-writes-switch"
            @change="onAllowWritesChange"
          />
          <p class="item-detail-hint">{{ $t('scheduledTask.allowWritesDescription') }}</p>
        </a-form-item>
      </a-form>
    </div>

    <div
      v-if="!isNew"
      class="item-detail-section run-history"
    >
      <div class="item-detail-section-title">{{ $t('scheduledTask.runHistory') }}</div>
      <div class="item-detail-hint next-run">{{ $t('scheduledTask.nextRun') }}: {{ nextRunAt ? formatTime(nextRunAt) : '-' }}</div>
      <div
        v-if="runs.length === 0"
        class="item-detail-hint no-runs"
      >
        {{ $t('scheduledTask.noRuns') }}
      </div>
      <div
        v-for="run in runs"
        :key="run.id"
        class="run-row"
      >
        <div class="run-row-head">
          <span :class="['run-status', `is-${run.status}`]">{{ $t(`scheduledTask.status.${run.status}`) }}</span>
          <span class="run-time">{{ formatTime(run.startedAt) }}</span>
          <span
            v-if="run.finishedAt"
            class="run-duration"
            >{{ Math.round((run.finishedAt - run.startedAt) / 1000) }}s</span
          >
        </div>
        <div
          v-if="run.error"
          class="run-error"
        >
          {{ run.error }}
        </div>
        <div
          v-if="run.blockedCommands.length > 0"
          class="run-blocked"
        >
          <div>{{ $t('scheduledTask.blockedCommands', { count: run.blockedCommands.length }) }}</div>
          <code
            v-for="(command, index) in run.blockedCommands"
            :key="index"
            >{{ command }}</code
          >
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Modal, message, notification } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { Host } from '@shared/WebviewMessage'
import {
  DEFAULT_RUN_TIMEOUT_MINUTES,
  MAX_RUN_TIMEOUT_MINUTES,
  type ScheduleSpec,
  type ScheduledTask,
  type ScheduledTaskInput,
  type ScheduledTaskRun
} from '@shared/scheduled-task'
import { getGlobalState } from '@renderer/agent/storage/state'
import eventBus from '@/utils/eventBus'
import { formatTime, ipcErrorMessage } from './scheduleText'

// An empty taskId is the form for a new task.
const props = defineProps<{ taskId: string }>()

const logger = createRendererLogger('scheduledTasks.detail')
const { t } = useI18n()

interface TaskForm {
  name: string
  prompt: string
  hostUuids: string[]
  kind: ScheduleSpec['kind']
  minute: number
  time: string
  weekday: number
  expression: string
  at: string
  enabled: boolean
  allowWrites: boolean
  // undefined means the default model.
  modelName?: string
  timeoutMinutes: number
}

// One asset as returned by getUserHosts: a personal host, or a bastion with the assets behind it.
interface HostTreeItem {
  label?: string
  title?: string
  uuid: string
  connection: string
  assetType?: string
  organizationUuid?: string
  selectable?: boolean
  children?: HostTreeItem[]
}

// A host the form can select. `group` is the bastion it sits behind, if any.
interface HostChoice {
  host: Host
  label: string
  group?: string
}

interface TaskTemplate {
  key: string
  schedule: ScheduleSpec
}

// Inspection templates offered on the new-task form. Name and prompt come from the locale files.
// They only read from the hosts, so they work with the read-only default.
const TASK_TEMPLATES: TaskTemplate[] = [
  { key: 'systemHealth', schedule: { kind: 'daily', time: '08:00' } },
  { key: 'diskUsage', schedule: { kind: 'daily', time: '08:00' } },
  { key: 'serviceStatus', schedule: { kind: 'hourly', minute: 0 } },
  { key: 'securityAudit', schedule: { kind: 'daily', time: '09:00' } },
  { key: 'logErrors', schedule: { kind: 'daily', time: '08:30' } },
  { key: 'certExpiry', schedule: { kind: 'weekly', weekday: 1, time: '09:00' } }
]

// How often the run history is reloaded so a running task shows its result.
const REFRESH_INTERVAL_MS = 15_000

const isNew = computed(() => !props.taskId)
const form = ref<TaskForm>({
  name: '',
  prompt: '',
  hostUuids: [],
  kind: 'daily',
  minute: 0,
  time: '08:00',
  weekday: 1,
  expression: '',
  at: '',
  enabled: true,
  allowWrites: false,
  modelName: undefined,
  timeoutMinutes: DEFAULT_RUN_TIMEOUT_MINUTES
})
// Hosts the task had when it was loaded.
const savedHosts = ref<Host[]>([])
const hostChoices = ref<HostChoice[]>([])
const modelNames = ref<string[]>([])
const runs = ref<ScheduledTaskRun[]>([])
const nextRunAt = ref<number | null>(null)
const saving = ref(false)
let refreshTimer: ReturnType<typeof setInterval> | undefined

const kindOptions = computed(() =>
  (['once', 'hourly', 'daily', 'weekly', 'cron'] as const).map((kind) => ({ value: kind, label: t(`scheduledTask.kind.${kind}`) }))
)
const weekdayOptions = computed(() => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ value: day, label: t(`scheduledTask.weekday.${day}`) })))
const modelSelectOptions = computed(() => modelNames.value.map((name) => ({ value: name, label: name })))
// Hosts saved earlier stay selectable even if they are no longer in the asset list.
const allHostChoices = computed<HostChoice[]>(() => {
  const missing = savedHosts.value.filter((host) => !hostChoices.value.some((choice) => choice.host.uuid === host.uuid))
  return [...hostChoices.value, ...missing.map((host) => ({ host, label: host.host }))]
})
// Personal hosts come first as plain options; assets behind a bastion are grouped under its name.
const hostSelectOptions = computed(() => {
  const toOption = (choice: HostChoice) => ({ value: choice.host.uuid, label: choice.label })
  const groups = new Map<string, HostChoice[]>()
  for (const choice of allHostChoices.value) {
    if (!choice.group) continue
    groups.set(choice.group, [...(groups.get(choice.group) ?? []), choice])
  }
  return [
    ...allHostChoices.value.filter((choice) => !choice.group).map(toOption),
    ...[...groups].map(([group, choices]) => ({ label: group, options: choices.map(toOption) }))
  ]
})

const showError = (error: unknown) => {
  notification.error({ message: t('scheduledTask.operationFailed'), description: ipcErrorMessage(error), duration: 5 })
}

const closeTab = () => eventBus.emit('itemTabClosed', { content: 'scheduledTaskDetail', itemId: props.taskId })

// The form fields that hold a schedule; fields the kind does not use get their defaults.
const scheduleFields = (schedule: ScheduleSpec) => ({
  kind: schedule.kind,
  minute: schedule.kind === 'hourly' ? schedule.minute : 0,
  time: schedule.kind === 'daily' || schedule.kind === 'weekly' ? schedule.time : '08:00',
  weekday: schedule.kind === 'weekly' ? schedule.weekday : 1,
  expression: schedule.kind === 'cron' ? schedule.expression : '',
  at: schedule.kind === 'once' ? schedule.at : ''
})

const applyTask = (task: ScheduledTask) => {
  form.value = {
    name: task.name,
    prompt: task.prompt,
    hostUuids: task.hosts.map((host) => host.uuid),
    ...scheduleFields(task.schedule),
    enabled: task.enabled,
    allowWrites: task.allowWrites,
    modelName: task.modelName,
    timeoutMinutes: task.timeoutMinutes
  }
  savedHosts.value = task.hosts
}

// Fills the name, prompt and schedule; hosts and the other settings stay as they are.
const applyTemplate = (template: TaskTemplate) => {
  form.value = {
    ...form.value,
    name: t(`scheduledTask.templates.${template.key}.name`),
    prompt: t(`scheduledTask.templates.${template.key}.prompt`),
    ...scheduleFields(template.schedule)
  }
}

/** Reload what the scheduler reports: next run time and run history. `withForm` also resets the form. */
const loadTask = async (withForm: boolean) => {
  if (isNew.value) return
  try {
    const task = (await window.api.listScheduledTasks()).find((item) => item.id === props.taskId)
    if (!task) return
    if (withForm) applyTask(task)
    nextRunAt.value = task.nextRunAt
    runs.value = await window.api.listScheduledTaskRuns(props.taskId)
  } catch (error) {
    logger.error('Failed to load scheduled task', { error: error })
  }
}

const toHostChoice = (item: HostTreeItem, group?: string): HostChoice => ({
  host: {
    host: item.label || '',
    uuid: item.uuid,
    connection: item.connection,
    ...(item.organizationUuid ? { organizationUuid: item.organizationUuid } : {}),
    ...(item.assetType ? { assetType: item.assetType } : {})
  },
  // Assets behind a bastion can share an IP, so show their remark next to it.
  label: item.title && item.title !== item.label ? `${item.label || ''} (${item.title})` : item.label || '',
  group
})

const loadHosts = async () => {
  try {
    const result = await window.api.getUserHosts('', 500)
    const personal: HostTreeItem[] = result?.data?.personal ?? []
    const bastions: HostTreeItem[] = result?.data?.jumpservers ?? []
    hostChoices.value = [
      ...personal.map((item) => toHostChoice(item)),
      ...bastions.flatMap((bastion) =>
        (bastion.children ?? []).filter((child) => child.selectable !== false).map((child) => toHostChoice(child, bastion.label || bastion.uuid))
      )
    ]
  } catch (error) {
    logger.error('Failed to load hosts for scheduled tasks', { error: error })
  }
}

const loadModels = async () => {
  try {
    const options = ((await getGlobalState('modelOptions')) as Array<{ name: string; checked?: boolean }> | undefined) ?? []
    modelNames.value = options.filter((option) => option.checked).map((option) => option.name)
  } catch (error) {
    logger.error('Failed to load models for scheduled tasks', { error: error })
  }
}

const buildSchedule = (value: TaskForm): ScheduleSpec => {
  switch (value.kind) {
    case 'hourly':
      return { kind: 'hourly', minute: value.minute }
    case 'daily':
      return { kind: 'daily', time: value.time }
    case 'weekly':
      return { kind: 'weekly', weekday: value.weekday, time: value.time }
    case 'once':
      return { kind: 'once', at: value.at }
    default:
      return { kind: 'cron', expression: value.expression }
  }
}

// Turning writes on needs an explicit confirmation; turning them off does not.
const onAllowWritesChange = (checked: boolean) => {
  if (!checked) {
    form.value.allowWrites = false
    return
  }
  Modal.confirm({
    title: t('scheduledTask.allowWritesConfirmTitle'),
    content: t('scheduledTask.allowWritesConfirmContent'),
    okText: t('scheduledTask.allowWritesConfirmOk'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    onOk: () => {
      form.value.allowWrites = true
    }
  })
}

const toInput = (value: TaskForm): ScheduledTaskInput => ({
  name: value.name,
  prompt: value.prompt,
  hosts: allHostChoices.value.filter((choice) => value.hostUuids.includes(choice.host.uuid)).map((choice) => ({ ...choice.host })),
  schedule: buildSchedule(value),
  enabled: value.enabled,
  allowWrites: value.allowWrites,
  modelName: value.modelName,
  timeoutMinutes: value.timeoutMinutes
})

const save = async () => {
  saving.value = true
  try {
    const id = await window.api.saveScheduledTask(toInput(form.value), props.taskId || undefined)
    message.success(t('common.saved'), 2)
    eventBus.emit('scheduledTasksChanged')
    if (isNew.value) {
      // Replace the "new task" tab with the tab of the task that now exists.
      closeTab()
      eventBus.emit('openUserTab', { key: 'scheduledTaskDetail', title: form.value.name, props: { itemId: id } })
    } else {
      await loadTask(false)
    }
  } catch (error) {
    showError(error)
  } finally {
    saving.value = false
  }
}

const runNow = async () => {
  try {
    await window.api.runScheduledTaskNow(props.taskId)
    message.success(t('scheduledTask.runStarted'), 3)
    eventBus.emit('scheduledTasksChanged')
    await loadTask(false)
  } catch (error) {
    showError(error)
  }
}

const confirmDelete = () => {
  Modal.confirm({
    title: t('scheduledTask.deleteConfirm', { name: form.value.name }),
    okText: t('common.delete'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    onOk: async () => {
      try {
        await window.api.deleteScheduledTask(props.taskId)
        eventBus.emit('scheduledTasksChanged')
        closeTab()
      } catch (error) {
        showError(error)
      }
    }
  })
}

onMounted(() => {
  void loadTask(true)
  void loadHosts()
  void loadModels()
  if (!isNew.value) refreshTimer = setInterval(() => void loadTask(false), REFRESH_INTERVAL_MS)
})

onBeforeUnmount(() => {
  clearInterval(refreshTimer)
})
</script>

<style scoped lang="less">
@import '../../../assets/item-panel.less';

.task-description {
  margin: -8px 0 16px;
}

.task-templates {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;

  .item-detail-hint {
    margin: 0;
  }
}

.task-mode-tag {
  flex-shrink: 0;
  padding: 0 8px;
  border: 1px solid var(--card-border);
  border-radius: var(--radius-sm);
  background: var(--bg-color-quaternary);
  color: var(--text-color-secondary);
  font-size: var(--font-size-xs);
  line-height: 20px;

  &.is-write {
    border-color: var(--error-color);
    background: transparent;
    color: var(--error-color);
  }
}

.schedule-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.schedule-kind-select,
.schedule-weekday-select {
  width: 160px;
}

.schedule-time-input {
  width: 100px;
}

.schedule-at-input {
  width: 180px;
}

.schedule-cron-input {
  flex: 1;
  min-width: 240px;
}

.form-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 200px;
  gap: 16px;
}

.task-model-select,
.task-timeout-input {
  width: 100%;
}

.run-row {
  padding: 10px 0;
  border-top: 1px solid var(--card-border);
  font-size: var(--font-size-xs);
}

.next-run,
.no-runs {
  margin-bottom: 10px;
}

.run-row-head {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--text-color-secondary);
}

.run-status {
  font-weight: 600;

  &.is-success {
    color: var(--success-color);
  }

  &.is-failed,
  &.is-timeout {
    color: var(--error-color);
  }

  &.is-running {
    color: var(--info-color);
  }
}

.run-duration {
  color: var(--text-color-secondary-light);
}

.run-error {
  margin-top: 4px;
  color: var(--error-color);
  word-break: break-word;
}

.run-blocked {
  margin-top: 4px;
  color: var(--text-color-secondary-light);

  code {
    display: block;
    margin-top: 2px;
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    background: var(--command-output-bg);
    color: var(--text-color-secondary);
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
