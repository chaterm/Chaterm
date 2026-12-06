<template>
  <div
    class="input-send-container"
    :class="{ 'is-edit-mode': mode === 'edit', 'is-collapsed': !hasAvailableModels }"
  >
    <div
      class="ai-tab-test-hook"
      data-testid="ai-tab"
      style="display: none"
    ></div>
    <!-- Context Select Popup Component -->
    <ContextSelectPopup
      :mode="mode"
      :workspace="props.workspace"
    />
    <!-- Command Select Popup Component -->
    <CommandSelectPopup />
    <div
      v-if="hasAvailableModels"
      class="input-container"
    >
      <div class="context-display-container">
        <!-- Trigger button -->
        <span
          class="context-trigger-tag"
          data-onboarding-id="ai-context-trigger"
          @click.stop="(e) => handleAddContextClick(e.currentTarget as HTMLElement)"
        >
          {{ hasAnyContext ? '@' : `@ ${$t('ai.addContext')}` }}
        </span>

        <!-- Host Tags -->
        <a-tag
          v-for="item in hosts"
          :key="item.uuid"
          color="blue"
          class="context-tag"
          :data-onboarding-id="item.uuid === 'localhost' || item.host === '127.0.0.1' ? 'ai-localhost-context' : undefined"
        >
          <template #icon>
            <ChatIcon name="host" />
          </template>
          {{ item.host }}
          <ChatIcon
            v-if="chatTypeValue === 'agent'"
            name="close"
            class="tag-delete-btn"
            @click.stop="removeHost(item)"
          />
        </a-tag>

        <span
          v-if="currentTab?.session.responseLoading"
          class="processing-indicator"
        >
          <span class="processing-spinner"></span>
          <span class="processing-text">{{ $t('ai.processing') }}</span>
        </span>
      </div>
      <a-image-preview-group
        v-if="imageParts.length > 0"
        :preview="{ getContainer: getPreviewContainer, onVisibleChange: handlePreviewVisibleChange }"
      >
        <!-- Copy sits in the preview toolbar next to zoom/close -->
        <Teleport
          v-if="previewToolbarEl"
          :to="previewToolbarEl"
        >
          <li
            class="ant-image-preview-operations-operation image-preview-copy"
            role="button"
            tabindex="0"
            data-testid="ai-image-preview-copy"
            :title="$t('ai.copyImage')"
            :aria-label="$t('ai.copyImage')"
            @click="handleCopyPreviewImage"
            @keydown.enter.prevent="handleCopyPreviewImage"
          >
            <CopyOutlined class="ant-image-preview-operations-icon" />
          </li>
        </Teleport>
        <div
          class="image-attachments"
          data-testid="ai-image-attachments"
        >
          <div
            v-for="(image, index) in imageParts"
            :key="index"
            class="image-attachment"
            data-testid="ai-image-attachment"
          >
            <a-image
              :src="`data:${image.mediaType};base64,${image.data}`"
              :alt="$t('ai.uploadedImage')"
              :width="64"
              :height="64"
              class="image-attachment-thumbnail"
            />
            <div class="image-attachment-actions">
              <a-tooltip :title="$t('ai.removeImage')">
                <button
                  type="button"
                  class="image-attachment-action"
                  data-testid="ai-image-remove"
                  :aria-label="$t('ai.removeImage')"
                  @click.stop="removeImagePart(index)"
                >
                  <ChatIcon name="close" />
                </button>
              </a-tooltip>
            </div>
          </div>
        </div>
      </a-image-preview-group>
      <div
        v-if="imageParts.length > 0 && selectedModelIsTextOnly"
        class="image-model-warning"
        data-testid="ai-image-model-warning"
      >
        {{ $t('ai.modelNoImageSupport') }}
      </div>
      <div class="chat-editable-wrapper">
        <div
          ref="editableRef"
          class="chat-editable"
          :class="{ 'is-empty': isEditableEmpty }"
          :data-placeholder="inputPlaceholder"
          data-testid="ai-message-input"
          data-onboarding-id="ai-input"
          contenteditable="true"
          spellcheck="false"
          role="textbox"
          @drop="handleEditableDrop"
          @input="handleEditableInput"
          @keydown="(e: KeyboardEvent) => handleEditableKeyDown(e, mode)"
          @keyup="saveSelection"
          @mouseup="saveSelection"
          @click="handleEditableClick"
          @paste="handlePaste"
        ></div>
      </div>
      <div class="input-controls">
        <a-dropdown
          :trigger="['click']"
          placement="topLeft"
          :disabled="responseLoading"
        >
          <a-button
            :disabled="responseLoading"
            size="small"
            class="custom-round-button compact-button attach-button"
            data-testid="attach-btn"
            :title="attachButtonTitle"
            :aria-label="attachButtonTitle"
          >
            <ChatIcon name="plus" />
          </a-button>
          <template #overlay>
            <a-menu class="input-attach-menu">
              <a-menu-item
                key="image"
                data-testid="attach-image"
                @click="handleImageUpload"
              >
                <template #icon><ChatIcon name="image" /></template>
                {{ $t('ai.uploadImage') }}
              </a-menu-item>
              <a-menu-item
                key="file"
                data-testid="attach-file"
                @click="handleFileUpload"
              >
                <template #icon><ChatIcon name="paperclip" /></template>
                {{ $t('ai.uploadFile') }}
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
        <a-tooltip
          v-if="!isDatabaseWorkspace"
          :title="$t('ai.switchAiModeHint')"
          placement="top"
          :get-popup-container="(triggerNode) => triggerNode.parentElement"
          :mouse-enter-delay="0.3"
          :open="aiModeTooltipVisible && !aiModeSelectOpen"
          overlay-class-name="ai-mode-tooltip"
          @open-change="
            (open: boolean) => {
              aiModeTooltipVisible = open
            }
          "
        >
          <a-select
            v-model:value="chatTypeValue"
            v-model:open="aiModeSelectOpen"
            size="small"
            class="ai-mode-select"
            :style="{ width: `${modeSelectWidthPx}px` }"
            data-testid="ai-mode-select"
            data-onboarding-id="ai-mode-select"
            :dropdown-match-select-width="false"
            :dropdown-style="modeDropdownStyle"
            popup-class-name="input-controls-select-dropdown input-controls-mode-dropdown"
            @dropdown-visible-change="handleAiModeSelectOpenChange"
            @keydown.esc.stop
          >
            <a-select-option
              v-for="option in AiTypeOptions"
              :key="option.value"
              :value="option.value"
            >
              <span
                class="select-option-label"
                :data-onboarding-id="option.value === 'agent' ? 'ai-mode-agent-option' : undefined"
              >
                {{ option.label }}
              </span>
            </a-select-option>
          </a-select>
        </a-tooltip>
        <a-select
          ref="modelSelectRef"
          v-model:value="chatAiModelValue"
          v-model:open="modelSelectOpen"
          size="small"
          class="model-select-responsive"
          :class="{ 'show-selected-logo': showSelectedModelLogo }"
          :title="chatAiModelValue"
          :style="{ width: `${modelSelectWidthPx}px` }"
          show-search
          :dropdown-match-select-width="false"
          :dropdown-style="modelDropdownStyle"
          popup-class-name="input-controls-select-dropdown input-controls-model-dropdown"
          data-onboarding-id="ai-model-select"
          @dropdown-visible-change="modelSelectOpen = $event"
          @change="handleChatAiModelChange"
          @keydown.esc.stop
        >
          <template #dropdownRender="{ menuNode }">
            <component :is="menuNode" />
            <ModelRunOptions :supported="runOptionsSupported" />
          </template>
          <a-select-option
            v-for="(model, index) in AgentAiModelsOptions"
            :key="model.value"
            :value="model.value"
          >
            <span
              class="model-label select-option-label"
              :data-onboarding-id="index === 0 ? 'ai-model-option' : undefined"
            >
              <ModelLogo
                :model-name="model.value"
                :api-provider="model.apiProvider"
              />
              <ChatIcon
                v-if="model.label.endsWith('-Thinking')"
                name="thinking"
                class="thinking-icon"
              />
              <span class="model-name">{{ model.label.replace(/-Thinking$/, '') }}</span>
              <span
                v-if="model.value === chatAiModelValue && runOptionsSupported && (selectedEffortLabel || fastMode)"
                class="model-run-badges"
                data-testid="model-run-badges"
              >
                <span
                  v-if="selectedEffortLabel"
                  class="model-run-badge"
                  >{{ selectedEffortLabel }}</span
                >
                <ChatIcon
                  v-if="fastMode"
                  name="bolt"
                  filled
                  class="model-run-badge-icon"
                />
              </span>
            </span>
          </a-select-option>
          <a-select-option
            v-for="name in lockedModels"
            :key="'locked-' + name"
            :value="name"
            disabled
            class="locked-model-option"
          >
            <a-tooltip
              :title="showLockedModelUpgradeTag ? undefined : lockedModelTooltip"
              placement="left"
              overlay-class-name="locked-model-tooltip"
            >
              <template
                v-if="showLockedModelUpgradeTag"
                #title
              >
                <span
                  class="locked-model-upgrade-link"
                  @click.stop="openAccountCenterFromModelLimit"
                >
                  {{ lockedModelTooltip }}
                </span>
              </template>
              <span class="model-label locked-label">
                <ChatIcon
                  name="lock"
                  class="locked-model-icon"
                />
                {{ name }}
                <span
                  v-if="showLockedModelUpgradeTag"
                  class="locked-vip-tag"
                  >VIP</span
                >
              </span>
            </a-tooltip>
          </a-select-option>
        </a-select>
        <div class="action-buttons-container">
          <a-tooltip
            v-if="contextUsage.contextWindow > 0"
            :title="contextUsageTooltip"
            placement="top"
          >
            <div class="context-usage-ring">
              <svg
                width="14"
                height="14"
                viewBox="0 0 22 22"
              >
                <circle
                  cx="11"
                  cy="11"
                  r="9"
                  fill="none"
                  :stroke="contextUsageTrackColor"
                  stroke-width="2.5"
                />
                <circle
                  cx="11"
                  cy="11"
                  r="9"
                  fill="none"
                  :stroke="contextUsageColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  :stroke-dasharray="`${contextUsage.percent * 0.5655} 56.55`"
                  transform="rotate(-90 11 11)"
                />
              </svg>
            </div>
          </a-tooltip>
          <a-tooltip
            v-if="showVoiceInput"
            :title="$t('ai.startVoiceInput')"
          >
            <VoiceInput
              :disabled="responseLoading"
              :auto-send-after-voice="autoSendAfterVoice"
              @transcription-complete="handleTranscriptionComplete"
              @transcription-error="handleTranscriptionError"
            />
          </a-tooltip>

          <a-button
            size="small"
            class="custom-round-button compact-button"
            data-testid="send-message-btn"
            data-onboarding-id="ai-send-button"
            @click="handleSendClick('send')"
          >
            <img
              v-if="responseLoading && !shouldQueueOnSend()"
              :src="stopIcon"
              alt="stop"
              class="interrupt-icon"
              style="width: 18px; height: 18px"
            />
            <img
              v-else
              :src="sendIcon"
              alt="send"
              style="width: 18px; height: 18px"
            />
          </a-button>
        </div>
      </div>
    </div>
  </div>
  <input
    ref="imageInputRef"
    type="file"
    accept="image/jpeg,image/png,image/gif,image/webp"
    multiple
    style="display: none"
    @change="handleImageSelected"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch, provide, nextTick, onMounted, onBeforeUnmount } from 'vue'
