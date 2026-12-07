<template>
  <teleport to="body">
    <div
      v-if="showContextPopup"
      class="context-select-popup"
      :class="popupClass"
      :style="popupStyle"
    >
      <!-- Header: Back button + Search -->
      <div class="popup-header">
        <ChatIcon
          v-if="currentMenuLevel !== 'main'"
          name="chevronLeft"
          class="back-icon"
          @click.stop="goBack"
        />
        <a-input
          ref="searchInputRef"
          v-model:value="searchValue"
          :placeholder="searchPlaceholder"
          size="small"
          class="popup-search-input"
          :class="{ 'has-back': currentMenuLevel !== 'main' }"
          allow-clear
          @keydown="handleSearchKeyDownWithInput"
        />
      </div>

      <!-- Level 1: Main Menu -->
      <div
        v-if="currentMenuLevel === 'main'"
        class="main-menu-list"
      >
        <!-- Opened hosts section (quick selection, max 4 items) -->
        <template v-if="displayedOpenedHosts.length > 0">
          <div
            v-for="(host, index) in displayedOpenedHosts"
            :key="'opened-' + host.uuid"
            class="menu-item opened-host-item"
            :class="{ 'keyboard-selected': keyboardSelectedIndex === index }"
            @click.stop="onHostClick(host)"
            @mouseover="handleMenuMouseOver(index)"
          >
            <ChatIcon
              name="host"
              class="menu-icon-svg"
            />
            <span class="menu-label">{{ host.label }}</span>
            <ChatIcon
              v-if="isHostSelected(host)"
              name="check"
              class="selected-icon"
            />
          </div>
          <div class="menu-divider" />
        </template>

        <!-- Category menu items -->
        <div
          v-for="(item, index) in mainMenuItems"
          :key="item.key"
          class="menu-item"
          :class="{ 'keyboard-selected': keyboardSelectedIndex === displayedOpenedHosts.length + index }"
          :data-onboarding-id="item.key === 'hosts' ? 'ai-context-hosts-menu' : undefined"
          @click.stop="goToLevel2(item.key)"
          @mouseover="handleMenuMouseOver(displayedOpenedHosts.length + index)"
        >
          <ChatIcon
            :name="item.icon"
            class="menu-icon-svg"
          />
          <span class="menu-label">{{ $t(item.labelKey) }}</span>
          <ChatIcon
            name="chevronRight"
            class="arrow-icon"
          />
        </div>
      </div>

      <!-- Level 2: Hosts List -->
      <div
        v-else-if="currentMenuLevel === 'hosts'"
        class="hosts-container"
      >
        <div
          class="select-list"
          :class="{ 'has-footer': chatTypeValue === 'agent' }"
        >
          <template
            v-for="(item, index) in filteredHostOptions"
            :key="item.value"
          >
            <!-- Group node: a personal asset group or a bastion host -->
            <div
              v-if="isHostGroupType(item.type)"
              class="select-item select-group"
              :class="{
                hovered: hovered === item.value,
                'keyboard-selected': keyboardSelectedIndex === index,
                expanded: item.expanded
              }"
              @mouseover="handleMouseOver(item.value, index)"
              @mouseleave="hovered = null"
              @click="toggleJumpserverExpand(item.key)"
            >
              <ChatIcon
                name="chevronRight"
                class="toggle-icon"
              />
              <ChatIcon
                :name="groupIcon(item)"
                class="group-icon"
              />
              <span class="item-label group-label">
                {{ item.title || item.label
                }}<span
                  v-if="item.title"
                  class="host-item-remark"
                >
                  {{ ' ' }}{{ item.label }}
                </span>
              </span>
              <span
                class="group-count"
                :class="{ 'has-selected': groupSelection(item).selected > 0 }"
              >
                <template v-if="groupSelection(item).selected > 0">{{ groupSelection(item).selected }}/</template>{{ item.childrenCount || 0 }}
              </span>
              <span
                v-if="chatTypeValue === 'agent' && groupSelection(item).total > 0"
                class="group-checkbox"
                :class="groupCheckState(item)"
                role="checkbox"
                :aria-checked="groupAriaChecked(item)"
                :title="$t('ai.toggleGroupSelection')"
                @click.stop="toggleGroupSelection(item)"
              >
                <ChatIcon
                  v-if="groupCheckState(item) === 'is-checked'"
                  name="check"
                />
                <ChatIcon
                  v-else-if="groupCheckState(item) === 'is-partial'"
                  name="minus"
                />
              </span>
            </div>
            <!-- Normal selectable host items -->
            <div
              v-else
              class="select-item"
              :class="{
                hovered: hovered === item.value,
                'keyboard-selected': keyboardSelectedIndex === index,
                'select-child': item.level === 1,
                'is-selected': isHostSelected(item)
              }"
              :data-onboarding-id="item.uuid === 'localhost' || item.label === '127.0.0.1' ? 'ai-localhost-option' : undefined"
              @mouseover="handleMouseOver(item.value, index)"
              @mouseleave="hovered = null"
              @click="onHostClick(item)"
            >
              <ChatIcon
                name="host"
                class="item-icon-svg"
              />
              <span class="item-label">
                {{ item.label
                }}<span
                  v-if="item.title"
                  class="host-item-remark"
                >
                  {{ ' ' }}{{ item.title }}
                </span>
              </span>
              <!-- Show check icon for selected hosts -->
              <ChatIcon
                v-if="isHostSelected(item)"
                name="check"
                class="selected-icon"
              />
            </div>
          </template>
          <div
            v-if="hostOptionsLoading && filteredHostOptions.length > 0"
            class="select-loading"
          >
            {{ $t('ai.loading') }}...
          </div>
          <div
            v-if="filteredHostOptions.length === 0 && !hostOptionsLoading"
            class="select-empty"
          >
            {{ $t('ai.noMatchingHosts') }}
          </div>
        </div>
        <!-- Batch action footer (agent mode only) -->
        <div
          v-if="chatTypeValue === 'agent'"
          class="host-batch-footer"
        >
          <div class="batch-footer-left">
            <span
              class="batch-action-btn"
              @click.stop="allVisibleHostsSelected ? clearAllHosts() : selectAllHosts()"
            >
              <ChatIcon
                v-if="allVisibleHostsSelected"
                name="checkSquare"
                class="batch-icon"
              />
              <ChatIcon
                v-else
                name="minusSquare"
                class="batch-icon"
              />
              {{ allVisibleHostsSelected ? $t('ai.deselectAll') : $t('ai.selectAll') }}
            </span>
            <span
              v-if="hosts.length > 0"
              class="batch-action-btn"
              @click.stop="clearAllHosts()"
            >
              {{ $t('ai.clearSelection') }}
            </span>
          </div>
          <span
            v-if="hosts.length > 0"
            class="batch-selected-count"
          >
            {{ $t('ai.selectedHostCount', { count: hosts.length }) }}
          </span>
        </div>
      </div>

      <!-- Level 2: Docs List -->
      <div
        v-else-if="currentMenuLevel === 'docs'"
        class="select-list"
      >
        <div
          v-for="(doc, index) in filteredDocsOptions"
          :key="doc.absPath"
          class="select-item"
          :class="{
            hovered: hovered === doc.absPath,
            'keyboard-selected': keyboardSelectedIndex === index
          }"
          @mouseover="handleMouseOver(doc.absPath, index)"
          @mouseleave="hovered = null"
          @click="onDocClick(doc)"
        >
          <ChatIcon
            :name="doc.type === 'dir' ? 'folder' : 'file'"
            class="item-icon-svg"
          />
          <span class="item-label">{{ doc.name }}</span>
          <ChatIcon
            v-if="isDocSelected(doc)"
            name="check"
            class="selected-icon"
          />
        </div>
        <SkeletonRows
          v-if="docsOptionsLoading"
          :label="$t('ai.loading')"
        />
        <div
          v-if="filteredDocsOptions.length === 0 && !docsOptionsLoading"
          class="select-empty"
        >
          {{ $t('ai.noMatchingDocs') }}
        </div>
      </div>

      <!-- Level 2: Skills List -->
      <div
        v-else-if="currentMenuLevel === 'skills'"
        class="select-list"
      >
        <div
          v-for="(skill, index) in filteredSkillsOptions"
          :key="skill.name"
          class="select-item"
          :class="{
            hovered: hovered === skill.name,
            'keyboard-selected': keyboardSelectedIndex === index
          }"
          @mouseover="handleMouseOver(skill.name, index)"
          @mouseleave="hovered = null"
          @click="onSkillClick(skill)"
        >
          <ChatIcon
            name="skill"
            class="item-icon-svg"
          />
          <span class="item-label">{{ skill.name }}</span>
          <ChatIcon
            v-if="isSkillSelected(skill)"
            name="check"
            class="selected-icon"
          />
        </div>
        <SkeletonRows
          v-if="skillsOptionsLoading"
          :label="$t('ai.loading')"
        />
        <div
          v-if="filteredSkillsOptions.length === 0 && !skillsOptionsLoading"
          class="select-empty"
        >
          {{ $t('ai.noMatchingSkills') }}
        </div>
      </div>

      <!-- Level 2: Chats List -->
      <div
        v-else-if="currentMenuLevel === 'chats'"
        class="select-list"
      >
        <div
          v-for="(chat, index) in filteredChatsOptions"
          :key="chat.id"
          class="select-item"
          :class="{
            hovered: hovered === chat.id,
            'keyboard-selected': keyboardSelectedIndex === index
          }"
          @mouseover="handleMouseOver(chat.id, index)"
          @mouseleave="hovered = null"
          @click="onChatClick(chat)"
        >
          <ChatIcon
            name="message"
            class="item-icon-svg"
          />
          <span class="item-label">{{ chat.title }}</span>
          <ChatIcon
            v-if="isChatSelected(chat)"
            name="check"
            class="selected-icon"
          />
        </div>
        <SkeletonRows
          v-if="chatsOptionsLoading"
          :label="$t('ai.loading')"
        />
        <div
          v-if="filteredChatsOptions.length === 0 && !chatsOptionsLoading"
          class="select-empty"
        >
          {{ $t('ai.noMatchingChats') }}
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import type { CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'
import ChatIcon from './ChatIcon.vue'
import SkeletonRows from '@/components/global/skeleton/SkeletonRows.vue'
import type { ChatIconName } from '../chatIcons'
// Outline icons shared with the left sidebar.
import { contextInjectionKey } from '../composables/useContext'
import type { ContextMenuLevel, HostOption } from '../types'
import { isBastionHostType, isHostGroupType } from '../types'

interface Props {
  mode?: 'create' | 'edit'
  workspace?: 'terminal' | 'database'
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'create',
  workspace: 'terminal'
})

