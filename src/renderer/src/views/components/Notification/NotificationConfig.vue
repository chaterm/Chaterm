<template>
  <div class="item-detail-root">
    <div class="item-detail-header">
      <h3>{{ $t('notification.title') }}</h3>
      <a-button
        size="small"
        class="guide-btn"
        @click="guideOpen = !guideOpen"
      >
        {{ $t('notification.guide.title') }}
      </a-button>
      <a-button
        size="small"
        type="primary"
        class="add-channel-btn"
        @click="startEdit()"
      >
        {{ $t('notification.add') }}
      </a-button>
    </div>
    <p class="item-detail-hint channel-description">{{ $t('notification.description') }}</p>

    <div
      v-if="guideOpen"
      class="item-detail-section channel-guide"
    >
      <div class="item-detail-section-title">{{ $t('notification.guide.title') }}</div>
      <div class="guide-steps">
        <div
          v-for="(step, index) in GUIDE_STEPS"
          :key="step"
          class="guide-step"
        >
          <span class="guide-step-number">{{ index + 1 }}</span>
          <div class="guide-step-title">{{ $t(`notification.guide.${step}Title`) }}</div>
          <div class="guide-step-desc">{{ $t(`notification.guide.${step}Desc`) }}</div>
        </div>
      </div>
      <div
        v-for="type in NOTIFICATION_CHANNEL_TYPES"
        :key="type"
        class="guide-platform"
      >
        <span class="guide-platform-name">{{ $t(`notification.types.${type}`) }}</span>
        <span class="guide-platform-path">{{ $t(`notification.guide.path.${type}`) }}</span>
        <a
          class="guide-docs-link"
          @click="openDocs(type)"
          >{{ $t('notification.guide.docs') }}</a
        >
      </div>
    </div>

    <div
      v-if="form"
      class="item-detail-section channel-form"
    >
      <div class="item-detail-section-title">{{ editingId ? $t('notification.edit') : $t('notification.add') }}</div>
      <a-form layout="vertical">
        <div class="form-columns">
          <a-form-item :label="$t('notification.type')">
            <a-select
              v-model:value="form.type"
              class="channel-type-select"
              :options="typeOptions"
            />
          </a-form-item>
          <a-form-item :label="$t('notification.name')">
            <a-input
              v-model:value="form.name"
              class="channel-name-input"
              :placeholder="$t('notification.namePlaceholder')"
            />
          </a-form-item>
        </div>
        <a-form-item :label="$t('notification.webhookUrl')">
          <a-input
            v-model:value="form.webhookUrl"
            class="channel-url-input"
            :placeholder="WEBHOOK_PLACEHOLDERS[form.type]"
          />
        </a-form-item>
        <a-form-item
          v-if="form.type !== 'wecom'"
          :label="$t('notification.secret')"
        >
          <a-input-password
            v-model:value="form.secret"
            class="channel-secret-input"
            :placeholder="$t('notification.secretPlaceholder')"
          />
        </a-form-item>
        <a-form-item :label="$t('notification.events')">
          <a-checkbox-group
            v-model:value="form.events"
            class="channel-events"
            :options="eventOptions"
          />
        </a-form-item>
      </a-form>
      <div class="channel-form-actions">
        <a-button
          size="small"
          class="test-btn"
          :loading="testing"
          @click="sendTest(form)"
        >
          {{ $t('notification.test') }}
        </a-button>
        <a-button
          size="small"
          class="cancel-btn"
          @click="form = null"
        >
          {{ $t('common.cancel') }}
        </a-button>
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
    </div>

    <div
      v-for="channel in channels"
      :key="channel.id"
      class="item-detail-section channel-row"
      :class="{ disabled: !channel.enabled }"
    >
      <span
        class="channel-badge"
        :class="`is-${channel.type}`"
      >
        <MessageFilled />
      </span>
      <div class="channel-main">
        <div class="channel-name">{{ channel.name }}</div>
        <div class="channel-sub">{{ describeChannel(channel) }}</div>
      </div>
      <a-switch
        size="small"
        class="channel-switch"
        :checked="channel.enabled"
        @change="(checked: boolean) => setEnabled(channel, checked)"
      />
      <a-button
        size="small"
        class="row-test-btn"
        @click="sendTest(channel)"
      >
        {{ $t('notification.test') }}
      </a-button>
      <a-button
        size="small"
        class="row-edit-btn"
        @click="startEdit(channel)"
      >
        {{ $t('common.edit') }}
      </a-button>
      <a-popconfirm
        :title="$t('notification.deleteConfirm', { name: channel.name })"
        :ok-text="$t('common.delete')"
        :cancel-text="$t('common.cancel')"
        ok-type="danger"
        @confirm="deleteChannel(channel)"
      >
        <a-button
          size="small"
          danger
          class="row-delete-btn"
        >
          {{ $t('common.delete') }}
        </a-button>
      </a-popconfirm>
    </div>
    <EmptyState
      v-if="channels.length === 0 && !form"
      compact
      :title="$t('notification.empty')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message, notification } from 'ant-design-vue'
