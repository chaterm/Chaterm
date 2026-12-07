<template>
  <div
    class="card-wrapper"
    data-onboarding-id="asset-card"
  >
    <div
      class="asset-card"
      :class="{ 'asset-card-selected': selected, 'asset-card-selecting': selectionMode }"
      :style="accentStyle"
      tabindex="0"
      @contextmenu.prevent="handleContextMenu"
      @click="handleClick"
      @dblclick="handleDoubleClick"
      @keydown.enter.self.prevent="handleEnter"
    >
      <div class="asset-card-content">
        <a-checkbox
          v-if="selectionMode"
          class="asset-checkbox"
          :checked="selected"
          :disabled="selectionDisabled || !asset.uuid"
          :aria-label="asset.title"
          @click.stop
          @dblclick.stop
          @change="handleSelect"
        />
        <div class="asset-icon">
          <ClusterOutlined v-if="isSwitch(asset.asset_type)" />
          <GatewayOutlined v-else-if="isOrganizationAsset(asset.asset_type)" />
          <LaptopOutlined v-else />
        </div>
        <div class="asset-info">
          <div class="asset-name">
            <span
              class="asset-name-text"
              :title="asset.title"
            >
              <template
                v-for="(segment, index) in titleSegments"
                :key="index"
              >
                <mark
                  v-if="segment.match"
                  class="asset-highlight"
                  >{{ segment.text }}</mark
                >
                <template v-else>{{ segment.text }}</template>
              </template>
            </span>
            <StarFilled
              v-if="asset.favorite"
              class="asset-favorite-mark"
            />
            <span
              v-if="isOrganizationAsset(asset.asset_type)"
              class="asset-tag"
            >
              {{ t('personal.bastionHost') }}
            </span>
          </div>
          <div class="asset-meta">
            <span
              class="asset-connection"
              :title="connection"
            >
              <template
                v-for="(segment, index) in connectionSegments"
                :key="index"
              >
                <mark
                  v-if="segment.match"
                  class="asset-highlight"
                  >{{ segment.text }}</mark
                >
                <template v-else>{{ segment.text }}</template>
              </template>
            </span>
            <span
              v-if="lastConnectedText"
              class="asset-last-connected"
            >
              {{ lastConnectedText }}
            </span>
          </div>
        </div>
        <div
          v-if="!selectionMode"
          class="action-buttons"
        >
          <button
            v-if="!isOrganizationAsset(asset.asset_type)"
            type="button"
            class="action-button connect-button"
            :title="t('common.connect')"
            @click.stop="handleConnect"
            @dblclick.stop
          >
            <ApiOutlined />
          </button>
          <button
            v-if="asset.uuid"
            type="button"
            class="action-button favorite-button"
            :class="{ active: asset.favorite }"
            :title="asset.favorite ? t('personal.removeFromFavorites') : t('personal.addToFavorites')"
            @click.stop="handleFavorite"
            @dblclick.stop
          >
            <StarFilled v-if="asset.favorite" />
            <StarOutlined v-else />
          </button>
          <button
            type="button"
            class="action-button edit-button"
            :title="t('common.edit')"
            @click.stop="handleEdit"
            @dblclick.stop
          >
            <EditOutlined />
          </button>
          <button
            v-if="asset.asset_type !== 'organization'"
            type="button"
            class="action-button delete-button"
            :title="t('common.remove')"
            @click.stop="handleDelete"
            @dblclick.stop
          >
            <DeleteOutlined />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  ApiOutlined,
  ClusterOutlined,
  DeleteOutlined,
  EditOutlined,
  GatewayOutlined,
  LaptopOutlined,
  StarFilled,
  StarOutlined
} from '@ant-design/icons-vue'
import i18n from '@/locales'
import { getAssetColorTagColor } from '../../../../../../shared/assetColorTag'
import type { AssetNode } from '../utils/types'
import { isSwitch, isOrganizationAsset } from '../utils/types'
import { formatConnection, formatRelativeTime, splitHighlight } from '../utils/assetListView'

const { t } = i18n.global

interface Props {
  asset: AssetNode
  selectionMode?: boolean
  selected?: boolean
  selectionDisabled?: boolean
  highlight?: string
}

const props = withDefaults(defineProps<Props>(), {
  selectionMode: false,
  selected: false,
  selectionDisabled: false,
  highlight: ''
})

const emit = defineEmits<{
  click: [asset: AssetNode]
  'double-click': [asset: AssetNode]
  edit: [asset: AssetNode]
  delete: [asset: AssetNode]
  favorite: [asset: AssetNode]
  'context-menu': [event: MouseEvent, asset: AssetNode]
  select: [asset: AssetNode]
}>()

