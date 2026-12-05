<template>
  <img
    v-if="logo"
    :src="logo.src"
    alt=""
    class="model-logo"
    :class="{ 'model-logo-mono': logo.mono }"
  />
  <RobotOutlined
    v-else
    class="model-logo"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RobotOutlined } from '@ant-design/icons-vue'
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
  font-size: 14px;
  color: var(--text-color-tertiary);
}

.model-logo-mono {
  filter: var(--icon-filter);
}
</style>