import { MessageFilled } from '@ant-design/icons-vue'
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import {
  NOTIFICATION_CHANNEL_TYPES,
  NOTIFICATION_EVENTS,
  type NotificationChannel,
  type NotificationChannelInput,
  type NotificationChannelType
} from '@shared/notification-channel'
import { ipcErrorMessage } from '@views/components/ScheduledTasks/scheduleText'

const logger = createRendererLogger('notification.config')
const { t } = useI18n()

const WEBHOOK_PLACEHOLDERS: Record<NotificationChannelType, string> = {
  wecom: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
  dingtalk: 'https://oapi.dingtalk.com/robot/send?access_token=...',
  feishu: 'https://open.feishu.cn/open-apis/bot/v2/hook/...'
}

// Each platform's own instructions for adding a group robot.
const ROBOT_DOCS: Record<NotificationChannelType, string> = {
  wecom: 'https://developer.work.weixin.qq.com/document/path/91770',
  dingtalk: 'https://open.dingtalk.com/document/robots/custom-robot-access',
  feishu: 'https://open.feishu.cn/document/client-docs/bot-v3/add-custom-bot'
}

// The setup guide walks through these steps in order; their texts come from the locale files.
const GUIDE_STEPS = ['addRobot', 'copyUrl', 'addChannel', 'test'] as const

const channels = ref<NotificationChannel[]>([])
// The setup guide opens by itself while there is no channel yet.
const guideOpen = ref(false)
// The channel being added or edited; null while the form is closed.
const form = ref<NotificationChannelInput | null>(null)
const editingId = ref('')
const saving = ref(false)
const testing = ref(false)

const typeOptions = computed(() => NOTIFICATION_CHANNEL_TYPES.map((type) => ({ value: type, label: t(`notification.types.${type}`) })))
const eventOptions = computed(() => NOTIFICATION_EVENTS.map((event) => ({ value: event, label: t(`notification.event.${event}`) })))

const describeChannel = (channel: NotificationChannel): string => {
  const events = channel.events.map((event) => t(`notification.event.${event}`)).join(', ')
  return `${t(`notification.types.${channel.type}`)} · ${events || t('notification.noEvents')}`
}

const showError = (error: unknown) => {
  notification.error({ message: t('notification.operationFailed'), description: ipcErrorMessage(error), duration: 5 })
}

const toInput = (channel: NotificationChannelInput): NotificationChannelInput => ({
  type: channel.type,
  name: channel.name,
  webhookUrl: channel.webhookUrl,
  secret: channel.secret,
  enabled: channel.enabled,
  events: [...channel.events]
})

const loadChannels = async () => {
  try {
    channels.value = await window.api.listNotificationChannels()
  } catch (error) {
    logger.error('Failed to load notification channels', { error: error })
  }
}

// Without a channel this opens the form for a new one.
const startEdit = (channel?: NotificationChannel) => {
  editingId.value = channel?.id ?? ''
  form.value = channel ? toInput(channel) : { type: 'wecom', name: '', webhookUrl: '', secret: '', enabled: true, events: [...NOTIFICATION_EVENTS] }
}

