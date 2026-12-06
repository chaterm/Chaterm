<template>
  <div class="agents-workspace">
    <div class="agents-workspace-header">
      <a-input
        v-model:value="searchValue"
        :placeholder="t('common.search')"
        class="search-input"
        allow-clear
        @input="handleSearch"
      >
        <template #prefix>
          <SearchOutlined />
        </template>
      </a-input>
      <a-button
        class="new-chat-btn"
        :title="t('ai.newChat')"
        :aria-label="t('ai.newChat')"
        @click="handleNewChat"
      >
        <template #icon>
          <PlusOutlined />
        </template>
      </a-button>
    </div>
    <div class="agents-workspace-content">
      <SkeletonRows
        v-if="!hasLoaded"
        :label="t('ai.loading')"
        :rows="6"
      />
      <EmptyState
        v-else-if="paginatedConversations.length === 0 && !isLoadingMore"
        compact
        :title="t('common.noData')"
      />
      <div
        v-else
        class="conversation-list"
      >
        <TransitionGroup name="motion-list">
          <template
            v-for="row in conversationRows"
            :key="row.key"
          >
            <div
              v-if="!row.conversation"
              class="conversation-group-header"
            >
              {{ row.label }}
            </div>
            <div
              v-else
              class="conversation-item"
              :class="{ active: row.conversation.id === activeConversationId }"
              @click="handleConversationClick(row.conversation)"
              @contextmenu.prevent="showConversationMenu($event, row.conversation)"
            >
              <div class="conversation-content">
                <a-input
                  v-if="editingId === row.conversation.id"
                  :ref="setRenameInput"
                  v-model:value="editingTitle"
                  size="small"
                  class="conversation-title-input"
                  @keydown="handleRenameKeydown"
                  @blur="cancelRename"
                  @click.stop
                />
                <div
                  v-else
                  class="conversation-title-row"
                >
                  <span
                    v-if="runningIds.has(row.conversation.id)"
                    class="conversation-running"
                    :title="t('ai.processing')"
                  />
                  <span class="conversation-title">{{ row.conversation.title }}</span>
                </div>
                <div class="conversation-meta">
                  <span
                    v-if="row.conversation.ipAddress"
                    class="conversation-ip"
                  >
                    {{ row.conversation.ipAddress }}
                  </span>
                  <span class="conversation-time">{{ formatTime(row.conversation) }}</span>
                </div>
              </div>
              <a-button
                type="text"
                size="small"
                class="delete-btn"
                @click.stop="handleDeleteConversation(row.conversation.id)"
              >
                <template #icon>
                  <DeleteOutlined />
                </template>
              </a-button>
            </div>
          </template>
        </TransitionGroup>
        <div
          v-if="hasMoreConversations"
          class="load-more-btn"
          @click="loadMoreConversations"
        >
          {{ isLoadingMore ? t('ai.loading') : t('ai.loadMore') }}
        </div>
      </div>
    </div>
    <!-- One menu shared by every row, like the tab menu in the chat tab -->
    <v-contextmenu ref="conversationMenu">
      <v-contextmenu-item @click="startRename">
        {{ t('common.rename') }}
      </v-contextmenu-item>
      <v-contextmenu-item @click="toggleFavorite">
        {{ menuConversation?.favorite ? t('personal.removeFromFavorites') : t('personal.addToFavorites') }}
      </v-contextmenu-item>
      <v-contextmenu-item @click="deleteMenuConversation">
        {{ t('common.delete') }}
      </v-contextmenu-item>
    </v-contextmenu>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import SkeletonRows from '@/components/global/skeleton/SkeletonRows.vue'
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { PlusOutlined, SearchOutlined, DeleteOutlined } from '@ant-design/icons-vue'
import type { WebviewMessage } from '@shared/WebviewMessage'
import eventBus from '@/utils/eventBus'
import { getDateLabel } from '@views/components/AiTab/utils'
import { useSessionState } from '@views/components/AiTab/composables/useSessionState'

