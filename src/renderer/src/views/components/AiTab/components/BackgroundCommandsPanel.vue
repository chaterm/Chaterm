<template>
  <Transition name="motion-pop-in">
    <div
      v-if="commands.length > 0"
      class="background-commands-panel"
      data-testid="background-commands-panel"
    >
      <div
        class="background-header"
        data-testid="background-commands-toggle"
        role="button"
        tabindex="0"
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
        @keydown.enter.prevent="collapsed = !collapsed"
        @keydown.space.prevent="collapsed = !collapsed"
      >
        <span>{{ $t('ai.backgroundCommands', { count: commands.length }) }}</span>
        <ChatIcon
          name="chevronDown"
          class="background-chevron"
          :class="{ collapsed }"
        />
      </div>
      <div
        v-if="!collapsed"
        class="background-list"
      >
        <div
          v-for="command in commands"
          :key="command.id"
          class="background-item"
          data-testid="background-command-item"
        >
          <span
            class="background-command"
            :title="command.command"
            >{{ command.command }}</span
          >
          <span class="background-host">{{ command.host }}</span>
          <button
            type="button"
            class="background-stop"
            data-testid="background-command-stop"
            @click="emit('stop', command.id)"
          >
            {{ $t('ai.backgroundCommandStop') }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import ChatIcon from './ChatIcon.vue'
import type { BackgroundCommandInfo } from '@shared/ExtensionMessage'

defineProps<{
  commands: BackgroundCommandInfo[]
}>()

const emit = defineEmits<{
  (e: 'stop', id: string): void
}>()

const collapsed = ref(false)
</script>

<style scoped lang="less">
.background-commands-panel {
  display: flex;
  flex-direction: column;
  width: calc(100% - 16px);
  margin: 4px 8px 0 8px;
  background-color: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-lg);
  font-size: var(--font-size-xs);
  color: var(--text-color);
  overflow: hidden;
}

.background-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  color: var(--text-color-secondary);
  cursor: pointer;
  user-select: none;
}

.background-chevron {
  font-size: var(--font-size-3xs);
  transition: transform var(--motion-duration-base) var(--motion-ease);

  &.collapsed {
    transform: rotate(-90deg);
  }
}

.background-list {
  display: flex;
  flex-direction: column;
  max-height: 160px;
  overflow-y: auto;
  border-top: 1px solid var(--border-color-light);
}

.background-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;

  &:hover {
    background-color: var(--hover-bg-color);
  }
}

.background-command {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.background-host {
  flex-shrink: 0;
  color: var(--text-color-secondary);
}

.background-stop {
  flex-shrink: 0;
  padding: 2px 6px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-color-secondary);
  font-size: var(--font-size-xs);
  cursor: pointer;

  &:hover {
    background-color: var(--hover-bg-color);
    color: var(--text-color);
  }
}
</style>