import type { CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import { message, notification } from 'ant-design-vue'
import VoiceInput from '../components/voice/voiceInput.vue'
import ContextSelectPopup from '../components/ContextSelectPopup.vue'
import CommandSelectPopup from '../components/CommandSelectPopup.vue'
import { useSessionState } from '../composables/useSessionState'
import { useContext, contextInjectionKey } from '../composables/useContext'
import { useCommandSelect, commandSelectInjectionKey } from '../composables/useCommandSelect'
import { useModelConfiguration } from '../composables/useModelConfiguration'
import { EFFORT_LEVELS, supportsRunOptions, useModelRunOptions } from '../composables/useModelRunOptions'
import ModelLogo from './ModelLogo.vue'
import ModelRunOptions from './ModelRunOptions.vue'
import { useUserInteractions } from '../composables/useUserInteractions'
import { parseContextDragPayload, useEditableContent } from '../composables/useEditableContent'
import { AiTypeOptions } from '../composables/useEventBusListeners'
import { AI_TAB_DEFAULT_WORKSPACE, type AiTabWorkspace } from '../workspace'
import { copyImageToClipboard, formatTokenCount, getImageMediaType, isKnownTextOnlyModel, isSupportedImageType } from '../utils'
import eventBus from '@/utils/eventBus'
import type { ChatermApiReqInfo, ChatermMessage as StateChatermMessage } from '@shared/ExtensionMessage'
import type { ContentPart, ContextDocRef, ContextPastChatRef, ContextCommandRef, ContextSkillRef, ImageContentPart } from '@shared/WebviewMessage'
import type { HistoryItem, Host } from '../types'
import { CopyOutlined } from '@ant-design/icons-vue'
import ChatIcon from './ChatIcon.vue'
import sendIcon from '@/assets/icons/send.svg'
import stopIcon from '@/assets/icons/stop.svg'
import { getAccountCenterUrl, getDeployStatus } from '@/utils/edition'
import { captureButtonClick } from '@/utils/telemetry'

interface Props {
  isActiveTab: boolean
  sendMessage?: (sendType: string) => Promise<unknown>
  handleInterrupt?: () => void
  interruptAndSendIfBusy?: (sendType: string) => Promise<void> | void
  interactionActive?: boolean
  // New properties for edit mode
  mode?: 'create' | 'edit'
  initialContentParts?: ContentPart[]
  onConfirmEdit?: (contentParts: ContentPart[], hosts: Host[]) => void
  openHistoryTab?: (history: HistoryItem, options?: { forceNewTab?: boolean }) => Promise<boolean>
  messageHosts?: Host[]
  /**
   * AiTab workspace — when `'database'` the agent/cmd mode selector is
   * hidden because DB sessions lock chat mode to `agent`. Defaults to
   * `'terminal'` so existing two call sites stay byte-identical.
   * See docs/db-ai-aitab-mount-decision.md Q1 / Stage 2.
   */
  workspace?: AiTabWorkspace
}
const logger = createRendererLogger('ai.inputSend')

const props = withDefaults(defineProps<Props>(), {
  sendMessage: async () => {},
  handleInterrupt: () => {},
  interruptAndSendIfBusy: undefined,
  interactionActive: false,
  mode: 'create',
  initialContentParts: () => [],
  onConfirmEdit: () => {},
  openHistoryTab: undefined,
  messageHosts: () => [],
  workspace: AI_TAB_DEFAULT_WORKSPACE
})

const isDatabaseWorkspace = computed(() => props.workspace === 'database')

const { t } = useI18n()

const deployStatus = getDeployStatus()
const showVoiceInput = deployStatus === 0

const {
  chatTextareaRef,
  currentTab,
  currentChatId,
  chatTypeValue,
  chatAiModelValue,
  chatContainerScrollSignal,
  hosts: sessionHosts,
  chatInputParts,
  responseLoading
} = useSessionState()

const parseApiReqInfo = (value: unknown): ChatermApiReqInfo | null => {
  if (!value) return null
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as ChatermApiReqInfo
    } catch {
      return null
    }
  }
  if (typeof value === 'object') {
    return value as ChatermApiReqInfo
  }
  return null
}