interface Host {
  host: string
  uuid: string
  connection: string
}

interface ConversationItem {
  id: string
  title: string
  ts: number
  favorite?: boolean
  ipAddress?: string
}

const { t } = useI18n()

const logger = createRendererLogger('agents')

const searchValue = ref('')
const allConversations = ref<ConversationItem[]>([]) // Store all conversations
const activeConversationId = ref<string | null>(null)

// Pagination state for lazy loading
const PAGE_SIZE = 20
const currentPage = ref(1)
const isLoadingMore = ref(false)
// False until the first load settles, so the list shows placeholder rows instead of the empty state.
const hasLoaded = ref(false)

const emit = defineEmits(['conversation-select', 'new-chat', 'conversation-delete'])

// Sort conversations by timestamp (newest first)
const sortedConversations = computed(() => {
  return [...allConversations.value].sort((a, b) => b.ts - a.ts)
})

// Filter conversations based on search value
const filteredConversations = computed(() => {
  if (!searchValue.value) {
    return sortedConversations.value
  }
  const query = searchValue.value.toLowerCase().trim()
  return sortedConversations.value.filter((conv) => conv.title.toLowerCase().includes(query) || conv.id.toLowerCase().includes(query))
})

// Paginated conversations (only show current page)
const paginatedConversations = computed(() => {
  const totalToShow = currentPage.value * PAGE_SIZE
  return filteredConversations.value.slice(0, totalToShow)
})

// Check if there are more conversations to load
const hasMoreConversations = computed(() => {
  const displayedCount = currentPage.value * PAGE_SIZE
  return displayedCount < filteredConversations.value.length
})

// A list row is either a group header or a conversation.
interface ConversationRow {
  key: string
  label?: string
  conversation?: ConversationItem
}

// Favorites first, then one group per day, matching the history panel in the chat tab.
const conversationRows = computed<ConversationRow[]>(() => {
  const favorites = paginatedConversations.value.filter((conv) => conv.favorite)
  const others = paginatedConversations.value.filter((conv) => !conv.favorite)
  const rows: ConversationRow[] = []
  let lastLabel = ''
  for (const conversation of [...favorites, ...others]) {
    const label = conversation.favorite ? t('ai.favorite') : getDateLabel(conversation.ts, t)
    if (label !== lastLabel) {
      rows.push({ key: `group-${label}`, label })
      lastLabel = label
    }
    rows.push({ key: conversation.id, conversation })
  }
  return rows
})

// Rows under a date header only need the time of day. Favorites span many
// days, so they keep a relative date.
const formatTime = (conversation: ConversationItem) => {
  const date = new Date(conversation.ts)
  if (!conversation.favorite) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  }
  const now = new Date()
  const diff = now.getTime() - date.getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))

  if (days === 0) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  } else if (days < 7) {
    return `${days}${t('common.daysAgo')}`
  } else {
    return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
  }
}

const loadConversations = async () => {
  if (isLoading) {
    return
  }
  isLoading = true
  try {
    const result = await window.api.getTaskList()
    if (!result.success || !result.data) return

    const taskList = result.data // sorted by updatedAt DESC from DB

    // Map to conversation format, derive IP from hosts in single query result
    allConversations.value = taskList.map((item) => {
      let ipAddress: string | undefined
      const hosts = (item as any).hosts as Host[] | undefined
      if (hosts && hosts.length > 0) {
        const ipAddresses = hosts.map((h: Host) => h.host).filter(Boolean)
        if (ipAddresses.length > 0) {
          ipAddress = ipAddresses.length === 1 ? ipAddresses[0] : `${ipAddresses[0]} +${ipAddresses.length - 1}`
        }
      }
      return {
        id: item.id,
        title: item.title || t('ai.newChat'),
        favorite: item.favorite,
        ts: item.updatedAt,
        ipAddress
      }
    })
  } catch (error) {
    logger.error('Failed to load conversations', { error: error })
  } finally {
    isLoading = false
    hasLoaded.value = true
  }
}

