<template>
  <svg
    class="chat-icon"
    :data-icon="name"
    viewBox="0 0 24 24"
    :fill="filled ? 'currentColor' : 'none'"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      v-for="d in CHAT_ICON_PATHS[name]"
      :key="d"
      :d="d"
    />
  </svg>
</template>

<script setup lang="ts">
import { CHAT_ICON_PATHS, type ChatIconName } from '../chatIcons'

// `filled` paints the shape solid, for the "on" state of a toggle such as a favorite star.
defineProps<{ name: ChatIconName; filled?: boolean }>()
</script>

<style lang="less" scoped>
// Sized by the font size of its container, like the Ant Design icons it replaces.
.chat-icon {
  display: inline-block;
  flex-shrink: 0;
  width: 1em;
  height: 1em;
  vertical-align: -0.125em;
}

// Ant Design spaces a button icon from its label only for its own `.anticon` icons.
.ant-btn > .chat-icon:not(:only-child) {
  margin-inline-end: 8px;
}
</style>