const resolveContextUsageFromMessages = (messages: Array<{ say?: string; text?: unknown; content?: unknown }>) => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]

    // if (msg.say === 'context_truncated') {
    //   return null
    // }

    if (msg.say !== 'api_req_started') continue
    const info = parseApiReqInfo(msg.text ?? msg.content)
    if (!info || !info.contextWindow) continue
    const hasUsageData =
      info.tokensIn !== undefined || info.tokensOut !== undefined || info.cacheWrites !== undefined || info.cacheReads !== undefined
    if (!hasUsageData) continue
    const used = (info.tokensIn || 0) + (info.tokensOut || 0) + (info.cacheWrites || 0) + (info.cacheReads || 0)
    return {
      used,
      contextWindow: info.contextWindow,
      percent: Math.min(100, Math.round((used / info.contextWindow) * 100))
    }
  }
  return null
}

// Accumulated API cost of the conversation, summed over every request record.
const sumApiCost = (messages: Array<{ say?: string; text?: unknown; content?: unknown }>): number => {
  return messages.reduce((total, msg) => {
    if (msg.say !== 'api_req_started' && msg.say !== 'deleted_api_reqs') return total
    const cost = parseApiReqInfo(msg.text ?? msg.content)?.cost
    return typeof cost === 'number' ? total + cost : total
  }, 0)
}

// Context usage computed from latest api_req_started message.
// Use the cached lastStateChatermMessages which persists across partialMessage updates,
// then try current state, and finally fallback to chatHistory.
const contextUsage = computed(() => {
  const sources = [
    // Prefer cached state chatermMessages (stable across partialMessage overwrites)
    (currentTab.value?.session.lastStateChatermMessages ?? []) as StateChatermMessage[],
    // Try current lastStreamMessage state (for initial load before any state is cached)
    (currentTab.value?.session.lastStreamMessage?.state?.chatermMessages ?? []) as StateChatermMessage[],
    // Fallback to local chat history (restored tabs)
    currentTab.value?.session.chatHistory ?? []
  ]
  for (const messages of sources) {
    const usage = resolveContextUsageFromMessages(messages)
    if (usage) return { ...usage, cost: sumApiCost(messages) }
  }

  return { used: 0, contextWindow: 0, percent: 0, cost: 0 }
})

const contextUsageColor = computed(() => {
  const p = contextUsage.value.percent
  if (p >= 90) return '#ef4444'
  if (p >= 70) return '#f59e0b'
  return '#3b82f6'
})

const contextUsageTrackColor = computed(() => {
  return 'rgba(128, 128, 128, 0.2)'
})

const contextUsageTooltip = computed(() => {
  const { used, contextWindow, percent, cost } = contextUsage.value
  const usage = `${percent}% - ${formatTokenCount(used)} / ${formatTokenCount(contextWindow)} context used`
  // Sub-dollar totals keep four decimals so a few cents of usage do not round to zero
  return cost > 0 ? `${usage} · ${t('ai.sessionCost', { cost: `$${cost.toFixed(cost < 1 ? 4 : 2)}` })}` : usage
})

// Local hosts state for edit mode
const localEditHosts = ref<Host[]>([])

// Initialize localEditHosts when entering edit mode
watch(
  () => [props.mode, props.messageHosts],
  () => {
    if (props.mode === 'edit') {
      localEditHosts.value = props.messageHosts || []
    }
  },
  { immediate: true }
)

// Compute the hosts to display based on mode
// - In edit mode: display the local editable hosts (localEditHosts)
// - In create mode: display the current session hosts (sessionHosts from useSessionState)
// This computed is both readable and writable (like inputParts)
const hosts = computed<Host[]>({
  get: () => (props.mode === 'edit' ? localEditHosts.value : sessionHosts.value),
  set: (newHosts) => {
    if (props.mode === 'edit') {
      localEditHosts.value = newHosts
      return
    }
    sessionHosts.value = newHosts
  }
})

const editableRef = ref<HTMLDivElement | null>(null)

// Local draft parts for edit mode to avoid polluting the global draft (chatInputParts).
const localDraftParts = ref<ContentPart[]>([])

// A unified input parts ref for both modes:
// - create mode: uses global chatInputParts (normal behavior)
// - edit mode: uses localDraftParts (isolated to the editing message)
const inputParts = computed<ContentPart[]>({
  get: () => (props.mode === 'edit' ? localDraftParts.value : chatInputParts.value),
  set: (parts) => {
    if (props.mode === 'edit') {
      localDraftParts.value = parts
      return
    }
    chatInputParts.value = parts
  }
})

// Create context instance and provide to child components.
// We pass inputParts so chip insertion works in edit mode without touching the global draft.
// Pass mode to avoid duplicate event listeners in edit mode.
// Pass hosts (writable computed) so host operations work correctly in both modes.
const context = useContext({
  chatInputParts: inputParts,
  focusInput: () => {
    editableRef.value?.focus()
    restoreSelection()
  },
  mode: props.mode,
  hosts: hosts,
  workspace: props.workspace
})
provide(contextInjectionKey, context)

const {
  showContextPopup,
  currentMenuLevel,
  removeHost,
  handleAddContextClick,
  onHostClick,
  goToLevel2,
  closeContextPopup,
  setChipInsertHandler,
  setImageInsertHandler
} = context

// Create command select instance and provide to child components.
const commandSelectContext = useCommandSelect({
  focusInput: () => {
    editableRef.value?.focus()
    restoreSelection()
  }
})
provide(commandSelectInjectionKey, commandSelectContext)

const { showCommandPopup, handleShowCommandPopup, setCommandChipInsertHandler, removeTrailingSlashFromInputParts } = commandSelectContext
const hasSendableContent = () => {
  return (
    inputParts.value.length > 0 &&
    inputParts.value.some((part) => part.type === 'chip' || part.type === 'image' || (part.type === 'text' && part.text.trim().length > 0))
  )
}