const { t } = useI18n()

// Inject context from parent component (InputSendContainer)
const context = inject(contextInjectionKey)
if (!context) {
  throw new Error('ContextSelectPopup must be used within a component that provides context')
}

const {
  showContextPopup,
  currentMenuLevel,
  searchValue,
  hovered,
  keyboardSelectedIndex,
  popupPosition,
  popupReady,
  currentMode,
  searchInputRef,
  chatTypeValue,
  hosts,
  // Hosts
  filteredHostOptions,
  hostOptionsLoading,
  isHostSelected,
  onHostClick,
  toggleJumpserverExpand,
  groupSelection,
  toggleGroupSelection,
  selectAllHosts,
  clearAllHosts,
  allVisibleHostsSelected,
  // Opened hosts
  displayedOpenedHosts,
  // Docs
  filteredDocsOptions,
  docsOptionsLoading,
  isDocSelected,
  onDocClick,
  // Chats
  filteredChatsOptions,
  chatsOptionsLoading,
  isChatSelected,
  onChatClick,
  // Skills
  filteredSkillsOptions,
  skillsOptionsLoading,
  isSkillSelected,
  onSkillClick,
  // Handlers
  handleSearchKeyDown,
  handleMouseOver,
  goToLevel2,
  goBack
} = context

// Wrapper for keyboard handling
const handleSearchKeyDownWithInput = (e: KeyboardEvent) => {
  void handleSearchKeyDown(e)
}

