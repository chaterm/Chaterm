<template>
  <div
    class="asset-list-container"
    @keydown="handleCardNavigation"
  >
    <div
      v-if="assetGroups.length > 0"
      class="view-filters"
    >
      <button
        v-for="option in viewOptions"
        :key="option.value"
        type="button"
        class="view-filter"
        :class="{ active: viewFilter === option.value }"
        :disabled="selectionMode"
        @click="viewFilter = option.value"
      >
        {{ option.label }}
      </button>
    </div>
    <div
      v-if="selectionMode"
      class="selection-toolbar"
    >
      <a-checkbox
        :checked="allVisibleSelected"
        :indeterminate="someVisibleSelected && !allVisibleSelected"
        :disabled="selectionDisabled || visibleAssetUuids.length === 0"
        @change="toggleVisibleSelection"
      >
        {{ searchValue.trim() ? t('personal.selectAllMatchingHosts') : t('personal.selectAll') }}
      </a-checkbox>
      <span class="selection-count">{{ t('personal.selectedCount', { count: selectedUuids.length }) }}</span>
      <a-button
        size="small"
        :disabled="selectionDisabled || selectedUuids.length === 0"
        @click="emit('selection-change', [])"
      >
        {{ t('personal.clearSelection') }}
      </a-button>
      <a-button
        size="small"
        danger
        :loading="selectionDisabled"
        :disabled="selectionDisabled || selectedUuids.length === 0"
        @click="emit('batch-delete')"
      >
        <template #icon><DeleteOutlined /></template>
        {{ t('personal.batchDelete') }}
      </a-button>
    </div>
    <template
      v-for="group in filteredAssetGroups"
      :key="group.key"
    >
      <div class="group-title">
        <a-checkbox
          v-if="selectionMode"
          :checked="isGroupSelected(group)"
          :indeterminate="isGroupPartiallySelected(group)"
          :disabled="selectionDisabled || getGroupUuids(group).length === 0"
          :aria-label="group.title"
          @change="toggleGroupSelection(group)"
        />
        <button
          type="button"
          class="group-toggle"
          :aria-expanded="!collapsedGroups.has(group.key)"
          @click="toggleGroupCollapsed(group.key)"
        >
          <RightOutlined
            class="group-caret"
            :class="{ expanded: !collapsedGroups.has(group.key) }"
          />
          <span class="group-name">{{ group.title }}</span>
          <span class="group-count">{{ (group.children || []).length }}</span>
        </button>
      </div>
      <div
        v-if="!collapsedGroups.has(group.key)"
        class="host-cards"
      >
        <assetCard
          v-for="host in group.children"
          :key="host.uuid || host.key"
          :asset="host"
          :selection-mode="selectionMode"
          :selected="!!host.uuid && selectedUuidSet.has(host.uuid)"
          :selection-disabled="selectionDisabled"
          :highlight="searchValue"
          @select="toggleAssetSelection"
          @click="handleAssetClick"
          @double-click="handleAssetDoubleClick"
          @edit="handleAssetEdit"
          @delete="handleAssetDelete"
          @favorite="handleAssetFavorite"
          @context-menu="handleAssetContextMenu"
        />
      </div>
    </template>

    <EmptyState
      v-if="filteredAssetGroups.length === 0"
      :title="isFiltered ? t('common.noSearchResults') : t('personal.noAssets')"
      :description="isFiltered ? undefined : t('personal.emptyAssetsDescription')"
    >
      <template #icon>
        <LaptopOutlined />
      </template>
      <template
        v-if="!isFiltered"
        #default
      >
        <a-button
          type="primary"
          size="small"
          @click="emit('empty-new-asset')"
        >
          <template #icon>
            <PlusOutlined />
          </template>
          {{ t('personal.newHost') }}
        </a-button>
        <a-button
          size="small"
          @click="emit('empty-import-assets')"
        >
          <template #icon>
            <ImportOutlined />
          </template>
          {{ t('personal.import') }}
        </a-button>
      </template>
    </EmptyState>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import { computed, ref } from 'vue'
import { DeleteOutlined, ImportOutlined, LaptopOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons-vue'
import assetCard from './AssetCard.vue'
import i18n from '@/locales'
import type { AssetNode } from '../utils/types'
import { filterAssetGroups, findCardInDirection } from '../utils/assetListView'
import type { AssetViewFilter } from '../utils/assetListView'

const { t } = i18n.global

interface Props {
  assetGroups: AssetNode[]
  searchValue?: string
  selectionMode?: boolean
  selectedUuids?: string[]
  selectionDisabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  searchValue: '',
  selectionMode: false,
  selectedUuids: () => [],
  selectionDisabled: false
})

