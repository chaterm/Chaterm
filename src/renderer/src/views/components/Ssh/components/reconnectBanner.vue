<template>
  <div
    class="reconnect-banner"
    :class="`is-${state.status}`"
    role="status"
  >
    <span
      v-if="isBusy"
      class="reconnect-banner-spinner"
    ></span>
    <span class="reconnect-banner-text">{{ message }}</span>
    <button
      v-if="canReconnect"
      class="reconnect-banner-button"
      type="button"
      @mousedown.prevent
      @click="emit('reconnect')"
    >
      {{ t('common.reconnect') }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { canReconnectManually, type ReconnectBannerState } from '../utils/reconnectBanner'

const props = defineProps<{ state: ReconnectBannerState }>()
const emit = defineEmits<{ (e: 'reconnect'): void }>()

const { t } = useI18n()

const remainingSeconds = ref(0)
let countdownTimer: ReturnType<typeof setInterval> | null = null

const stopCountdown = () => {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
}

watch(
  () => props.state,
  (state) => {
    stopCountdown()
    if (state.status !== 'waitingRetry') return
    remainingSeconds.value = state.seconds
    countdownTimer = setInterval(() => {
      // The retry itself is driven by the parent; the countdown only stops at 1
      // so the banner never shows "retrying in 0 seconds".
      if (remainingSeconds.value > 1) {
        remainingSeconds.value -= 1
      } else {
        stopCountdown()
      }
    }, 1000)
  },
  { immediate: true }
)

onBeforeUnmount(stopCountdown)

const isBusy = computed(() => props.state.status === 'connecting' || props.state.status === 'attempting')
const canReconnect = computed(() => canReconnectManually(props.state))

const message = computed(() => {
  const state = props.state
  switch (state.status) {
    case 'connecting':
      return t('ssh.reconnecting')
    case 'attempting':
      return t('ssh.autoReconnect.attemptProgress', { current: state.current, max: state.max })
    case 'waitingRetry':
      return t('ssh.autoReconnect.retryingInSeconds', { seconds: remainingSeconds.value })
    case 'offline':
      return t('ssh.autoReconnect.networkOfflineWaitingRestoration')
    case 'failed':
      return t('ssh.autoReconnect.stoppedAfterMaxAttempts', { max: state.max })
    default:
      return `${t('ssh.disconnected')} ${t('ssh.pressEnterToReconnect')}`
  }
})
</script>

<style scoped lang="less">
.reconnect-banner {
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 48px);
  padding: 6px 8px 6px 12px;
  font-size: var(--font-size-xs);
  line-height: 20px;
  color: var(--text-color);
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
  border-left: 3px solid var(--warning-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  transform: translateX(-50%);

  &.is-disconnected,
  &.is-failed {
    border-left-color: var(--error-color);
  }
}

.reconnect-banner-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reconnect-banner-spinner {
  flex: none;
  width: 12px;
  height: 12px;
  border: 2px solid var(--border-color-light);
  border-top-color: var(--primary-color);
  border-radius: 50%;
  animation: reconnect-banner-spin 0.8s linear infinite;
}

.reconnect-banner-button {
  flex: none;
  padding: 0 10px;
  font-size: var(--font-size-xs);
  line-height: 22px;
  color: #fff;
  cursor: pointer;
  background: var(--primary-color);
  border: none;
  border-radius: var(--radius-sm);

  &:hover {
    background: var(--primary-color-hover);
  }
}

@keyframes reconnect-banner-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