const handleSearch = () => {
  // Reset pagination when search value changes
  currentPage.value = 1
}

const handleConversationClick = (conversation: ConversationItem) => {
  activeConversationId.value = conversation.id
  emit('conversation-select', conversation)
}

const handleNewChat = () => {
  activeConversationId.value = null
  emit('new-chat')
}

// A task only runs while its chat tab is open, so the open tabs tell which
// conversations are in progress.
const { chatTabs } = useSessionState()
const runningIds = computed(() => new Set(chatTabs.value.filter((tab) => tab.session.responseLoading).map((tab) => tab.id)))

// Row context menu. Opened imperatively, so its dismissal is registered on
// mount (same approach as the tab menu in the chat tab).
const conversationMenu = ref<{ show: (e: MouseEvent) => void; hide?: () => void } | null>(null)
const menuConversationId = ref<string | null>(null)
// Looked up by id, because a refresh replaces the list items.
const menuConversation = computed(() => allConversations.value.find((conv) => conv.id === menuConversationId.value) ?? null)

const showConversationMenu = (event: MouseEvent, conversation: ConversationItem) => {
  menuConversationId.value = conversation.id
  conversationMenu.value?.show(event)
}

const hideConversationMenu = (event: Event) => {
  // Clicks inside the menu are dismissed by the item's own hideOnClick.
  if (event.target instanceof Element && event.target.closest('.v-contextmenu')) return
  conversationMenu.value?.hide?.()
}

// Inline rename state
const editingId = ref<string | null>(null)
const editingTitle = ref('')
let renameInput: { focus: () => void } | null = null
const setRenameInput = (el: unknown) => {
  renameInput = el as { focus: () => void } | null
}

const startRename = async () => {
  const conversation = menuConversation.value
  if (!conversation) return
  editingId.value = conversation.id
  editingTitle.value = conversation.title
  await nextTick()
  renameInput?.focus()
}

const cancelRename = () => {
  editingId.value = null
  editingTitle.value = ''
}

const saveRename = async () => {
  const conversation = allConversations.value.find((conv) => conv.id === editingId.value)
  const nextTitle = editingTitle.value.trim()
  cancelRename()
  if (!conversation || !nextTitle || nextTitle === conversation.title) return

  const previousTitle = conversation.title
  conversation.title = nextTitle
  // The main process broadcasts the new title, which also updates an open chat tab.
  const result = await window.api.saveTaskTitle(conversation.id, nextTitle).catch(() => ({ success: false }))
  if (!result.success) {
    conversation.title = previousTitle
    logger.error('Failed to rename conversation', { event: 'agents.rename.failed' })
  }
}

const handleRenameKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    saveRename()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelRename()
  }
}

const toggleFavorite = async () => {
  const conversation = menuConversation.value
  if (!conversation) return
  const nextValue = !conversation.favorite
  conversation.favorite = nextValue
  const result = await window.api.saveTaskFavorite(conversation.id, nextValue).catch(() => ({ success: false }))
  if (!result.success) {
    conversation.favorite = !nextValue
    logger.error('Failed to update favorite status', { event: 'agents.favorite.failed' })
  }
}

const deleteMenuConversation = () => {
  if (menuConversation.value) {
    handleDeleteConversation(menuConversation.value.id)
  }
}

const handleDeleteConversation = async (conversationId: string) => {
  try {
    // Remove from local list
    allConversations.value = allConversations.value.filter((conv) => conv.id !== conversationId)
    if (activeConversationId.value === conversationId) {
      activeConversationId.value = null
    }

    // Send message to main process to delete task (DB handles metadata cleanup)
    const message: WebviewMessage = {
      type: 'deleteTaskWithId',
      text: conversationId,
      taskId: conversationId
    }
    await window.api.sendToMain(message)

    emit('conversation-delete', conversationId)
  } catch (error) {
    logger.error('Failed to delete conversation', { error: error })
  }
}