const emit = defineEmits<{
  'asset-click': [asset: AssetNode]
  'asset-double-click': [asset: AssetNode]
  'asset-edit': [asset: AssetNode]
  'asset-delete': [asset: AssetNode]
  'asset-favorite': [asset: AssetNode]
  'asset-context-menu': [event: MouseEvent, asset: AssetNode]
  'empty-new-asset': []
  'empty-import-assets': []
  'selection-change': [uuids: string[]]
  'batch-delete': []
}>()

const viewFilter = ref<AssetViewFilter>('all')
const viewOptions = computed<Array<{ value: AssetViewFilter; label: string }>>(() => [
  { value: 'all', label: t('common.all') },
  { value: 'favorite', label: t('common.favoriteBar') },
  { value: 'recent', label: t('common.recentConnections') }
])

const isFiltered = computed(() => !!props.searchValue || viewFilter.value !== 'all')

const filteredAssetGroups = computed(() => {
  return filterAssetGroups(props.assetGroups, props.searchValue, viewFilter.value, t('common.recentConnections'))
})

const collapsedGroups = ref(new Set<string>())

const toggleGroupCollapsed = (key: string) => {
  const next = new Set(collapsedGroups.value)
  if (!next.delete(key)) next.add(key)
  collapsedGroups.value = next
}

// Arrow keys move focus between host cards, across group boundaries.
const handleCardNavigation = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement
  if (!event.key.startsWith('Arrow') || !target.classList.contains('asset-card')) return

  const cards = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.asset-card'))
  const positions = cards.map((card) => {
    const { top, left } = card.getBoundingClientRect()
    return { top, left }
  })
  const next = findCardInDirection(positions, cards.indexOf(target), event.key)
  if (next === -1) return
  event.preventDefault()
  cards[next].focus()
}

const selectedUuidSet = computed(() => new Set(props.selectedUuids))

// Only direct children are host configurations; bastion child assets are managed separately.
const getGroupUuids = (group: AssetNode): string[] => {
  return [...new Set((group.children || []).flatMap((asset) => (asset.uuid ? [asset.uuid] : [])))]
}

const visibleAssetUuids = computed(() => [...new Set(filteredAssetGroups.value.flatMap(getGroupUuids))])
const allVisibleSelected = computed(() => {
  return visibleAssetUuids.value.length > 0 && visibleAssetUuids.value.every((uuid) => selectedUuidSet.value.has(uuid))
})
const someVisibleSelected = computed(() => visibleAssetUuids.value.some((uuid) => selectedUuidSet.value.has(uuid)))

const isGroupSelected = (group: AssetNode) => {
  const uuids = getGroupUuids(group)
  return uuids.length > 0 && uuids.every((uuid) => selectedUuidSet.value.has(uuid))
}

const isGroupPartiallySelected = (group: AssetNode) => {
  return !isGroupSelected(group) && getGroupUuids(group).some((uuid) => selectedUuidSet.value.has(uuid))
}

const updateSelection = (uuids: string[], selected: boolean) => {
  if (props.selectionDisabled) return
  const nextSelected = new Set(props.selectedUuids)
  for (const uuid of uuids) {
    if (selected) nextSelected.add(uuid)
    else nextSelected.delete(uuid)
  }
  emit('selection-change', [...nextSelected])
}

const toggleVisibleSelection = () => {
  updateSelection(visibleAssetUuids.value, !allVisibleSelected.value)
}

const toggleGroupSelection = (group: AssetNode) => {
  updateSelection(getGroupUuids(group), !isGroupSelected(group))
}

const toggleAssetSelection = (asset: AssetNode) => {
  if (!asset.uuid) return
  updateSelection([asset.uuid], !selectedUuidSet.value.has(asset.uuid))
}

const handleAssetClick = (asset: AssetNode) => {
  emit('asset-click', asset)
}

const handleAssetDoubleClick = (asset: AssetNode) => {
  emit('asset-double-click', asset)
}

const handleAssetEdit = (asset: AssetNode) => {
  emit('asset-edit', asset)
}

const handleAssetDelete = (asset: AssetNode) => {
  emit('asset-delete', asset)
}