const handleMenuMouseOver = (index: number) => {
  keyboardSelectedIndex.value = index
}

const groupIcon = (group: HostOption): ChatIconName => {
  if (isBastionHostType(group.type)) return 'terminal'
  return group.key.startsWith('favorites_') ? 'star' : 'folder'
}

// Tri-state of a group's checkbox: every host selected, some, or none
const groupCheckState = (group: HostOption): 'is-checked' | 'is-partial' | '' => {
  const { selected, total } = groupSelection(group)
  if (selected === 0) return ''
  return selected === total ? 'is-checked' : 'is-partial'
}

const groupAriaChecked = (group: HostOption): 'true' | 'false' | 'mixed' => {
  const state = groupCheckState(group)
  if (state === 'is-partial') return 'mixed'
  return state === 'is-checked' ? 'true' : 'false'
}

const popupStyle = computed<CSSProperties>(() => {
  if (!popupPosition.value) {
    return {}
  }
  const style: CSSProperties = {
    left: `${popupPosition.value.left}px`
  }
  // createMode uses bottom positioning (expands upward), editMode uses top
  if (popupPosition.value.bottom !== undefined) {
    style.bottom = `${popupPosition.value.bottom}px`
  } else if (popupPosition.value.top !== undefined) {
    style.top = `${popupPosition.value.top}px`
  }
  return style
})