// Load more conversations when user clicks "Load More" button
const loadMoreConversations = async () => {
  if (isLoadingMore.value || !hasMoreConversations.value) return

  isLoadingMore.value = true
  try {
    // Add small delay to make loading smoother
    await new Promise((resolve) => setTimeout(resolve, 300))

    // IP addresses are already loaded from getTaskList, just increment page
    currentPage.value++
  } finally {
    isLoadingMore.value = false
  }
}

// Listen for search value changes to reset pagination
watch(searchValue, () => {
  currentPage.value = 1
})

// Track loading state to prevent concurrent loads
let isLoading = false

// Lazy load: refresh when window gains focus
const handleVisibilityChange = () => {
  if (!document.hidden && !isLoading) {
    loadConversations()
  }
}

// Lazy load: refresh when new chat is created
const handleNewChatCreated = () => {
  if (!isLoading) {
    loadConversations()
  }
}

// Lazy load: refresh when tab is restored
const handleTabRestored = () => {
  if (!isLoading) {
    loadConversations()
  }
}

let removeMainMessageListener: (() => void) | undefined

onMounted(() => {
  // Initial load
  loadConversations()

  // Listen for window visibility changes (lazy load on focus)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('focus', handleVisibilityChange)
  window.addEventListener('click', hideConversationMenu, true)
  window.addEventListener('keydown', hideConversationMenu, true)

  // Listen for new chat creation events
  eventBus.on('create-new-empty-tab', handleNewChatCreated)
  eventBus.on('restore-history-tab', handleTabRestored)

  // Listen for incremental task update notifications from main process
  if (window.api && window.api.onMainMessage) {
    removeMainMessageListener = window.api.onMainMessage((message: { type?: string; taskId?: string; title?: string; favorite?: boolean }) => {
      if (message?.type === 'taskTitleUpdated' && message.taskId) {
        const conv = allConversations.value.find((c) => c.id === message.taskId)
        if (conv) conv.title = message.title || t('ai.newChat')
      } else if (message?.type === 'taskFavoriteUpdated' && message.taskId) {
        const conv = allConversations.value.find((c) => c.id === message.taskId)
        if (conv) conv.favorite = message.favorite ?? false
      } else if (message?.type === 'taskDeleted' && message.taskId) {
        allConversations.value = allConversations.value.filter((c) => c.id !== message.taskId)
      }
    })
  }
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('focus', handleVisibilityChange)
  window.removeEventListener('click', hideConversationMenu, true)
  window.removeEventListener('keydown', hideConversationMenu, true)
  eventBus.off('create-new-empty-tab', handleNewChatCreated)
  eventBus.off('restore-history-tab', handleTabRestored)
  if (removeMainMessageListener) {
    removeMainMessageListener()
  }
})

defineExpose({
  loadConversations,
  setActiveConversation: (id: string | null) => {
    activeConversationId.value = id
  }
})
</script>

