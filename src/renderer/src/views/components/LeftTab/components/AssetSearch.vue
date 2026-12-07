<template>
  <div class="asset-search-container">
    <div class="search-wrapper">
      <a-input
        ref="searchInputRef"
        v-model:value="searchValue"
        :placeholder="t('personal.searchHosts')"
        :disabled="selectionDisabled"
        allow-clear
        class="search-input"
        @input="handleSearch"
        @change="handleSearch"
      >
        <template #prefix>
          <search-outlined />
        </template>
        <template #suffix>
          <kbd class="search-shortcut">{{ searchShortcut }}</kbd>
        </template>
      </a-input>
      <div
        v-if="!selectionMode"
        class="action-buttons"
      >
        <a-button
          v-if="showNewButton"
          type="primary"
          size="small"
          class="action-button primary-action"
          data-onboarding-id="asset-new-host-button"
          @click="handleNewAsset"
        >
          <template #icon>
            <PlusOutlined />
          </template>
          {{ t('personal.newHost') }}
        </a-button>
        <a-button
          size="small"
          class="action-button"
          :disabled="batchDeleteDisabled"
          @click="emit('batch-delete')"
        >
          <template #icon><CheckSquareOutlined /></template>
          {{ t('common.select') }}
        </a-button>
        <a-dropdown
          :trigger="['click']"
          placement="bottomRight"
        >
          <a-button
            size="small"
            class="action-button icon-button"
            :title="t('files.more')"
            :aria-label="t('files.more')"
          >
            <template #icon>
              <EllipsisOutlined />
            </template>
          </a-button>
          <template #overlay>
            <a-menu @click="handleMoreAction">
              <a-menu-item key="import">
                <ImportOutlined />
                <span class="more-menu-label">{{ t('personal.import') }}</span>
              </a-menu-item>
              <a-menu-item key="export">
                <ExportOutlined />
                <span class="more-menu-label">{{ t('personal.export') }}</span>
              </a-menu-item>
              <a-menu-divider />
              <a-menu-item key="importHelp">
                <QuestionCircleOutlined />
                <span class="more-menu-label">{{ t('personal.importHelp') }}</span>
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
      </div>
      <a-button
        v-else
        size="small"
        class="action-button"
        :disabled="selectionDisabled"
        @click="emit('cancel-selection')"
      >
        {{ t('common.cancel') }}
      </a-button>
    </div>

    <input
      ref="fileInputRef"
      type="file"
      accept=".json,.csv,.xsh,.xts,.ini,.xml,.mxtsessions"
      style="display: none"
      @change="handleFileSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, watch, h } from 'vue'
import {
  SearchOutlined,
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  QuestionCircleOutlined,
  CheckSquareOutlined,
  EllipsisOutlined
} from '@ant-design/icons-vue'
import { message, Modal } from 'ant-design-vue'
import i18n from '@/locales'

const { t } = i18n.global
const logger = createRendererLogger('config.assetSearch')

interface Props {
  modelValue?: string
  placeholder?: string
  showNewButton?: boolean
  newButtonText?: string
  selectionMode?: boolean
  selectionDisabled?: boolean
  batchDeleteDisabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: '',
  placeholder: '',
  showNewButton: true,
  newButtonText: '',
  selectionMode: false,
  selectionDisabled: false,
  batchDeleteDisabled: false
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  search: [value: string]
  'new-asset': []
  'import-assets': [assets: any[]]
  'import-file': [data: { file: File; type: string }]
  'export-assets': []
  'batch-delete': []
  'cancel-selection': []
}>()

const searchValue = ref(props.modelValue)
const fileInputRef = ref<HTMLInputElement>()
const searchInputRef = ref<{ focus: () => void }>()
const searchShortcut = /mac/i.test(navigator.platform) ? '\u2318F' : 'Ctrl F'

const focusSearch = () => {
  searchInputRef.value?.focus()
}

watch(
  () => props.modelValue,
  (newValue) => {
    searchValue.value = newValue
  }
)

watch(searchValue, (newValue) => {
  emit('update:modelValue', newValue)
})

const handleSearch = () => {
  emit('search', searchValue.value)
}

const handleNewAsset = () => {
  emit('new-asset')
}

const handleImport = () => {
  fileInputRef.value?.click()
}

const handleExport = () => {
  emit('export-assets')
}

const handleMoreAction = ({ key }: { key: string | number }) => {
  if (key === 'import') handleImport()
  else if (key === 'export') handleExport()
  else showImportHelp()
}