const popupClass = computed(() => ({
  'is-edit-mode': currentMode.value === 'edit',
  'is-positioning': !popupReady.value
}))

interface MainMenuItem {
  key: Exclude<ContextMenuLevel, 'main'>
  labelKey: string
  icon: ChatIconName
}

const showHostsMenuItem = computed(() => props.workspace !== 'database' && chatTypeValue.value === 'agent')

const mainMenuItems = computed<MainMenuItem[]>(() => {
  const items: MainMenuItem[] = []
  if (showHostsMenuItem.value) {
    items.push({ key: 'hosts', labelKey: 'ai.hosts', icon: 'host' })
  }
  items.push({ key: 'docs', labelKey: 'ai.docs', icon: 'knowledge' })
  items.push({ key: 'skills', labelKey: 'ai.skills', icon: 'skill' })
  items.push({ key: 'chats', labelKey: 'ai.pastChats', icon: 'message' })
  return items
})

const searchPlaceholder = computed(() => {
  switch (currentMenuLevel.value) {
    case 'hosts':
      return t('ai.searchHost')
    case 'docs':
      return t('ai.searchDocs')
    case 'skills':
      return t('ai.searchSkills')
    case 'chats':
      return t('ai.searchChats')
    default:
      return t('ai.search')
  }
})

// Suppress unused var warnings for template refs
void props.mode
void searchInputRef
</script>

<style lang="less" scoped>
.context-select-popup {
  --popup-bg-color: var(--bg-color);

  width: 272px;
  border-radius: var(--radius-md);
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.15);
  border: 1px solid var(--border-color);
  max-height: 320px;
  z-index: 1000;
  position: fixed;
  overflow: hidden;
  background: var(--popup-bg-color);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  // Fades in once positioned; .is-positioning switches the transition off while measuring.
  transition: opacity var(--motion-duration-fast) var(--motion-ease);

  &.is-edit-mode {
    box-shadow: var(--shadow-md);
    transition: opacity 0.05s ease-in;
  }

  &.is-positioning {
    opacity: 0;
    pointer-events: none;
    transition: none;
  }
}

.popup-header {
  display: flex;
  align-items: center;
  padding: 6px;
  border-bottom: 1px solid var(--border-color);
  gap: 6px;

  .back-icon {
    cursor: pointer;
    color: var(--text-color-secondary);
    font-size: var(--font-size-xs);
    padding: 4px;
    border-radius: var(--radius-sm);
    transition:
      color var(--motion-duration-base) var(--motion-ease),
      background-color var(--motion-duration-base) var(--motion-ease);
    flex-shrink: 0;

    &:hover {
      background: var(--hover-bg-color);
      color: var(--text-color);
    }
  }

  .popup-search-input {
    flex: 1;
    background-color: var(--bg-color-secondary) !important;
    border: 1px solid var(--border-color) !important;

    :deep(.ant-input) {
      height: 24px !important;
      font-size: var(--font-size-xs) !important;
      color: var(--text-color-secondary) !important;
    }
  }
}

.main-menu-list {
  padding: 3px 0;
}

.menu-divider {
  height: 1px;
  background: var(--border-color);
  margin: 3px 8px;
}

.menu-item {
  display: flex;
  align-items: center;
  padding: 3px 8px;
  margin: 1px 4px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--text-color);
  font-size: var(--font-size-xs);
  line-height: 18px;
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease),
    outline-color var(--motion-duration-fast) var(--motion-ease);

  &:hover,
  &.keyboard-selected {
    background: var(--hover-bg-color);
  }

  &.keyboard-selected {
    outline: 2px solid color-mix(in srgb, var(--primary-color) 40%, transparent);
    outline-offset: -2px;
  }

  .menu-icon-svg {
    margin-right: 8px;
    font-size: var(--font-size-md);
    opacity: 0.8;
  }

  .menu-label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .arrow-icon {
    font-size: 10px;
    color: var(--text-color-tertiary);
  }

  .selected-icon {
    font-size: 10px;
    color: #52c41a;
    margin-left: 6px;
    flex-shrink: 0;
  }
}

.select-list {
  max-height: 220px;
  overflow-y: auto;
  padding: 3px 0;
  scrollbar-width: thin;
  scrollbar-color: var(--bg-color-quinary) var(--bg-color-senary);

  &.has-footer {
    max-height: 224px;
  }

  &::-webkit-scrollbar {
    width: var(--scrollbar-size);
  }

  &::-webkit-scrollbar-track {
    background: var(--scrollbar-track-color);
    border-radius: var(--radius-sm);
  }

  &::-webkit-scrollbar-thumb {
    background-color: var(--scrollbar-thumb-color);
    border-radius: var(--radius-sm);

    &:hover {
      background-color: var(--scrollbar-thumb-hover-color);
    }
  }
}