// While the agent runs, typed content is queued instead of interrupting it
const shouldQueueOnSend = () => props.mode !== 'edit' && hasSendableContent()

// Send click handler supporting both modes (defined before useEditableContent for dependency)
const handleSendClick = async (type: string) => {
  if (responseLoading.value) {
    if (shouldQueueOnSend()) {
      props.sendMessage(type)
    } else {
      props.handleInterrupt()
    }
    return
  }

  const isBusy = props.interactionActive
  if (props.mode !== 'edit' && isBusy && props.interruptAndSendIfBusy) {
    const content = extractPlainTextFromParts(inputParts.value).trim()
    if (!content && !hasSendableContent()) {
      message.warning(t('ai.sendContentEmpty'), 2)
      return
    }
    await props.interruptAndSendIfBusy(type)
    return
  }

  if (props.mode === 'edit') {
    const hasParts = hasSendableContent()
    const content = extractPlainTextFromParts(inputParts.value).trim()
    if (!content && !hasParts) {
      message.warning(t('ai.sendContentEmpty'), 2)
      return
    }
    // Pass the complete Host objects (not just host strings) along with contentParts
    props.onConfirmEdit?.(inputParts.value, hosts.value)
  } else {
    // Create mode: original logic
    props.sendMessage(type)
  }
}

const handleChipClick = async (
  chipType: 'doc' | 'chat' | 'command' | 'skill',
  ref: ContextDocRef | ContextPastChatRef | ContextCommandRef | ContextSkillRef
) => {
  if (chipType === 'doc') {
    const docRef = ref as ContextDocRef
    if (docRef.type !== 'dir') {
      await context.openKbFile(docRef.absPath, docRef.name)
    }
    return
  }
  if (chipType === 'command') {
    const cmdRef = ref as ContextCommandRef
    await context.openKbFile(cmdRef.path, cmdRef.label)
    return
  }
  if (chipType === 'skill') {
    // No special action for skill chip click
    return
  }
  const chatRef = ref as ContextPastChatRef
  if (!props.openHistoryTab) return
  await props.openHistoryTab(
    {
      id: chatRef.taskId,
      chatTitle: chatRef.title || 'New Chat',
      chatContent: []
    },
    { forceNewTab: true }
  )
}

// Initialize editable content composable
const {
  isEditableEmpty,
  isSyncingFromEditable,
  saveSelection,
  restoreSelection,
  moveCaretToEnd,
  extractPlainTextFromParts,
  renderFromParts,
  insertChipAtCursor,
  appendImagePart,
  removeImagePart,
  insertCommandChipWithPath,
  insertSkillChip,
  handleEditableKeyDown,
  handleEditableInput,
  handleEditableClick
} = useEditableContent({
  editableRef,
  chatInputParts: inputParts,
  handleSendClick,
  handleAddContextClick,
  handleShowCommandPopup,
  handleChipClick,
  shouldBlockEnterSend: () => props.interactionActive
})

const imageParts = computed(() => inputParts.value.filter((part): part is ImageContentPart => part.type === 'image'))
const selectedModelIsTextOnly = computed(() => isKnownTextOnlyModel(String(chatAiModelValue.value ?? '')))

// The preview mounts into a dedicated host so its toolbar can be styled and
// extended without touching image previews elsewhere in the app.
let previewHost: HTMLDivElement | null = null
const getPreviewContainer = () => {
  if (!previewHost) {
    previewHost = document.createElement('div')
    previewHost.className = 'ai-image-preview-host'
    document.body.appendChild(previewHost)
  }
  return previewHost
}
const previewToolbarEl = ref<HTMLElement | null>(null)

const handlePreviewVisibleChange = async (visible: boolean) => {
  if (!visible) return
  await nextTick()
  previewToolbarEl.value = previewHost?.querySelector<HTMLElement>('.ant-image-preview-operations') ?? null
}

const handleCopyPreviewImage = async () => {
  const src = previewHost?.querySelector<HTMLImageElement>('.ant-image-preview-img')?.getAttribute('src') ?? ''
  const match = /^data:([^;]+);base64,(.+)$/.exec(src)
  try {
    if (!match) throw new Error('Preview image is not a base64 data URL')
    await copyImageToClipboard(match[1], match[2])
    message.success(t('ai.imageCopied'))
  } catch (error) {
    logger.error('Failed to copy image', { error: error instanceof Error ? error.message : String(error) })
    message.error(t('ai.imageCopyFailed'))
  }
}

const resolveKbAbsPath = async (relPath: string): Promise<string> => {
  // Normalize to POSIX-style paths to match KB root format.
  const normalizedRel = relPath.replace(/\\/g, '/')
  const { root } = await window.api.kbGetRoot()
  if (!root) return ''
  const normalizedRoot = root.replace(/\\/g, '/')
  const separator = normalizedRoot.endsWith('/') ? '' : '/'
  return `${normalizedRoot}${separator}${normalizedRel}`
}

const handleEditableDrop = async (e: DragEvent) => {
  const dragPayload = parseContextDragPayload(e.dataTransfer)
  if (!dragPayload) {
    // Files dragged in from the operating system
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (files.length === 0) return
    e.preventDefault()
    editableRef.value?.focus()
    saveSelection()
    await handleDroppedFiles(files)
    return
  }

  e.preventDefault()
  editableRef.value?.focus()
  saveSelection()

  if (dragPayload.contextType === 'doc') {
    const absPath = await resolveKbAbsPath(dragPayload.relPath)
    if (!absPath) return
    insertChipAtCursor('doc', { absPath, name: dragPayload.name, type: 'file' }, dragPayload.name)
    return
  }

  if (dragPayload.contextType === 'image') {
    try {
      const mediaType = getImageMediaType(dragPayload.relPath)
      if (!isSupportedImageType(mediaType)) {
        notification.warning({ message: t('ai.imageUploadFailed'), description: t('ai.unsupportedImageType'), duration: 3 })
        return
      }
      const res = await window.api.kbReadFile(dragPayload.relPath, 'base64')
      appendImagePart({
        type: 'image',
        mediaType,
        data: res.content
      })
    } catch (err) {
      logger.error('Failed to read image file:', { error: err })
    }
    return
  }

  if (dragPayload.contextType === 'chat') {
    insertChipAtCursor('chat', { id: dragPayload.id, title: dragPayload.title, ts: Date.now() }, dragPayload.title)
    return
  }

  onHostClick({
    label: dragPayload.label,
    value: dragPayload.uuid,
    key: dragPayload.uuid,
    uuid: dragPayload.uuid,
    connect: dragPayload.connect,
    title: dragPayload.label,
    isLocalHost: dragPayload.isLocalHost,
    type: 'personal',
    selectable: true,
    organizationUuid: dragPayload.organizationUuid,
    assetType: dragPayload.assetType,
    level: 1
  })
}