const save = async () => {
  if (!form.value) return
  saving.value = true
  try {
    await window.api.saveNotificationChannel(toInput(form.value), editingId.value || undefined)
    message.success(t('common.saved'), 2)
    form.value = null
    await loadChannels()
  } catch (error) {
    showError(error)
  } finally {
    saving.value = false
  }
}

const setEnabled = async (channel: NotificationChannel, enabled: boolean) => {
  try {
    await window.api.saveNotificationChannel({ ...toInput(channel), enabled }, channel.id)
    await loadChannels()
  } catch (error) {
    showError(error)
  }
}

const sendTest = async (channel: NotificationChannelInput | null) => {
  if (!channel) return
  testing.value = true
  try {
    await window.api.testNotificationChannel(toInput(channel))
    message.success(t('notification.testSent'), 3)
  } catch (error) {
    showError(error)
  } finally {
    testing.value = false
  }
}

const deleteChannel = async (channel: NotificationChannel) => {
  try {
    await window.api.deleteNotificationChannel(channel.id)
    if (editingId.value === channel.id) form.value = null
    await loadChannels()
  } catch (error) {
    showError(error)
  }
}

const openDocs = (type: NotificationChannelType) => window.api.openExternalUrl(ROBOT_DOCS[type])

onMounted(async () => {
  await loadChannels()
  guideOpen.value = channels.value.length === 0
})
</script>

<style scoped lang="less">
@import '../../../assets/item-panel.less';

.channel-description {
  margin: -8px 0 16px;
}

.guide-steps {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 28px;
  margin-bottom: 16px;
}

.guide-step {
  position: relative;
  padding: 12px;
  border: 1px solid var(--card-border);
  border-radius: var(--radius-lg);

  // Arrow pointing at the next step.
  &:not(:last-child)::after {
    content: '\2192';
    position: absolute;
    top: 50%;
    right: -22px;
    transform: translateY(-50%);
    color: var(--text-color-tertiary);
    font-size: var(--font-size-lg);
  }
}

.guide-step-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--primary-color);
  color: #fff;
  font-size: var(--font-size-xs);
}

.guide-step-title {
  margin: 8px 0 4px;
  color: var(--text-color);
  font-size: var(--font-size-md);
}

.guide-step-desc,
.guide-platform {
  color: var(--text-color-secondary);
  font-size: var(--font-size-xs);
  line-height: 1.6;
}

.guide-platform {
  display: flex;
  gap: 12px;
  padding: 4px 0;
}

.guide-platform-name {
  flex-shrink: 0;
  width: 72px;
  color: var(--text-color);
}

.guide-platform-path {
  flex: 1;
  min-width: 0;
}

.guide-docs-link {
  flex-shrink: 0;
  color: var(--primary-color);
}

.form-columns {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 16px;
}

.channel-type-select {
  width: 100%;
}

// The password input is wrapped in a box of its own, which the shared input styles do not reach.
.channel-secret-input {
  border-color: var(--select-border) !important;
  background-color: var(--select-bg) !important;

  &:hover,
  &:focus-within {
    border-color: var(--input-focus-border) !important;
  }

  :deep(.ant-input) {
    background-color: transparent !important;
  }

  :deep(.ant-input-password-icon) {
    color: var(--text-color-secondary);
  }
}

.channel-events :deep(.ant-checkbox-wrapper) {
  color: var(--text-color);
}

.channel-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.channel-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;

  &.disabled .channel-name,
  &.disabled .channel-sub {
    color: var(--text-color-tertiary);
  }
}

.channel-badge {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-lg);
  color: #fff;
  font-size: var(--font-size-lg);

  &.is-wecom {
    background: #07c160;
  }

  &.is-dingtalk {
    background: var(--primary-color);
  }

  &.is-feishu {
    background: #00b8a9;
  }
}

.channel-main {
  flex: 1;
  min-width: 0;
}

.channel-name,
.channel-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.channel-name {
  color: var(--text-color);
  font-size: var(--font-size-md);
}

.channel-sub {
  margin-top: 2px;
  color: var(--text-color-secondary-light);
  font-size: var(--font-size-xs);
}
</style>