.select-item {
  padding: 3px 8px;
  cursor: pointer;
  border-radius: var(--radius-sm);
  margin: 1px 4px;
  background: transparent;
  color: var(--text-color);
  font-size: var(--font-size-xs);
  line-height: 18px;
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease),
    border-color var(--motion-duration-fast) var(--motion-ease),
    outline-color var(--motion-duration-fast) var(--motion-ease);
  display: flex;
  align-items: center;

  .item-icon-svg {
    margin-right: 8px;
    font-size: var(--font-size-sm);
    opacity: 0.8;
  }

  .item-label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .host-item-remark {
    font-weight: 400;
    font-size: 10px;
    color: var(--text-color-secondary);
  }

  .selected-icon {
    font-size: 10px;
    color: #52c41a;
    margin-left: 6px;
    flex-shrink: 0;
  }

  &.hovered,
  &:hover {
    background: var(--hover-bg-color);
  }

  &.keyboard-selected {
    background: var(--hover-bg-color);
    outline: 2px solid color-mix(in srgb, var(--primary-color) 40%, transparent);
    outline-offset: -2px;
  }

  &.is-selected .item-icon-svg {
    color: var(--primary-color);
    opacity: 1;
  }

  &.select-group {
    font-weight: 500;

    .toggle-icon {
      font-size: 10px;
      margin-right: 4px;
      color: var(--text-color-tertiary);
      flex-shrink: 0;
      transition: transform var(--motion-duration-base) var(--motion-ease);
    }

    &.expanded .toggle-icon {
      transform: rotate(90deg);
    }

    .group-icon {
      margin-right: 6px;
      font-size: var(--font-size-sm);
      color: var(--text-color-secondary);
      flex-shrink: 0;
    }

    .group-label {
      color: var(--text-color);
    }

    .group-count {
      font-size: 10px;
      font-weight: 400;
      font-variant-numeric: tabular-nums;
      padding: 0 6px;
      margin-left: 6px;
      line-height: 16px;
      border-radius: var(--radius-full);
      color: var(--text-color-tertiary);
      background-color: var(--hover-bg-color);
      flex-shrink: 0;
      transition:
        color var(--motion-duration-fast) var(--motion-ease),
        background-color var(--motion-duration-fast) var(--motion-ease);

      &.has-selected {
        color: var(--primary-color);
        background-color: color-mix(in srgb, var(--primary-color) 14%, transparent);
      }
    }

    .group-checkbox {
      width: 14px;
      height: 14px;
      margin-left: 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 10px;
      color: #fff;
      border: 1px solid var(--text-color-tertiary);
      border-radius: var(--radius-sm);
      transition:
        border-color var(--motion-duration-fast) var(--motion-ease),
        background-color var(--motion-duration-fast) var(--motion-ease),
        box-shadow var(--motion-duration-fast) var(--motion-ease);

      &:hover {
        border-color: var(--primary-color);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 18%, transparent);
      }

      &.is-checked,
      &.is-partial {
        border-color: var(--primary-color);
        background-color: var(--primary-color);
      }
    }
  }

  // Children hang off a guide line that runs under the group's chevron
  &.select-child {
    position: relative;
    padding-left: 26px;

    &::before {
      content: '';
      position: absolute;
      left: 13px;
      top: -1px;
      bottom: -1px;
      width: 1px;
      background: var(--border-color);
    }
  }
}

.select-empty,
.select-loading {
  color: var(--text-color-tertiary);
  text-align: center;
  padding: 16px 12px;
  font-size: var(--font-size-xs);
}

.hosts-container {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.host-batch-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  border-top: 1px solid var(--border-color);
  background: var(--popup-bg-color);
  flex-shrink: 0;

  .batch-footer-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .batch-action-btn {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
    color: var(--text-color-secondary);
    cursor: pointer;
    padding: 2px 4px;
    border-radius: var(--radius-sm);
    transition:
      color var(--motion-duration-fast) var(--motion-ease),
      background-color var(--motion-duration-fast) var(--motion-ease);

    &:hover {
      color: var(--text-color);
      background: var(--hover-bg-color);
    }

    .batch-icon {
      font-size: var(--font-size-xs);
    }
  }

  .batch-selected-count {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--primary-color);
    flex-shrink: 0;
  }
}
</style>