const handleFileSelect = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]

  if (!file) return

  const fileName = file.name.toLowerCase()
  const fileExtension = fileName.split('.').pop()

  let importType = 'unknown'

  if (fileExtension === 'json') {
    importType = 'json'
  } else if (['xsh', 'xts'].includes(fileExtension || '') || fileName.includes('xshell')) {
    importType = 'xshell'
  } else if (['ini', 'xml'].includes(fileExtension || '') || fileName.includes('securecrt')) {
    importType = 'securecrt'
  } else if (fileExtension === 'mxtsessions' || fileName.includes('mobaxterm')) {
    importType = 'mobaxterm'
  }

  if (importType === 'unknown') {
    message.error(t('personal.unsupportedFileFormat'))
    showSupportedFormatsDialog()
    return
  }

  if (importType === 'json') {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string
        const assets = JSON.parse(content)
        if (Array.isArray(assets)) {
          emit('import-assets', assets)
          message.success(t('personal.importSuccess'))
        } else {
          message.error(t('personal.importFormatError'))
        }
      } catch (error) {
        logger.error('Import file parsing error', { error: error })
        message.error(t('personal.importError'))
      }
    }
    reader.readAsText(file)
  } else {
    emit('import-file', { file, type: importType })
  }

  target.value = ''
}

const showSupportedFormatsDialog = () => {
  Modal.info({
    title: t('personal.unsupportedFileFormat'),
    content: h('div', [
      h('p', t('personal.pleaseSelectSupportedFormat')),
      h('div', { class: 'supported-formats-list' }, [
        h('div', 'chaterm.json - Chaterm ' + t('personal.standardFormat')),
        h('div', 'XSH/XTS - XShell ' + t('personal.sessionFiles')),
        h('div', 'INI/XML - SecureCRT ' + t('personal.configFiles')),
        h('div', 'MXTSESSIONS - MobaXterm ' + t('personal.sessionFiles'))
      ])
    ])
  })
}

const showImportHelp = () => {
  const helpText = `
${t('personal.importFormatGuide')}
${t('personal.importFormatStep1')}
${t('personal.importFormatStep2')}
${t('personal.importFormatStep3')}
   - username: ${t('personal.importFormatUsername')}
   - ip: ${t('personal.importFormatIp')}
   - password: ${t('personal.importFormatPassword')}
   - label: ${t('personal.importFormatLabel')}
   - group_name: ${t('personal.importFormatGroup')}
   - auth_type: ${t('personal.importFormatAuthType')}
   - keyChain: ${t('personal.importFormatKeyChain')}
   - port: ${t('personal.importFormatPort')}
   - asset_type: ${t('personal.importFormatAssetType')}

${t('personal.importFormatExample')}
[
  {
    "username": "root",
    "password": "password123",
    "ip": "192.168.1.100",
    "label": "Web Server",
    "group_name": "production",
    "auth_type": "password",
    "port": 22,
    "asset_type": "person"
  }
]

${t('personal.importFormatThirdPartyNote')}
  `.trim()

  Modal.info({
    title: t('personal.importFormatTitle'),
    content: helpText,
    width: 600,
    okText: t('common.ok'),
    class: 'import-help-modal'
  })
}

defineExpose({
  openImportDialog: handleImport,
  showImportHelp,
  focusSearch
})
</script>

<style lang="less" scoped>
.asset-search-container {
  width: 100%;
  margin-bottom: 16px;
}

.search-wrapper {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.search-input {
  flex: 1;
  min-width: 200px;
  background-color: var(--bg-color-secondary) !important;
  border: 1px solid var(--border-color) !important;

  :deep(.ant-input-prefix) {
    margin-inline-end: 8px;
    color: var(--text-color-tertiary) !important;
  }
}

.search-shortcut {
  padding: 0 6px;
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: var(--font-size-xs);
  line-height: 18px;
  color: var(--text-color-tertiary);
}

.more-menu-label {
  margin-left: 8px;
}

.action-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  max-width: 100%;
}

.action-button {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-color);
  border: 1px solid var(--border-color);
  color: var(--text-color);
  transition:
    color var(--motion-duration-slow) var(--motion-ease),
    background-color var(--motion-duration-slow) var(--motion-ease),
    border-color var(--motion-duration-slow) var(--motion-ease);

  &:hover {
    background: var(--hover-bg-color);
    border-color: var(--primary-color);
    color: var(--primary-color);
  }

  &:active {
    background: var(--active-bg-color);
  }

  &.icon-button {
    padding: 0 8px;
    min-width: 32px;
  }

  &.primary-action,
  &.primary-action:hover {
    border-color: var(--button-bg-color);
    background: var(--button-bg-color);
    color: #fff;
  }

  &.primary-action:hover {
    filter: brightness(1.1);
  }
}

.supported-formats-list {
  margin-top: 12px;

  div {
    margin-bottom: 8px;
    padding: 4px 8px;
    background-color: #f5f5f5;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-sm);
  }
}

:global(.import-help-modal) {
  .ant-modal-body {
    user-select: text;
    -webkit-user-select: text;
    -moz-user-select: text;
    -ms-user-select: text;
    white-space: pre-wrap;
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
    font-size: var(--font-size-xs);
    line-height: 1.5;
    max-height: 80vh;
    overflow-y: auto;
    overflow-x: hidden;
  }
}
</style>