<style lang="less" scoped>
.agents-workspace {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-color);
  padding: 4px;

  .agents-workspace-header {
    padding: 8px 8px 4px;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;

    .search-input {
      flex: 1;
      min-width: 0;
      background-color: var(--bg-color-secondary);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      box-shadow: none;
      transition:
        border-color var(--motion-duration-slow) var(--motion-ease),
        box-shadow var(--motion-duration-slow) var(--motion-ease);

      :deep(.ant-input) {
        border: none;
        box-shadow: none;

        &:hover,
        &:focus {
          border: none;
          box-shadow: none;
        }
      }

      :deep(.ant-input-prefix) {
        color: var(--text-color-tertiary);
      }

      :deep(.ant-input-clear-icon) {
        color: var(--text-color-tertiary);

        &:hover {
          color: var(--text-color);
        }
      }

      &:hover {
        border-color: var(--border-color-light);
      }

      &:focus-within {
        border-color: var(--primary-color);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 10%, transparent);
      }
    }

    .new-chat-btn {
      flex-shrink: 0;
      width: 32px;
      padding: 0;
      border-radius: var(--radius-md);
      background-color: var(--bg-color);
      border-color: var(--border-color);
      color: var(--text-color);
      transition:
        color var(--motion-duration-base) var(--motion-ease),
        background-color var(--motion-duration-base) var(--motion-ease),
        border-color var(--motion-duration-base) var(--motion-ease);

      &:hover {
        background-color: var(--button-bg-color);
        border-color: var(--button-bg-color);
        color: var(--text-color);
      }

      &:active {
        background-color: var(--button-active-bg);
        border-color: var(--button-active-bg);
        color: var(--text-color);
      }

      :deep(.anticon) {
        color: var(--text-color);
      }
    }
  }

  .agents-workspace-content {
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;

    .empty-state {
      flex: 1;
    }

    .conversation-list {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-color-light) transparent;

      &::-webkit-scrollbar {
        width: var(--scrollbar-size);
      }

      &::-webkit-scrollbar-track {
        background: transparent;
      }

      &::-webkit-scrollbar-thumb {
        background-color: var(--border-color-light);
        border-radius: var(--radius-sm);
      }

      &::-webkit-scrollbar-thumb:hover {
        background-color: var(--text-color-tertiary);
      }

      .load-more-btn {
        padding: 8px;
        text-align: center;
        cursor: pointer;
        color: var(--text-color-tertiary);
        font-size: var(--font-size-xs);
        border-radius: var(--radius-md);
        transition:
          color var(--motion-duration-base) var(--motion-ease),
          background-color var(--motion-duration-base) var(--motion-ease);
        margin-top: 4px;

        &:hover {
          background: var(--hover-bg-color);
          color: var(--text-color);
        }
      }

      .conversation-group-header {
        padding: 10px 10px 4px;
        font-size: var(--font-size-2xs);
        font-weight: 500;
        color: var(--text-color-tertiary);
        user-select: none;

        &:first-child {
          padding-top: 2px;
        }
      }

      .conversation-item {
        padding: 6px 10px;
        border-radius: var(--radius-md);
        cursor: pointer;
        transition: background-color var(--motion-duration-base) var(--motion-ease);
        display: flex;
        align-items: center;
        justify-content: space-between;
        position: relative;

        &:hover,
        &:focus-within {
          background: var(--hover-bg-color);

          .delete-btn {
            opacity: 1;
          }
        }

        // The selected row is marked by its fill alone; the accent color stays
        // reserved for actions.
        &.active {
          background: var(--bg-color-tertiary);
        }

        .conversation-content {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;

          .conversation-title-row {
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
          }

          // Pulsing dot on a conversation whose task is in progress.
          .conversation-running {
            flex-shrink: 0;
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--primary-color);
            animation: conversation-running-pulse 1.4s var(--motion-ease) infinite;
          }

          .conversation-title-input {
            height: 20px;
            padding: 0 4px;
            font-size: var(--font-size-sm);
          }

          .conversation-title {
            min-width: 0;
            font-size: var(--font-size-sm);
            font-weight: 500;
            color: var(--text-color);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            line-height: 1.4;
          }

          .conversation-meta {
            display: flex;
            align-items: center;
            gap: 6px;
            line-height: 1.3;
            font-size: var(--font-size-2xs);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
          }

          .conversation-time {
            flex-shrink: 0;
            color: var(--text-color-tertiary);
          }

          // The host is what tells apart conversations with the same title.
          .conversation-ip {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            color: var(--text-color-secondary);
          }
        }

        .delete-btn {
          opacity: 0;
          transition: opacity var(--motion-duration-base) var(--motion-ease);
          color: var(--text-color-tertiary);
          padding: 2px;
          height: 20px;
          width: 20px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          margin-left: 6px;

          &:hover {
            color: var(--error-color, #ff4d4f);
            background: var(--hover-bg-color);
          }
        }
      }
    }
  }
}

@keyframes conversation-running-pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.35;
  }
}
</style>
