<template>
  <div
    ref="wrapperRef"
    class="user-message-wrapper"
    :class="{ 'is-editing': isEditing }"
  >
    <!-- Opaque backdrop (always rendered for sticky positioning) -->
    <div class="user-message-backdrop"></div>

    <div
      v-if="isEditing"
      class="user-message-edit-container"
      @keydown.esc="cancelEditing"
    >
      <InputSendContainer
        ref="inputSendContainerRef"
        :is-active-tab="true"
        mode="edit"
        :initial-content-parts="displayParts"
        :message-hosts="props.message.hosts || []"
        :handle-interrupt="props.handleInterrupt"
        :on-confirm-edit="handleConfirmEdit"
      />
    </div>
    <div
      v-else
      ref="contentRef"
      class="user-message-content"
      :class="{ 'user-message-content--masked': shouldShowMask }"
      @click="startEditing"
    >
      <!-- User message content -->
      <div class="user-message">
        <template
          v-for="(part, idx) in displayParts"
          :key="`${part.type}-${idx}`"
        >
          <span v-if="part.type === 'text'">{{ part.text }}</span>
          <span
            v-else-if="part.type === 'image'"
            class="user-message-image"
          >
            <img
              :src="`data:${part.mediaType};base64,${part.data}`"
              :alt="$t('ai.uploadedImage')"
              class="user-message-image-thumbnail"
            />
          </span>
          <span
            v-else
            class="mention-chip"
            :class="`mention-chip-${part.chipType}`"
          >
            <span
              v-if="part.chipType === 'doc' || part.chipType === 'chat' || part.chipType === 'skill'"
              class="mention-icon"
            >
              <ChatIcon
                v-if="part.chipType === 'skill'"
                name="skill"
                class="mention-icon-svg"
              />
              <ChatIcon
                v-else-if="part.chipType === 'doc'"
                name="file"
              />
              <ChatIcon
                v-else
                name="message"
              />
            </span>
            <span class="mention-label">{{ getChipLabel(part) }}</span>
          </span>
        </template>
      </div>
      <!-- Shown on hover: clicking the message opens it for editing -->
      <ChatIcon
        name="edit"
        class="user-message-edit-hint"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, nextTick } from 'vue'
import { isElementInAiTab } from '@/utils/domUtils'
import type { ChatMessage, Host } from '../../types'
import type { ContentPart } from '@shared/WebviewMessage'
import InputSendContainer from '../InputSendContainer.vue'
import ChatIcon from '../ChatIcon.vue'
import { getChipLabel } from '../../utils'
import { useSessionState } from '../../composables/useSessionState'

interface Props {
  message: ChatMessage
  handleInterrupt?: () => void
}

const props = withDefaults(defineProps<Props>(), {
  handleInterrupt: () => {}
})

const displayParts = computed<ContentPart[]>(() => {
  const parts = props.message.contentParts
  if (parts && parts.length > 0) return parts

  const fallbackText = typeof props.message.content === 'string' ? props.message.content : ''
  return [{ type: 'text', text: fallbackText }]
})

// Define events
const emit = defineEmits<{
  (e: 'truncate-and-send', payload: { message: ChatMessage; contentParts: ContentPart[]; hosts?: Host[] }): void
}>()

// Template refs
const contentRef = ref<HTMLElement | null>(null)
const wrapperRef = ref<HTMLElement | null>(null)

// Reactive state to control mask visibility
const shouldShowMask = ref(false)

// ResizeObserver instance
let resizeObserver: ResizeObserver | null = null

// Global state for tracking message editing
const { isMessageEditing } = useSessionState()

// Editing state
const isEditing = ref(false)
const inputSendContainerRef = ref<InstanceType<typeof InputSendContainer> | null>(null)

const startEditing = async () => {
  isEditing.value = true
  isMessageEditing.value = true
  await nextTick()
  inputSendContainerRef.value?.focus()
}

// Custom global click handler to replace onClickOutside
const handleGlobalClick = (e: MouseEvent) => {
  if (!isEditing.value) return

  const target = e.target as HTMLElement

  if (wrapperRef.value?.contains(target)) {
    return
  }

  if (!isElementInAiTab(target)) {
    return
  }

  const antPopupClasses = [
    'ant-select-dropdown',
    'ant-select-item',
    'ant-select-item-option',
    'ant-dropdown-menu',
    'ant-dropdown-menu-item',
    'ant-picker-dropdown',
    'ant-modal-wrap',
    'ant-tooltip',
    'ant-popover',
    'ant-notification',
    'ant-message'
  ]

  for (const className of antPopupClasses) {
    if (target.closest(`.${className}`)) {
      return
    }
  }

  const antPopupSelectors = [
    '.ant-select-dropdown',
    '.ant-dropdown-menu',
    '.ant-picker-dropdown',
    '.ant-modal-wrap',
    '.ant-tooltip',
    '.ant-popover',
    '.ant-notification',
    '.ant-message'
  ]

  for (const selector of antPopupSelectors) {
    const popup = document.querySelector(selector)
    if (popup?.contains(target)) {
      return
    }
  }

  cancelEditing()
}