// Resolve the range to insert at, preferring what the user currently sees.
// savedSelection only refreshes on keyup/mouseup, so it can be stale (caret moved
// by undo, or by a drag that ended outside the editable) or detached (a parts-driven
// renderFromParts replaced the nodes it pointed at). Restoring it unconditionally
// used to move the insertion away from the visible caret.
const resolveInsertionRange = (): Range | null => {
  const el = editableRef.value
  const selection = window.getSelection()
  if (!el || !selection) return null

  const liveRange = selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  if (liveRange && el.contains(liveRange.startContainer)) return liveRange

  // Focus is elsewhere (or the selection was dropped): fall back to savedSelection.
  // addRange silently no-ops for a detached range, so re-read instead of trusting it.
  restoreSelection()
  const restored = selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  if (restored && el.contains(restored.startContainer)) return restored

  moveCaretToEnd()
  return selection.rangeCount > 0 ? selection.getRangeAt(0) : null
}

const insertPlainTextAtCursor = (text: string) => {
  const el = editableRef.value
  if (!el) return

  el.focus()
  const range = resolveInsertionRange()
  if (!range) return

  const normalizedText = text.replace(/\r\n/g, '\n')
  const lines = normalizedText.split('\n')

  // Insert through the editing pipeline so Blink records an undo step. A raw
  // Range mutation is invisible to the native undo stack, which left Cmd+Z
  // replaying stale offsets against a DOM that had already changed.
  // insertText must be called per line: passing an embedded newline makes Blink
  // emit a <div> block, and extractContentParts only treats <br> and text nodes
  // as newlines, so the line break would be silently dropped.
  const inserted = lines.every((line, index) => {
    const textOk = line.length === 0 || document.execCommand('insertText', false, line)
    if (!textOk) return false
    if (index === lines.length - 1) return true
    return document.execCommand('insertLineBreak')
  })

  if (!inserted) {
    // execCommand is deprecated; keep a direct-DOM fallback so paste still works
    // if it ever stops being supported. Undo fidelity is lost on this path.
    range.deleteContents()
    range.insertNode(document.createTextNode(normalizedText))
    range.collapse(false)
    handleEditableInput()
  }

  saveSelection()
}

// Handle paste events:
// - Keep image paste in the dedicated image pipeline.
// - Force non-image paste to plain text to strip formatting.
const handlePaste = (e: ClipboardEvent) => {
  if (hasClipboardImages(e)) {
    e.preventDefault()
    handlePasteImage(e)
    return
  }

  // Always prevent default before inserting to block browser rich-text paste.
  e.preventDefault()
  const plainText = e.clipboardData?.getData('text/plain') ?? ''
  insertPlainTextAtCursor(plainText)
}

watch(
  () => props.initialContentParts,
  (parts) => {
    if (props.mode !== 'edit') return
    const safeParts: ContentPart[] = parts && parts.length > 0 ? parts : [{ type: 'text', text: '' }]
    localDraftParts.value = safeParts
    renderFromParts(safeParts)
  },
  { immediate: true }
)

watch(
  () => inputParts.value,
  (parts) => {
    if (isSyncingFromEditable.value) return
    if (!editableRef.value) return
    if (!parts || parts.length === 0) {
      editableRef.value.innerHTML = ''
      return
    }
    renderFromParts(parts)
  },
  { deep: true }
)

// Synchronize the current tab's textarea ref to the global state when active
watch(
  [() => props.isActiveTab, editableRef],
  ([isActive, el], [, prevEl]) => {
    // Edit mode should not override the global textarea ref used by the bottom input.
    if (props.mode === 'edit') return
    if (isActive && el) {
      chatTextareaRef.value = el as unknown as HTMLTextAreaElement
      // Auto-focus when textarea first becomes available on active tab.
      // This handles the case where textarea is conditionally rendered via v-if="hasAvailableModels".
      // When models finish loading, hasAvailableModels becomes true and textarea renders,
      // but onMounted has already executed. This watch detects when textareaRef transitions
      // from null to a valid element and triggers focus automatically.
      if (!prevEl) {
        nextTick(() => {
          el?.focus?.()
        })
      }
    }
  },
  { immediate: true }
)

// Check if any context is selected
const hasAnyContext = computed(() => {
  return hosts.value.length > 0 || inputParts.value.some((part) => part.type === 'chip')
})

const { AgentAiModelsOptions, lockedModels, budgetResetAt, showLockedModelUpgradeTag, hasAvailableModels, handleChatAiModelChange } =
  useModelConfiguration()

/** Horizontal padding and arrow of the selects in the input controls (see the .input-controls select styles). */
const SELECT_CHROME_PX = 32
/** Extra width when the Thinking icon is shown in the selector (icon + margin). */
const THINKING_ICON_SELECT_EXTRA_PX = 22
/** Padding, scrollbars, and option chrome for dropdown list rows (beyond label text). */
const DROPDOWN_ROW_CHROME_PX = 52
/** Lock icon + margin in locked-model dropdown rows. */
const LOCK_ROW_ICON_EXTRA_PX = 22
/** VIP tag width when shown in locked rows. */
const VIP_TAG_ROW_EXTRA_PX = 36
/** Narrowest model dropdown that fits the reasoning effort row in its footer. */
const MODEL_DROPDOWN_MIN_WIDTH_PX = 300
/** Vendor logo + margin in front of a model name. */
const MODEL_LOGO_EXTRA_PX = 20
/** Gap, horizontal padding and the 10px font scale of the effort badge in the selector. */
const EFFORT_BADGE_CHROME_PX = 10
const EFFORT_BADGE_FONT_SCALE = 10 / 12
/** Fast mode icon + gap in the selector. */
const FAST_BADGE_EXTRA_PX = 14

const { effort, fastMode } = useModelRunOptions()
const attachButtonTitle = computed(() => `${t('ai.uploadImage')} / ${t('ai.uploadFile')}`)
const selectedModelOption = computed(() => AgentAiModelsOptions.value.find((m) => m.value === chatAiModelValue.value))
const runOptionsSupported = computed(() => supportsRunOptions(selectedModelOption.value?.apiProvider))
const selectedEffortLabel = computed(() => EFFORT_LEVELS.find((level) => level.value === effort.value)?.label)

function measureUiTextWidthPx(text: string): number {
  if (!text) return 0
  if (typeof document === 'undefined') return text.length * 7
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text.length * 7
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif'
  return ctx.measureText(text).width
}

const modeSelectWidthPx = computed(() => {
  const opt = AiTypeOptions.find((o) => o.value === chatTypeValue.value)
  const label = opt?.label ?? ''
  const w = Math.ceil(measureUiTextWidthPx(label)) + SELECT_CHROME_PX
  return Math.min(Math.max(w, 56), 160)
})

/** Width the selector needs for the full model name and badges, without the vendor logo. */
const modelSelectContentWidthPx = computed(() => {
  const raw = selectedModelOption.value?.label ?? String(chatAiModelValue.value ?? '')
  const display = raw.replace(/-Thinking$/, '')
  const thinkingExtra = raw.endsWith('-Thinking') ? THINKING_ICON_SELECT_EXTRA_PX : 0
  let badgesExtra = 0
  if (runOptionsSupported.value) {
    if (selectedEffortLabel.value) {
      badgesExtra += Math.ceil(measureUiTextWidthPx(selectedEffortLabel.value) * EFFORT_BADGE_FONT_SCALE) + EFFORT_BADGE_CHROME_PX
    }
    if (fastMode.value) badgesExtra += FAST_BADGE_EXTRA_PX
  }
  return Math.ceil(measureUiTextWidthPx(display)) + SELECT_CHROME_PX + thinkingExtra + badgesExtra
})

