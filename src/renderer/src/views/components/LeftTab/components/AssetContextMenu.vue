<template>
  <Teleport to="body">
    <div
      v-if="visible"
      ref="contextMenuRef"
      class="context-menu"
      :style="menuStyle"
      @click="handleClose"
    >
      <div
        v-if="!isOrganizationAsset(asset?.asset_type)"
        class="context-menu-item"
        @click.stop="handleConnect"
      >
        <div class="context-menu-icon"><ApiOutlined /></div>
        <div>{{ t('common.connect') }}</div>
        <kbd class="context-menu-shortcut">Enter</kbd>
      </div>

      <div
        class="context-menu-item"
        @click.stop="handleEdit"
      >
        <div class="context-menu-icon"><EditOutlined /></div>
        <div>{{ t('common.edit') }}</div>
      </div>

      <div
        v-if="!isOrganizationAsset(asset?.asset_type)"
        class="context-menu-item"
        @click.stop="handleClone"
      >
        <div class="context-menu-icon"><CopyOutlined /></div>
        <div>{{ t('common.clone') }}</div>
      </div>

      <div
        class="context-menu-item"
        @click.stop="emit('favorite')"
      >
        <div class="context-menu-icon">
          <StarFilled v-if="asset?.favorite" />
          <StarOutlined v-else />
        </div>
        <div>{{ asset?.favorite ? t('personal.removeFromFavorites') : t('personal.addToFavorites') }}</div>
      </div>

      <template v-if="asset?.ip">
        <div class="context-menu-divider"></div>
        <div
          class="context-menu-item"
          @click.stop="emit('copyIp')"
        >
          <div class="context-menu-icon"><CopyOutlined /></div>
          <div>{{ t('personal.copyIp') }}</div>
        </div>
        <div
          v-if="!isOrganizationAsset(asset.asset_type)"
          class="context-menu-item"
          @click.stop="emit('copySshCommand')"
        >
          <div class="context-menu-icon"><CodeOutlined /></div>
          <div>{{ t('personal.copySshCommand') }}</div>
        </div>
      </template>

      <div
        v-if="isOrganizationAsset(asset?.asset_type)"
        class="context-menu-item"
        @click.stop="handleRefresh"
      >
        <div class="context-menu-icon"><ReloadOutlined /></div>
        <div>{{ t('personal.refreshAssets') }}</div>
      </div>

      <div
        v-if="isOrganizationAsset(asset?.asset_type)"
        class="context-menu-item"
        @click.stop="handleManageAssets"
      >
        <div class="context-menu-icon"><DatabaseOutlined /></div>
        <div>{{ t('personal.manageAssets') }}</div>
      </div>

      <div class="context-menu-divider"></div>
      <div
        class="context-menu-item delete"
        @click.stop="handleRemove"
      >
        <div class="context-menu-icon"><DeleteOutlined /></div>
        <div>{{ t('common.remove') }}</div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch, onMounted } from 'vue'
import {
  ApiOutlined,
  CodeOutlined,
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  EditOutlined,
  ReloadOutlined,
  StarFilled,
  StarOutlined
} from '@ant-design/icons-vue'
import i18n from '@/locales'
import type { AssetNode, Position } from '../utils/types'
import { isOrganizationAsset } from '../utils/types'

const { t } = i18n.global

interface Props {
  visible: boolean
  position: Position
  asset: AssetNode | null
}

const props = defineProps<Props>()

const contextMenuRef = ref<HTMLElement | null>(null)

// Init with 0 to prevent false positive overflow detection
const actualMenuSize = ref({ width: 0, height: 0 })

const menuStyle = computed(() => {
  if (!props.visible) return {}

  const { x, y } = props.position
  const { width: menuWidth, height: menuHeight } = actualMenuSize.value
  const padding = 10 // margin

  const windowWidth = window.innerWidth
  const windowHeight = window.innerHeight

  let adjustedX = x
  let adjustedY = y

  // Only apply overflow logic if we have measured the size
  if (menuWidth > 0 && menuHeight > 0) {
    if (x + menuWidth + padding > windowWidth) {
      adjustedX = windowWidth - menuWidth - padding
    }
    if (adjustedX < padding) {
      adjustedX = padding
    }

    if (y + menuHeight + padding > windowHeight) {
      adjustedY = windowHeight - menuHeight - padding
    }
    if (adjustedY < padding) {
      adjustedY = padding
    }
  }

  const isVisible = menuWidth > 0 && menuHeight > 0

  return {
    top: `${adjustedY}px`,
    left: `${adjustedX}px`,
    // Hide until measured to prevent jump
    visibility: isVisible ? 'visible' : 'hidden',
    opacity: isVisible ? 1 : 0
  } as any
})

const emit = defineEmits<{
  close: []
  connect: []
  edit: []
  clone: []
  favorite: []
  copyIp: []
  copySshCommand: []
  refresh: []
  remove: []
  manageAssets: []
}>()

const handleClose = () => {
  emit('close')
}

const handleConnect = () => {
  emit('connect')
}

const handleEdit = () => {
  emit('edit')
}

const handleClone = () => {
  emit('clone')
}

const handleRefresh = () => {
  emit('refresh')
}

const handleRemove = () => {
  emit('remove')
}

const handleManageAssets = () => {
  emit('manageAssets')
}

const updateMenuSize = () => {
  if (contextMenuRef.value) {
    const rect = contextMenuRef.value.getBoundingClientRect()
    actualMenuSize.value = {
      width: rect.width,
      height: rect.height
    }
  }
}

onMounted(() => {
  if (props.visible) {
    nextTick(() => {
      updateMenuSize()
    })
  }
})

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      // Reset size to 0 to ensure clean calculation
      actualMenuSize.value = { width: 0, height: 0 }
      nextTick(() => {
        updateMenuSize()
      })
    }
  },
  { immediate: true }
)
</script>

<style lang="less" scoped>
.context-menu {
  position: fixed;
  z-index: 1000;
  background-color: var(--bg-color);
  border: 1px solid var(--border-color-light);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  min-width: 180px;
  padding: 4px;
}

.context-menu-item {
  display: flex;
  align-items: center;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--text-color);
  transition: background-color var(--motion-duration-base) var(--motion-ease);

  &:hover {
    background-color: var(--hover-bg-color);
  }

  &.delete {
    color: var(--error-color);

    &:hover {
      background-color: color-mix(in srgb, var(--error-color) 15%, transparent);
    }
  }
}

.context-menu-divider {
  height: 1px;
  margin: 4px 0;
  background-color: var(--border-color-light);
}

.context-menu-shortcut {
  margin-left: auto;
  padding-left: 16px;
  font-family: inherit;
  font-size: var(--font-size-xs);
  color: var(--text-color-tertiary);
}

.context-menu-icon {
  margin-right: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
}
</style>