const cancelEditing = () => {
  isEditing.value = false
  isMessageEditing.value = false
}

const handleConfirmEdit = (contentParts: ContentPart[], hosts: Host[]) => {
  emit('truncate-and-send', {
    message: props.message,
    contentParts,
    hosts
  })

  isEditing.value = false
  isMessageEditing.value = false
}

// Check if content overflows the container
const checkOverflow = () => {
  if (contentRef.value) {
    // Compare scrollHeight (actual content height) with clientHeight (visible height)
    // If scrollHeight > clientHeight, content is overflowing
    shouldShowMask.value = contentRef.value.scrollHeight > contentRef.value.clientHeight
  }
}

// Setup ResizeObserver when component is mounted
onMounted(() => {
  if (contentRef.value) {
    // Create ResizeObserver to watch for size changes
    resizeObserver = new ResizeObserver(() => {
      checkOverflow()
    })
    resizeObserver.observe(contentRef.value)
    checkOverflow()
  }

  // Add global click listener for handling clicks outside edit mode
  // Use nextTick to avoid triggering immediately on mount
  nextTick(() => {
    document.addEventListener('click', handleGlobalClick, true)
  })
})

// Cleanup ResizeObserver when component is unmounted
onUnmounted(() => {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }

  if (isEditing.value) {
    isMessageEditing.value = false
  }

  document.removeEventListener('click', handleGlobalClick, true)
})
</script>

<style scoped lang="less">
.user-message-wrapper {
  padding: 0px 4px;
  // padding: 0px 4px 8px 4px;
  margin: 0px 0px 8px 0px;

  --user-message-sticky-bg: var(--bg-color);

  width: 100%;
  position: relative;

  // Sticky positioning - apply to wrapper for correct scope
  position: sticky;
  top: 0;
  z-index: 3;

  // Add a pseudo-element to create gradient fade zone below the sticky message
  &::after {
    content: '';
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    height: 20px;
    background: linear-gradient(to bottom, var(--user-message-sticky-bg) 0%, transparent 100%);
    pointer-events: none;
    z-index: 4;
  }
}

.user-message-backdrop {
  position: absolute;
  top: -8px;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: var(--user-message-sticky-bg);
  border-radius: var(--radius-md);
  z-index: 1;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.06),
    0 2px 8px rgba(0, 0, 0, 0.08);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.user-message-content {
  // Apply max-height and overflow hidden for content truncation
  width: 100%;
  max-height: 84px;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background-color: var(--hover-bg-color);

  // Position relative to allow backdrop to be behind
  position: relative;
  z-index: 2;

  // Apply gradient mask only when content overflows
  &--masked {
    mask-image: linear-gradient(to bottom, black 65%, transparent 100%);
    -webkit-mask-image: linear-gradient(to bottom, black 65%, transparent 100%);
  }

  // Editable style
  cursor: pointer;

  &:hover .user-message-edit-hint {
    opacity: 1;
  }
}

.user-message-edit-hint {
  position: absolute;
  top: 10px;
  right: 10px;
  font-size: var(--font-size-sm);
  color: var(--text-color-tertiary);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--motion-duration-fast) var(--motion-ease);
}

.user-message {
  // Layout - full width
  width: 100%;
  box-sizing: border-box;
  // Right padding leaves room for the edit hint.
  padding: 8px 32px 8px 12px;

  color: var(--text-color);
  font-size: var(--font-size-sm);
  line-height: 1.6;

  // Text handling
  white-space: pre-wrap;
  overflow-wrap: break-word;
  word-break: break-word;
  user-select: text;
}

.mention-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 18px;
  line-height: 18px;
  padding: 0 6px;
  margin: 0 2px;
  border-radius: var(--radius-sm);
  background-color: var(--hover-bg-color);
  background-image: linear-gradient(135deg, rgba(59, 130, 246, 0.32), rgba(59, 130, 246, 0.12));
  border: 1px solid transparent;
  color: var(--text-color);
  font-size: var(--font-size-2xs);
  user-select: none;
  vertical-align: middle;
  transform: translateY(-1px);
}

.theme-light {
  // In light theme, the blue gradient can feel too "glowy" on a white background.
  // Keep the theme-friendly base color and add a subtle border for separation.
  .mention-chip {
    background-image: none;
    border-color: var(--border-color-light);
  }
}

.mention-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: var(--font-size-xs);
  line-height: 1;
  color: var(--vscode-charts-blue);

  .mention-icon-svg {
    color: var(--text-color);
  }
}

.mention-chip-doc .mention-icon {
  color: var(--success-color);
}

.mention-chip-chat .mention-icon {
  color: var(--success-color);
}

.mention-label {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-message-image {
  display: inline-block;
  margin: 4px 2px;
  vertical-align: middle;
}

.user-message-image-thumbnail {
  max-width: 200px;
  max-height: 150px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  border: 1px solid var(--border-color);
  cursor: pointer;
  transition: transform var(--motion-duration-base) var(--motion-ease);

  &:hover {
    transform: scale(1.02);
  }
}

.user-message-edit-container {
  position: relative;
  z-index: 5;
  width: 100%;
  background-color: var(--hover-bg-color);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
}
</style>