// The selector asks for room for the logo too, but may be shrunk by the row or capped.
const modelSelectWidthPx = computed(() => Math.min(Math.max(modelSelectContentWidthPx.value + MODEL_LOGO_EXTRA_PX, 88), 360))

// Show the logo in the selector only when the width it actually got still fits the full name next to it.
const modelSelectRef = ref()
const { width: modelSelectActualWidthPx } = useElementSize(modelSelectRef, undefined, { box: 'border-box' })
const showSelectedModelLogo = computed(() => modelSelectActualWidthPx.value >= modelSelectContentWidthPx.value + MODEL_LOGO_EXTRA_PX)

const modeDropdownListWidthPx = computed(() => {
  let max = 0
  for (const o of AiTypeOptions) {
    const w = Math.ceil(measureUiTextWidthPx(o.label ?? '')) + DROPDOWN_ROW_CHROME_PX
    max = Math.max(max, w)
  }
  return Math.min(Math.max(max, 96), 400)
})

const modelDropdownListWidthPx = computed(() => {
  let max = 0
  for (const model of AgentAiModelsOptions.value) {
    const raw = model.label
    const display = raw.replace(/-Thinking$/, '')
    const thinkingExtra = raw.endsWith('-Thinking') ? THINKING_ICON_SELECT_EXTRA_PX : 0
    const w = Math.ceil(measureUiTextWidthPx(display)) + DROPDOWN_ROW_CHROME_PX + MODEL_LOGO_EXTRA_PX + thinkingExtra
    max = Math.max(max, w)
  }
  const vipExtra = showLockedModelUpgradeTag.value ? VIP_TAG_ROW_EXTRA_PX : 0
  for (const name of lockedModels.value) {
    const w = Math.ceil(measureUiTextWidthPx(name)) + DROPDOWN_ROW_CHROME_PX + LOCK_ROW_ICON_EXTRA_PX + vipExtra
    max = Math.max(max, w)
  }
  return Math.min(Math.max(max, MODEL_DROPDOWN_MIN_WIDTH_PX), 720)
})

const modeDropdownStyle = computed((): CSSProperties => {
  const w = modeDropdownListWidthPx.value
  return {
    minWidth: `${w}px`,
    width: `${w}px`,
    maxWidth: 'min(92vw, 400px)'
  }
})

const modelDropdownStyle = computed((): CSSProperties => {
  const w = modelDropdownListWidthPx.value
  return {
    minWidth: `${w}px`,
    width: `${w}px`,
    maxWidth: 'min(92vw, 720px)'
  }
})

const lockedModelTooltip = computed(() => {
  if (showLockedModelUpgradeTag.value) {
    return t('user.modelLocked', { tier: 'VIP' })
  }
  const date = budgetResetAt.value
  if (date && date.length >= 10) {
    return t('user.modelLockedQuotaResetsAt', { date: date.slice(0, 10) })
  }
  return t('user.modelLockedQuotaExhausted')
})

const openAccountCenterFromModelLimit = async () => {
  const token = localStorage.getItem('ctm-token') || ''
  await captureButtonClick('model_limit_account_center_clicked', {
    source: 'model_limit',
    entryType: 'upgrade_tag'
  })
  await window.api.openExternalUrl(getAccountCenterUrl(token))
}

// Use user interactions composable
const {
  imageInputRef,
  autoSendAfterVoice,
  handleTranscriptionComplete,
  handleTranscriptionError,
  handleFileUpload,
  handleDroppedFiles,
  handleImageUpload,
  handleImageSelected,
  hasClipboardImages,
  handlePasteImage
} = useUserInteractions({
  sendMessage: props.sendMessage,
  insertChipAtCursor,
  insertImagePart: appendImagePart,
  getTaskId: () => currentChatId.value
})
void imageInputRef

const focus = () => {
  if (props.mode === 'edit') {
    moveCaretToEnd()
    return
  }
  editableRef.value?.focus()
}

defineExpose({
  focus
})

const aiModeTooltipVisible = ref(false)
const aiModeSelectOpen = ref(false)
const handleAiModeSelectOpenChange = (open: boolean) => {
  aiModeSelectOpen.value = open
  aiModeTooltipVisible.value = false
}

const modelSelectOpen = ref(false)

const closeAiContextPopupForOnboarding = () => {
  aiModeSelectOpen.value = false
  modelSelectOpen.value = false
  if (showContextPopup.value) {
    closeContextPopup()
  }
}

const openAiModeSelectForOnboarding = () => {
  closeAiContextPopupForOnboarding()
  modelSelectOpen.value = false
  aiModeSelectOpen.value = true
}

const openAiModelSelectForOnboarding = () => {
  closeAiContextPopupForOnboarding()
  aiModeSelectOpen.value = false
  modelSelectOpen.value = true
}

const getContextTriggerElement = () => document.querySelector('[data-onboarding-id="ai-context-trigger"]') as HTMLElement | null

const openAiContextPopupForOnboarding = async () => {
  aiModeSelectOpen.value = false
  modelSelectOpen.value = false
  if (!showContextPopup.value) {
    await handleAddContextClick(getContextTriggerElement())
  }
}

const openAiContextHostsForOnboarding = async () => {
  await openAiContextPopupForOnboarding()
  if (currentMenuLevel.value !== 'hosts') {
    await goToLevel2('hosts')
  }
}

watch(
  () => chatContainerScrollSignal.value,
  () => {
    aiModeSelectOpen.value = false
    modelSelectOpen.value = false
    showContextPopup.value = false
    showCommandPopup.value = false
    aiModeTooltipVisible.value = false
  }
)

const inputPlaceholder = computed(() => {
  // return chatTypeValue.value === 'agent' ? t('ai.agentMessage') : chatTypeValue.value === 'chat' ? t('ai.chatMessage') : t('ai.cmdMessage')
  return chatTypeValue.value === 'agent' ? t('ai.agentMessage') : t('ai.cmdMessage')
})

// ============================================================================
// Event Handlers
// ============================================================================

onMounted(() => {
  setChipInsertHandler((chipType, ref, label) => {
    if (chipType === 'skill') {
      insertSkillChip(ref as ContextSkillRef, label)
    } else {
      insertChipAtCursor(chipType, ref as any, label)
    }
  })
  setImageInsertHandler(appendImagePart)
  // Set command chip insert handler with path support
  setCommandChipInsertHandler((command: string, label: string, path: string) => {
    removeTrailingSlashFromInputParts(inputParts)
    insertCommandChipWithPath(command, label, path)
  })
  if (inputParts.value.length > 0) {
    renderFromParts(inputParts.value)
  }
  eventBus.on('onboarding:openAiModeSelect', openAiModeSelectForOnboarding)
  eventBus.on('onboarding:openAiModelSelect', openAiModelSelectForOnboarding)
  eventBus.on('onboarding:openAiContextPopup', openAiContextPopupForOnboarding)
  eventBus.on('onboarding:openAiContextHosts', openAiContextHostsForOnboarding)
  eventBus.on('onboarding:closeAiContextPopup', closeAiContextPopupForOnboarding)
})

