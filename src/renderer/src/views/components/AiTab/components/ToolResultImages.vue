<template>
  <a-image-preview-group v-if="images.length > 0">
    <div
      class="tool-result-images"
      data-testid="tool-result-images"
    >
      <a-image
        v-for="(image, index) in images"
        :key="index"
        :src="`data:${image.mediaType};base64,${image.data}`"
        :alt="$t('ai.toolResultImage')"
        class="tool-result-image"
      />
    </div>
  </a-image-preview-group>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ContentPart, ImageContentPart } from '@shared/WebviewMessage'

const props = defineProps<{ parts?: ContentPart[] }>()

const images = computed(() => (props.parts ?? []).filter((part): part is ImageContentPart => part.type === 'image'))
</script>

<style scoped lang="less">
.tool-result-images {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;

  :deep(.tool-result-image) {
    max-width: 240px;
    max-height: 180px;
    object-fit: contain;
    border: 1px solid var(--border-color);
    border-radius: var(--radius-sm);
  }
}
</style>