const handleAssetFavorite = (asset: AssetNode) => {
  emit('asset-favorite', asset)
}

const handleAssetContextMenu = (event: MouseEvent, asset: AssetNode) => {
  emit('asset-context-menu', event, asset)
}
</script>

<style lang="less" scoped>
.asset-list-container {
  display: flex;
  flex-direction: column;
  width: 100%;

  :deep(.ant-checkbox-wrapper) {
    color: var(--text-color);
  }

  :deep(.ant-checkbox-inner) {
    background-color: var(--bg-color-secondary);
    border-color: var(--border-color-light);
  }

  :deep(.ant-checkbox-wrapper:not(.ant-checkbox-wrapper-disabled):hover .ant-checkbox-inner),
  :deep(.ant-checkbox-input:focus-visible + .ant-checkbox-inner) {
    border-color: var(--primary-color);
  }

  :deep(.ant-checkbox-checked:not(.ant-checkbox-disabled) .ant-checkbox-inner) {
    background-color: var(--primary-color) !important;
    border-color: var(--primary-color) !important;
  }

  :deep(.ant-checkbox-indeterminate .ant-checkbox-inner::after) {
    background-color: var(--primary-color);
  }

  :deep(.ant-checkbox-wrapper-disabled),
  :deep(.ant-checkbox-wrapper-disabled .ant-checkbox + span) {
    color: var(--text-color-tertiary);
  }

  :deep(.ant-checkbox-disabled .ant-checkbox-inner) {
    background-color: var(--bg-color-tertiary) !important;
    border-color: var(--border-color) !important;
  }

  :deep(.ant-checkbox-disabled.ant-checkbox-checked .ant-checkbox-inner::after) {
    border-color: var(--text-color-tertiary);
  }

  :deep(.ant-checkbox-disabled.ant-checkbox-indeterminate .ant-checkbox-inner::after) {
    background-color: var(--text-color-tertiary);
  }
}

.view-filters {
  display: inline-flex;
  align-self: flex-start;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-md);
  background-color: var(--bg-color-secondary);
}

.view-filter {
  padding: 2px 12px;
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  line-height: 20px;
  color: var(--text-color-secondary);
  background-color: transparent;
  cursor: pointer;
  transition:
    color var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease);

  &:hover:not(:disabled),
  &:focus-visible {
    outline: none;
    color: var(--text-color);
  }

  &.active {
    color: var(--text-color);
    background-color: var(--active-bg-color);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

// Floats over the bottom of the list while hosts are being selected.
.selection-toolbar {
  order: 1;
  position: sticky;
  bottom: 12px;
  z-index: 1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
  padding: 8px 12px;
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-lg);
  background-color: var(--bg-color-secondary);
  box-shadow: var(--shadow-md);

  :deep(.ant-btn) {
    color: var(--text-color);
    background-color: var(--bg-color-secondary);
    border-color: var(--border-color);
    box-shadow: none;
  }

  :deep(.ant-btn:not(:disabled):hover),
  :deep(.ant-btn:not(:disabled):focus-visible) {
    color: var(--primary-color);
    background-color: var(--hover-bg-color);
    border-color: var(--primary-color);
  }

  :deep(.ant-btn-dangerous:not(:disabled)),
  :deep(.ant-btn-dangerous:not(:disabled):hover),
  :deep(.ant-btn-dangerous:not(:disabled):focus-visible) {
    color: var(--error-color, #ff4d4f);
    border-color: var(--error-color, #ff4d4f);
  }

  :deep(.ant-btn:disabled),
  :deep(.ant-btn:disabled:hover) {
    color: var(--text-color-tertiary);
    background-color: var(--bg-color-tertiary);
    border-color: var(--border-color);
  }
}

.selection-count {
  flex: 1;
  color: var(--text-color-secondary);
  font-size: var(--font-size-xs);
}

.group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 8px;
}

.group-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 2px 6px 2px 2px;
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-color-secondary);
  background-color: transparent;
  cursor: pointer;
  transition: color var(--motion-duration-base) var(--motion-ease);

  &:hover,
  &:focus-visible {
    outline: none;
    color: var(--text-color);
  }
}

.group-caret {
  font-size: 10px;
  transition: transform var(--motion-duration-base) var(--motion-ease);

  &.expanded {
    transform: rotate(90deg);
  }
}

.group-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-count {
  font-weight: 400;
  color: var(--text-color-tertiary);
}

.host-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 8px;
  margin-bottom: 8px;
}
</style>