onBeforeUnmount(() => {
  previewToolbarEl.value = null
  previewHost?.remove()
  previewHost = null
  setChipInsertHandler(() => {})
  setImageInsertHandler(() => {})
  setCommandChipInsertHandler(() => {})
  eventBus.off('onboarding:openAiModeSelect', openAiModeSelectForOnboarding)
  eventBus.off('onboarding:openAiModelSelect', openAiModelSelectForOnboarding)
  eventBus.off('onboarding:openAiContextPopup', openAiContextPopupForOnboarding)
  eventBus.off('onboarding:openAiContextHosts', openAiContextHostsForOnboarding)
  eventBus.off('onboarding:closeAiContextPopup', closeAiContextPopupForOnboarding)
})
</script>

<style lang="less" scoped>
.context-display-container {
  position: relative;
  background-color: transparent;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  justify-content: flex-start;
  user-select: text;
  padding: 4px 8px;
  border-radius: 8px 8px 0 0;
  max-height: 100px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--border-color) var(--bg-color-secondary);

  &::-webkit-scrollbar {
    width: var(--scrollbar-size);
  }

  &::-webkit-scrollbar-track {
    background: var(--bg-color-secondary);
    border-radius: var(--radius-sm);
  }

  &::-webkit-scrollbar-thumb {
    background-color: var(--border-color);
    border-radius: var(--radius-sm);

    &:hover {
      background-color: var(--border-color-light);
    }
  }

  :deep(.ant-tag) {
    font-size: var(--font-size-2xs);
    padding: 0 8px;
    height: 16px;
    line-height: 16px;
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    vertical-align: middle;
    // A filled pill, so a tag reads as a chip against the input surface.
    background-color: var(--hover-bg-color) !important;
    border: none !important;
    border-radius: var(--radius-full);
    color: var(--text-color) !important;

    .chat-icon[data-icon='host'] {
      color: var(--primary-color) !important;
    }

    .chat-icon[data-icon='file'] {
      color: var(--success-color) !important;
    }

    .chat-icon[data-icon='message'] {
      color: #722ed1 !important;
    }
  }

  .context-tag {
    position: relative;
    height: 20px !important;
    line-height: 20px !important;
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    // The remove button takes the place of the host icon while the tag is
    // hovered, so no room is reserved for it and tags keep an even padding.
    .tag-delete-btn {
      position: absolute;
      left: 7px;
      top: 50%;
      transform: translateY(-50%);
      font-size: var(--font-size-xs);
      color: var(--text-color-secondary);
      cursor: pointer;
      opacity: 0;
      transition:
        color var(--motion-duration-fast) var(--motion-ease),
        opacity var(--motion-duration-fast) var(--motion-ease);

      &:hover {
        color: var(--error-color, #ff4d4f);
      }
    }

    &:has(.tag-delete-btn):hover {
      .chat-icon[data-icon='host'] {
        visibility: hidden;
      }

      .tag-delete-btn {
        opacity: 1;
      }
    }
  }
}

.select-option-label {
  display: block;
  width: 100%;
}

.context-trigger-tag {
  background-color: var(--bg-color-secondary) !important;
  border: 1px solid var(--border-color) !important;
  color: var(--text-color) !important;
  cursor: pointer;
  font-size: var(--font-size-xs);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  transition:
    background-color var(--motion-duration-base) var(--motion-ease),
    border-color var(--motion-duration-base) var(--motion-ease);
  height: 20px;
  line-height: 20px;
  display: inline-flex;
  align-items: center;
  border: 1px solid #3a3a3a;
  user-select: none;

  &:hover {
    background-color: var(--hover-bg-color) !important;
    border-color: var(--border-color-light) !important;
  }
}

.input-send-container {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  // Make the input area stand out from the message list while staying theme-friendly.
  background-color: var(--bg-color-secondary);
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-color-light);
  transition:
    border-color var(--motion-duration-base) var(--motion-ease),
    box-shadow var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease);
  width: calc(100% - 16px);
  margin: 4px 8px 8px 8px;

  &.is-edit-mode {
    margin: 0;
    width: 100%;
    box-shadow: none;
    background-color: transparent;
  }

  // Without a model there is no input to show; hide the empty box so its border
  // does not remain as a stray line under the "no model" notice.
  &.is-collapsed {
    display: none;
  }

  // A faint top highlight lifts the surface on dark themes, where a drop
  // shadow is barely visible.
  .theme-dark & {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.04),
      var(--shadow-sm);
  }

  .theme-light & {
    box-shadow: var(--shadow-sm);

    :deep(.mention-chip) {
      background-image: none;
      border-color: var(--border-color-light);
    }
  }

  &:focus-within {
    border-color: var(--primary-color);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 10%, transparent);
  }

  .chat-editable-wrapper {
    position: relative;
    padding: 8px 12px;
  }

  .chat-editable {
    position: relative;
    min-height: 36px;
    max-height: 240px;
    overflow-y: auto;
    white-space: pre-wrap;
    word-break: break-word;
    outline: none;
    background-color: transparent;
    color: var(--text-color);
    font-size: var(--font-size-sm);
    line-height: 1.6;
  }

  .chat-editable.is-empty::before {
    content: attr(data-placeholder);
    color: var(--text-color-tertiary);
    pointer-events: none;
    position: absolute;
    top: 0;
    left: 0;
  }

  :deep(.mention-chip) {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    margin: 0;
    height: 18px;
    line-height: 18px;
    border-radius: var(--radius-sm);
    background-color: var(--hover-bg-color);
    background-image: linear-gradient(135deg, rgba(59, 130, 246, 0.32), rgba(59, 130, 246, 0.12));
    border: 1px solid transparent;
    color: var(--text-color);
    font-size: var(--font-size-2xs);
    user-select: none;
    vertical-align: middle;
    transform: translateY(-1px);
    cursor: pointer;
  }

  :deep(.mention-icon) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: var(--vscode-charts-blue);
  }

  :deep(.mention-chip-doc) .mention-icon {
    color: var(--success-color);
  }

  :deep(.mention-chip-chat) .mention-icon {
    color: var(--success-color);
  }

  :deep(.mention-icon-svg) {
    color: var(--text-color);
  }

  :deep(.mention-label) {
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :deep(.mention-remove) {
    cursor: pointer;
    font-size: var(--font-size-3xs);
    color: var(--text-color-tertiary);
    padding: 0 2px;
  }

  :deep(.mention-remove:hover) {
    color: var(--error-color);
  }

  // Attached images sit in a strip above the text, like Codex desktop.
  .image-attachments {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 12px 0;
  }

  .image-model-warning {
    padding: 4px 12px 0;
    font-size: var(--font-size-2xs);
    color: var(--warning-color);
  }

  .image-attachment {
    position: relative;
    width: 64px;
    height: 64px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-color);
    overflow: hidden;
    background-color: var(--hover-bg-color);

    :deep(.ant-image) {
      display: block;
      cursor: zoom-in;
    }

    :deep(.ant-image-img) {
      width: 64px;
      height: 64px;
      object-fit: cover;
    }

    // Hide antd's "Preview" overlay; the thumbnail itself is the click target.
    :deep(.ant-image-mask) {
      display: none;
    }

    &:hover .image-attachment-actions,
    &:focus-within .image-attachment-actions {
      opacity: 1;
    }
  }

  .image-attachment-actions {
    position: absolute;
    top: 4px;
    right: 4px;
    display: flex;
    gap: 4px;
    opacity: 0;
    transition: opacity var(--motion-duration-fast) var(--motion-ease);
  }

  .image-attachment-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background-color: rgba(0, 0, 0, 0.65);
    color: #fff;
    font-size: var(--font-size-3xs);
    cursor: pointer;

    &:hover {
      background-color: rgba(0, 0, 0, 0.85);
    }
  }
}

