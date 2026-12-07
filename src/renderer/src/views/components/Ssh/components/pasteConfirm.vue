<template>
  <a-modal
    :open="open"
    class="paste-confirm-modal"
    :get-container="getContainer"
    :title="t('ssh.pasteConfirm.title')"
    :ok-text="t('common.paste')"
    :cancel-text="t('common.cancel')"
    :mask-closable="false"
    :width="520"
    @ok="emit('confirm', dontAskAgain)"
    @cancel="emit('cancel')"
  >
    <p class="paste-confirm-description">{{ t('ssh.pasteConfirm.description', { count: preview.lineCount }) }}</p>
    <pre class="paste-confirm-preview">{{ preview.preview }}</pre>
    <p
      v-if="preview.truncated"
      class="paste-confirm-truncated"
    >
      {{ t('ssh.pasteConfirm.truncated', { max: PASTE_PREVIEW_MAX_LINES }) }}
    </p>
    <a-checkbox
      v-model:checked="dontAskAgain"
      class="paste-confirm-checkbox"
    >
      {{ t('ssh.pasteConfirm.dontAskAgain') }}
    </a-checkbox>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildPastePreview, PASTE_PREVIEW_MAX_LINES } from '../utils/terminalPaste'

const props = defineProps<{
  open: boolean
  text: string
  getContainer?: () => HTMLElement
}>()

const emit = defineEmits<{
  (e: 'confirm', dontAskAgain: boolean): void
  (e: 'cancel'): void
}>()

const { t } = useI18n()
const dontAskAgain = ref(false)
const preview = computed(() => buildPastePreview(props.text))

watch(
  () => props.open,
  (open) => {
    if (open) dontAskAgain.value = false
  }
)
</script>

<style scoped lang="less">
.paste-confirm-description {
  margin-bottom: 8px;
  color: var(--text-color);
}

.paste-confirm-preview {
  max-height: 240px;
  margin: 0 0 8px;
  padding: 8px 10px;
  overflow: auto;
  font-size: var(--font-size-xs);
  line-height: 1.5;
  white-space: pre;
  color: var(--text-color);
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-md);
}

.paste-confirm-truncated {
  margin-bottom: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color-secondary);
}

.paste-confirm-checkbox {
  color: var(--text-color-secondary);
}
</style>
