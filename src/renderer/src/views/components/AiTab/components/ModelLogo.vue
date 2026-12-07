<template>
  <img
    v-if="logo"
    :src="logo.src"
    alt=""
    class="model-logo"
    :class="{ 'model-logo-mono': logo.mono }"
  />
  <ChatIcon
    v-else
    name="robot"
    class="model-logo"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ChatIcon from './ChatIcon.vue'
import { getModelLogo } from '../modelLogo'

const props = defineProps<{
  modelName: string
  apiProvider?: string
}>()

const logo = computed(() => getModelLogo(props.modelName, props.apiProvider))
</script>

<style lang="less" scoped>
.model-logo {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  margin-right: 6px;
  font-size: var(--font-size-md);
  color: var(--text-color-tertiary);
}

.model-logo-mono {
  filter: var(--icon-filter);
}
</style>