.input-controls {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  padding: 8px 8px;
  flex-wrap: nowrap;
  min-height: 32px;
  container-type: inline-size;
  container-name: input-controls;

  .action-buttons-container {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .attach-button {
    flex-shrink: 0;
    font-size: var(--font-size-sm);
  }

  .ai-mode-select {
    flex-shrink: 0;
  }

  .model-select-responsive {
    flex-shrink: 1;
    min-width: 40px;
    max-width: 360px;

    :deep(.ant-select-selector) {
      min-width: 0;
    }

    :deep(.ant-select-selection-item) {
      text-overflow: ellipsis;
      white-space: nowrap;
      overflow: hidden;
    }

    // In the selector the vendor logo gives way to the model name when the row is too narrow for both.
    &:not(.show-selected-logo) :deep(.ant-select-selection-item .model-logo) {
      display: none;
    }
  }

  .ant-select {
    :deep(.ant-select-selector) {
      background-color: transparent !important;
      border: none !important;
      border-radius: var(--radius-sm) !important;
      height: 24px !important;
      line-height: 24px !important;
      // Tighter than the Ant Design default so the model name keeps more of the row.
      padding: 0 6px !important;
    }

    :deep(.ant-select-selection-item) {
      pointer-events: none;
      font-size: var(--font-size-xs) !important;
      padding-inline-end: 16px !important;
    }

    :deep(.ant-select-arrow) {
      color: var(--text-color-tertiary) !important;
      inset-inline-end: 6px;
    }

    &:hover {
      :deep(.ant-select-selector) {
        background-color: var(--hover-bg-color) !important;
      }
    }
  }

  .action-buttons-container {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-left: auto;

    @media (max-width: 480px) {
      gap: 6px;
    }
  }

  .context-usage-ring {
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: default;
    opacity: 0.7;
    transition: opacity var(--motion-duration-base) var(--motion-ease);

    &:hover {
      opacity: 1;
    }
  }

  .custom-round-button {
    height: 18px;
    width: 18px;
    padding: 0;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-3xs);
    background-color: transparent;
    border: none;
    color: var(--text-color);
    transition:
      background-color var(--motion-duration-base) var(--motion-ease),
      box-shadow var(--motion-duration-base) var(--motion-ease),
      opacity var(--motion-duration-base) var(--motion-ease),
      transform var(--motion-duration-base) var(--motion-ease);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;

    &:hover {
      transform: scale(1.15);
      background-color: var(--hover-bg-color);
    }

    &:active {
      transform: scale(0.95);
      box-shadow: none;
    }

    &[disabled] {
      cursor: not-allowed;
      opacity: 0.2;
      pointer-events: none;

      &:hover {
        transform: none;
      }
    }

    .interrupt-icon {
      .theme-dark & {
        filter: invert(1) brightness(1.5);
      }
      .theme-light & {
        filter: none;
      }
    }
  }
}

.model-label {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  vertical-align: top;
}

.model-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.model-run-badges {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 4px;
}

.model-run-badge {
  padding: 0 3px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-3xs);
  line-height: 14px;
  color: var(--primary-color);
  background-color: color-mix(in srgb, var(--primary-color) 15%, transparent);
}

.model-run-badge-icon {
  font-size: var(--font-size-3xs);
  color: var(--primary-color);
}

.locked-label {
  opacity: 0.7;
}

.locked-model-icon {
  margin-right: 6px;
  font-size: var(--font-size-3xs);
  color: var(--text-color-tertiary, #8c8c8c);
}

.locked-vip-tag {
  margin-left: 6px;
  font-size: var(--font-size-3xs);
  padding: 0 4px;
  border-radius: var(--radius-sm);
  background-color: rgba(42, 130, 228, 0.15);
  color: var(--primary-color);
  font-weight: 600;
  line-height: 16px;
}

.locked-model-upgrade-link {
  cursor: pointer;
  color: var(--text-color);
}

.locked-model-upgrade-link:hover {
  color: var(--primary-color);
}

.thinking-icon {
  margin-right: 6px;
  font-size: var(--font-size-md);
}

.processing-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.processing-spinner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid transparent;
  border-top-color: var(--primary-color);
  border-right-color: var(--primary-color-hover);
  border-bottom-color: #69c0ff;
  animation: processing-spin 0.8s linear infinite;
}

@keyframes processing-spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

.processing-text {
  font-size: var(--font-size-2xs);
  background: linear-gradient(90deg, var(--primary-color), var(--primary-color-hover), #69c0ff, var(--primary-color));
  background-size: 300% auto;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: processing-text-gradient 2s linear infinite;
}

@keyframes processing-text-gradient {
  0% {
    background-position: 0% center;
  }
  100% {
    background-position: 300% center;
  }
}
</style>

<style lang="less">
// Global styles for select dropdown menu
// Use specific class name to target only these dropdowns
.input-controls-select-dropdown {
  .ant-select-item,
  .ant-select-item-option {
    font-size: var(--font-size-xs) !important;
    white-space: nowrap !important;
  }

  .ant-select-item-option-content {
    overflow: visible !important;
    text-overflow: clip !important;
    white-space: nowrap !important;
  }
}

// The effort and fast mode badges belong to the selector only; the dropdown has its own footer for them.
.input-controls-model-dropdown .model-run-badges {
  display: none;
}

// Locked model tooltip: surface, text color and border come from the shared tooltip style
.locked-model-tooltip {
  .ant-tooltip-inner {
    border-radius: var(--radius-sm);
    box-shadow: var(--box-shadow);
    white-space: pre-line;
  }
}

// Attached-image preview: antd renders close, zoomIn, zoomOut, rotateRight,
// rotateLeft, flipX, flipY in that order and offers no prop to drop tools in v4.
// Hide the rotate/flip ones; the teleported copy button is appended after them.
.ai-image-preview-host .ant-image-preview-operations > .ant-image-preview-operations-operation:not(.image-preview-copy):nth-child(n + 4) {
  display: none;
}

// The toolbar overlaps the header's -webkit-app-region: drag strip, where the OS
// swallows clicks as window drags. Opt it out so the icons receive clicks.
.ai-image-preview-host .ant-image-preview-operations {
  -webkit-app-region: no-drag;
}
</style>