// Fall back to the protocol name for hosts that have neither an address nor a user.
const connection = computed(() => formatConnection(props.asset) || t('personal.hostType'))
const titleSegments = computed(() => splitHighlight(props.asset.title, props.highlight))
const connectionSegments = computed(() => splitHighlight(connection.value, props.highlight))
const lastConnectedText = computed(() => formatRelativeTime(props.asset.lastConnected, i18n.global.locale.value))

// The icon tile takes the host's color tag, so tagged hosts stand out in the grid.
const accentStyle = computed(() => {
  const color = getAssetColorTagColor(props.asset.colorTag)
  return color ? { '--asset-accent': color } : undefined
})

const handleSelect = () => {
  if (props.selectionMode && !props.selectionDisabled && props.asset.uuid) {
    emit('select', props.asset)
  }
}

const handleClick = () => {
  if (props.selectionMode) {
    handleSelect()
    return
  }
  emit('click', props.asset)
}

const handleDoubleClick = () => {
  if (props.selectionMode) return
  emit('double-click', props.asset)
}

// Enter on a focused card does what the mouse's primary action does: connect, or toggle in selection mode.
const handleEnter = () => {
  if (props.selectionMode) {
    handleSelect()
    return
  }
  emit('double-click', props.asset)
}

const handleConnect = () => {
  emit('double-click', props.asset)
}

const handleFavorite = () => {
  emit('favorite', props.asset)
}

const handleEdit = () => {
  emit('edit', props.asset)
}

const handleDelete = () => {
  emit('delete', props.asset)
}

const handleContextMenu = (event: MouseEvent) => {
  event.preventDefault()
  if (props.selectionMode) return
  emit('context-menu', event, props.asset)
}
</script>

<style lang="less" scoped>
.card-wrapper {
  min-width: 0;
}

.asset-card {
  --asset-accent: var(--primary-color);
  position: relative;
  padding: 8px 12px;
  background-color: var(--bg-color-card);
  border: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  border-radius: var(--radius-md);
  overflow: hidden;
  cursor: pointer;
  outline: none;
  transition:
    background-color var(--motion-duration-base) var(--motion-ease),
    border-color var(--motion-duration-base) var(--motion-ease);

  &:hover {
    background-color: var(--hover-bg-color);
    border-color: color-mix(in srgb, var(--primary-color) 45%, transparent);
  }

  &:focus,
  &:focus-within {
    border-color: var(--primary-color);
  }
}

.asset-card-selected {
  border-color: var(--primary-color);
  background-color: var(--active-bg-color);
}

.asset-checkbox {
  margin-right: 12px;
}

.asset-card-content {
  display: flex;
  align-items: center;
  min-height: 40px;
}

.asset-icon {
  width: 32px;
  height: 32px;
  min-width: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
  border-radius: var(--radius-md);
  color: var(--asset-accent);
  background-color: color-mix(in srgb, var(--asset-accent) 14%, transparent);
  font-size: 18px;
}

.asset-info {
  flex: 1;
  min-width: 0;
}

.asset-name {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--text-color);
}

.asset-name-text,
.asset-connection {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.asset-favorite-mark {
  flex-shrink: 0;
  font-size: var(--font-size-xs);
  color: var(--warning-color);
}

.asset-tag {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  font-weight: 400;
  line-height: 16px;
  color: var(--primary-color);
  background-color: color-mix(in srgb, var(--primary-color) 14%, transparent);
}

.asset-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color-tertiary);
}

.asset-connection {
  flex: 1;
  font-family: ui-monospace, 'SF Mono', Menlo, Monaco, Consolas, monospace;
}

.asset-last-connected {
  flex-shrink: 0;
  white-space: nowrap;
}

.asset-highlight {
  padding: 0;
  border-radius: 2px;
  color: var(--text-color);
  background-color: color-mix(in srgb, var(--warning-color) 35%, transparent);
}

// The actions take layout space only while shown, so long names are not truncated for buttons nobody sees.
.action-buttons {
  display: none;
  align-items: center;
  gap: 2px;
  margin-left: 8px;
  flex-shrink: 0;
}

.asset-card:hover,
.asset-card:focus-within {
  .action-buttons {
    display: flex;
  }

  .asset-last-connected {
    display: none;
  }
}

.action-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-color-tertiary);
  font-size: var(--font-size-md);
  cursor: pointer;
  background-color: transparent;
  transition:
    color var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease);

  &:hover,
  &:focus-visible {
    outline: none;
    background-color: var(--hover-bg-color);
    color: var(--primary-color);
  }

  &:active {
    transform: scale(0.95);
  }
}

.favorite-button.active,
.favorite-button:hover {
  color: var(--warning-color);
}

.delete-button:hover,
.delete-button:focus-visible {
  color: var(--error-color);
  background-color: color-mix(in srgb, var(--error-color) 15%, transparent);
}
</style>
