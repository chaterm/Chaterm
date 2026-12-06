<template>
  <div class="files_panel">
    <div class="panel_header">
      <span class="panel_title">{{ t('files.files') }}</span>
    </div>
    <div class="term_host_list">
      <div class="term_host_header">
        <div class="workspace-tabs-container">
          <a-tabs
            v-model:active-key="company"
            type="card"
            size="small"
            class="workspace-tabs"
            @change="handleTabChange"
          >
            <a-tab-pane
              v-for="item in workspaceData"
              :key="item.key"
              :tab="t(item.label)"
            />
          </a-tabs>
        </div>

        <div style="width: 100%; margin-top: 4px">
          <div class="manage">
            <a-input
              ref="searchInputRef"
              v-model:value="searchValue"
              class="transparent-Input"
              :placeholder="t('common.search')"
              allow-clear
              @input="onSearchInput"
            >
              <template #suffix>
                <search-outlined />
              </template>
            </a-input>
            <a-tooltip
              :title="showIpMode ? t('personal.showHostname') : t('personal.showIp')"
              placement="top"
            >
              <a-button
                type="primary"
                size="small"
                class="workspace-button"
                @click="toggleDisplayMode"
              >
                <swap-outlined />
              </a-button>
            </a-tooltip>
          </div>

          <div class="tree-container">
            <div v-show="company === 'personal_user_id'">
              <a-tree
                v-model:selected-keys="selectedKeys"
                v-model:expanded-keys="expandedKeys"
                :tree-data="assetTreeData"
                :field-names="{ children: 'children', title: 'title', key: 'key' }"
                class="dark-tree"
                @select="handleSelect"
                @expand="onTreeExpand"
              >
                <template #title="{ title, dataRef }">
                  <div class="custom-tree-node">
                    <span
                      v-if="!isSecondLevel(dataRef)"
                      class="title-with-icon"
                      @click="handleFolderRowClick($event, dataRef)"
                    >
                      <span
                        v-if="editingNode !== dataRef.key"
                        class="folder-title"
                      >
                        <span class="folder-title-text">{{ title }}</span>
                        <span
                          v-if="!isSecondLevel(dataRef) && getOriginalChildrenCount(dataRef) > 0"
                          class="child-count"
                        >
                          {{ getOriginalChildrenCount(dataRef) }}
                        </span>
                      </span>
                    </span>
                    <span
                      v-else-if="editingNode !== dataRef.key && commentNode !== dataRef.key"
                      class="title-with-icon"
                      draggable="true"
                      :class="{ selected: selectedKeys.includes(dataRef.key) }"
                      @dragstart="onAssetDragStart($event, dataRef)"
                      @dragend="onAssetDragEnd"
                      @click="handleClick(dataRef)"
                      @dblclick="handleDblClick(dataRef)"
                      @contextmenu="handleContextMenu($event, dataRef)"
                    >
                      <folder-outlined class="computer-icon" />
                      <span class="hostname-text">{{ getDisplayText(dataRef, title) }}</span>

                      <div
                        v-if="commentNode === dataRef.key"
                        class="comment-edit-container"
                      >
                        <a-input
                          v-model:value="editingComment"
                          :placeholder="t('personal.commentPlaceholder')"
                          size="small"
                          @keyup.enter="saveComment(dataRef)"
                          @keyup.esc="cancelComment"
                        />
                        <CheckOutlined
                          class="confirm-icon"
                          @click="saveComment(dataRef)"
                        />
                        <CloseOutlined
                          class="cancel-icon"
                          @click="cancelComment"
                        />
                      </div>
                      <span
                        v-if="dataRef.comment && editingNode !== dataRef.key && commentNode !== dataRef.key"
                        class="comment-text"
                        :title="dataRef.comment"
                      >
                        ({{ dataRef.comment }})
                      </span>
                    </span>
                  </div>
                </template>
              </a-tree>
            </div>
            <div v-show="company !== 'personal_user_id'">
              <a-tree
                v-model:selected-keys="selectedKeys"
                v-model:expanded-keys="expandedKeys"
                :tree-data="enterpriseData"
                :field-names="{ children: 'children', title: 'title', key: 'key' }"
                class="dark-tree"
                @select="handleSelect"
                @expand="onTreeExpand"
              >
                <template #title="{ title, dataRef }">
                  <div class="custom-tree-node">
                    <span
                      v-if="!isSecondLevel(dataRef)"
                      class="title-with-icon"
                      @click="handleFolderRowClick($event, dataRef)"
                      @contextmenu="handleContextMenu($event, dataRef)"
                    >
                      <span
                        v-if="editingNode !== dataRef.key"
                        class="folder-title"
                      >
                        <span class="folder-title-text">{{ title }}</span>
                        <span
                          v-if="!isSecondLevel(dataRef) && getOriginalChildrenCount(dataRef) > 0"
                          class="child-count"
                        >
                          {{ getOriginalChildrenCount(dataRef) }}
                        </span>
                      </span>
                    </span>
                    <span
                      v-else-if="editingNode !== dataRef.key && commentNode !== dataRef.key"
                      class="title-with-icon"
                      draggable="true"
                      :class="{ selected: selectedKeys.includes(dataRef.key) }"
                      @dragstart="onAssetDragStart($event, dataRef)"
                      @dragend="onAssetDragEnd"
                      @click="handleClick(dataRef)"
                      @dblclick="handleDblClick(dataRef)"
                      @contextmenu="handleContextMenu($event, dataRef)"
                    >
                      <folder-outlined class="computer-icon" />
                      <span class="hostname-text">{{ getDisplayText(dataRef, title) }}</span>
                      <span
                        v-if="dataRef.comment"
                        class="comment-text"
                        :title="dataRef.comment"
                      >
                        ({{ dataRef.comment }})
                      </span>
                    </span>
                    <!-- Comment edit input -->
                    <span
                      v-else-if="commentNode === dataRef.key"
                      class="title-with-icon"
                    >
                      <folder-outlined class="computer-icon" />
                      <span class="hostname-text">{{ getDisplayText(dataRef, title) }}</span>
                      <div class="comment-edit-container">
                        <a-input
                          v-model:value="editingComment"
                          :placeholder="t('personal.commentPlaceholder')"
                          size="small"
                          @keyup.enter="saveComment(dataRef)"
                          @keyup.esc="cancelComment"
                        />
                        <CheckOutlined
                          class="confirm-icon"
                          @click="saveComment(dataRef)"
                        />
                        <CloseOutlined
                          class="cancel-icon"
                          @click="cancelComment"
                        />
                      </div>
                    </span>
                    <div
                      v-if="
                        !isSecondLevel(dataRef) &&
                        !dataRef.key.startsWith('common_') &&
                        editingNode !== dataRef.key &&
                        company !== 'personal_user_id' &&
                        dataRef.title !== t('common.favoriteBar') &&
                        dataRef.asset_type !== 'custom_folder'
                      "
                      class="refresh-icon"
                    >
                      <a-tooltip :title="$t('common.refresh')">
                        <a-button
                          type="primary"
                          size="small"
                          ghost
                          class="refresh-button"
                          :loading="refreshingNode === dataRef.key"
                          @click="handleRefresh(dataRef)"
                        >
                          <template #icon>
                            <RedoOutlined />
                          </template>
                        </a-button>
                      </a-tooltip>
                    </div>
                  </div>
                </template>
              </a-tree>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Create folder modal -->
  <Modal
    v-model:open="showCreateFolderModal"
    :title="t('personal.createFolder')"
    @ok="handleCreateFolder"
    @cancel="showCreateFolderModal = false"
  >
    <div style="margin-bottom: 16px">
      <label>{{ t('personal.folderName') }} *</label>
      <Input
        v-model:value="createFolderForm.name"
        :placeholder="t('personal.pleaseInputFolderName')"
        style="margin-top: 8px"
      />
    </div>
    <div>
      <label>{{ t('personal.folderDescription') }}</label>
      <Input.TextArea
        v-model:value="createFolderForm.description"
        :placeholder="t('personal.pleaseInputFolderDescription')"
        :rows="3"
        style="margin-top: 8px"
      />
    </div>
  </Modal>

  <Modal
    v-model:open="showEditFolderModal"
    :title="t('personal.editFolder')"
    @ok="handleUpdateFolder"
    @cancel="showEditFolderModal = false"
  >
    <div style="margin-bottom: 16px">
      <label>{{ t('personal.folderName') }} *</label>
      <Input
        v-model:value="editFolderForm.name"
        :placeholder="t('personal.pleaseInputFolderName')"
        style="margin-top: 8px"
      />
    </div>
    <div>
      <label>{{ t('personal.folderDescription') }}</label>
      <Input.TextArea
        v-model:value="editFolderForm.description"
        :placeholder="t('personal.pleaseInputFolderDescription')"
        :rows="3"
        style="margin-top: 8px"
      />
    </div>
  </Modal>

  <Modal
    v-model:open="showMoveToFolderModal"
    :title="t('personal.moveToFolder')"
    :footer="null"
    @cancel="showMoveToFolderModal = false"
  >
    <div
      v-if="customFolders.length === 0"
      style="text-align: center; padding: 20px"
    >
      <p>{{ t('personal.noFolders') }}</p>
      <Button
        type="primary"
        @click="handleCreateFolderFromMoveModal"
      >
        {{ t('personal.createFolder') }}
      </Button>
    </div>
    <div v-else>
      <p style="margin-bottom: 16px">{{ t('personal.selectFolder') }}:</p>
      <div style="max-height: 300px; overflow-y: auto">
        <div
          v-for="folder in customFolders"
          :key="folder.uuid"
          class="move-folder-item"
          @click="handleMoveAssetToFolder(folder.uuid)"
        >
          <div class="move-folder-item__name">{{ folder.name }}</div>
          <div
            v-if="folder.description"
            class="move-folder-item__desc"
          >
            {{ folder.description }}
          </div>
        </div>
      </div>
    </div>
  </Modal>

  <!-- Right-click menu -->
  <div
    v-if="contextMenuVisible && contextMenuData"
    class="context-menu"
    :style="contextMenuStyle"
    @click.stop
  >
    <div
      v-if="contextMenuData.favorite !== undefined"
      class="context-menu-item"
      @click="handleContextMenuAction('favorite')"
    >
      <star-filled
        v-if="contextMenuData.favorite"
        class="menu-icon"
      />
      <star-outlined
        v-else
        class="menu-icon"
      />
      {{ contextMenuData.favorite ? t('personal.removeFromFavorites') : t('personal.addToFavorites') }}
    </div>
    <div
      v-if="isOrganizationAsset(contextMenuData.asset_type) && !contextMenuData.key.startsWith('common_')"
      class="context-menu-item"
      @click="handleContextMenuAction('comment')"
    >
      <EditOutlined class="menu-icon" />
      {{ contextMenuData.comment ? t('personal.editComment') : t('personal.addComment') }}
    </div>
    <div
      v-if="
        isOrganizationAsset(contextMenuData.asset_type) && !contextMenuData.key.startsWith('common_') && !contextMenuData.key.startsWith('folder_')
      "
      class="context-menu-item"
      @click="handleContextMenuAction('move')"
    >
      <FolderOutlined class="menu-icon" />
      {{ t('personal.moveToFolder') }}
    </div>
    <div
      v-if="isOrganizationAsset(contextMenuData.asset_type) && contextMenuData.key.startsWith('folder_') && contextMenuData.folderUuid"
      class="context-menu-item"
      @click="handleContextMenuAction('remove')"
    >
      <DeleteOutlined class="menu-icon" />
      {{ t('personal.removeFromFolder') }}
    </div>
    <div
      v-if="contextMenuData.asset_type === 'custom_folder' && !contextMenuData.key.startsWith('common_')"
      class="context-menu-item"
      @click="handleContextMenuAction('editFolder')"
    >
      <EditOutlined class="menu-icon" />
      {{ t('personal.editFolder') }}
    </div>
    <div
      v-if="contextMenuData.asset_type === 'custom_folder' && !contextMenuData.key.startsWith('common_')"
      class="context-menu-item"
      @click="handleContextMenuAction('deleteFolder')"
    >
      <DeleteOutlined class="menu-icon" />
      {{ t('personal.deleteFolder') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { deepClone } from '@/utils/util'
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import {
  StarFilled,
  StarOutlined,
  SearchOutlined,
  RedoOutlined,
  EditOutlined,
  CheckOutlined,
  CloseOutlined,
  FolderOutlined,
  DeleteOutlined,
  SwapOutlined
} from '@ant-design/icons-vue'
import eventBus from '@/utils/eventBus'
import { refreshOrganizationAssetFromWorkspace } from '../LeftTab/components/refreshOrganizationAssets'
import { isOrganizationAsset } from '../LeftTab/utils/types'
import { userConfigStore } from '@/services/userConfigStoreService'
import { message, Modal, Input, Button } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
const api = (window as any).api
const { t: $t } = useI18n()
const { t } = useI18n()
const emit = defineEmits(['currentClickServer', 'change-company', 'open-user-tab', 'files-open-sftp-by-asset-node'])
const logger = createRendererLogger('files')

const company = ref('personal_user_id')
const selectedKeys = ref<string[]>([])
const expandedKeys = ref<string[]>([])
const searchValue = ref('')
const searchInputRef = ref()
const editingNode = ref(null)
const editingTitle = ref('')
const refreshingNode = ref(null)
const editingComment = ref('')
const commentNode = ref(null)
const showCreateFolderModal = ref(false)
const showEditFolderModal = ref(false)
const showMoveToFolderModal = ref(false)
const createFolderForm = ref({
  name: '',
  description: ''
})
const editFolderForm = ref({
  uuid: '',
  name: '',
  description: ''
})
const customFolders = ref<any[]>([])
const selectedAssetForMove = ref<any>(null)
const contextMenuVisible = ref(false)
const contextMenuData = ref<any>(null)
const contextMenuStyle = ref({})
const showIpMode = ref(false)

interface WorkspaceItem {
  key: string
  label: string
  type: string
}
const workspaceData = ref<WorkspaceItem[]>([
  {
    key: 'personal_user_id',
    label: 'personal.personal',
    type: 'personal'
  },
  {
    key: 'remote',
    label: 'personal.enterprise',
    type: 'organization'
  }
])

interface AssetNode {
  key: string
  title: string
  favorite?: boolean
  children?: AssetNode[]
  [key: string]: any
}
const originalTreeData = ref<AssetNode[]>([])
const assetTreeData = ref<AssetNode[]>([])
const enterpriseData = ref<AssetNode[]>([])
interface MachineOption {
  value: any
  label: string
}

const machines = ref<MachineOption | null>(null)

const companyChange = (item) => {
  company.value = item.key
  // Reset tree-related state
  selectedKeys.value = []
  searchValue.value = ''
  editingNode.value = null
  editingTitle.value = ''
  // Close context menu when changing workspace
  contextMenuVisible.value = false
  contextMenuData.value = null
  // expandedKeys is intentionally left to the loader: clearing it here would
  // collapse the incoming tree and then expand it again, which plays the
  // expand animation on every tab switch.
  if (isPersonalWorkspace.value) {
    getLocalAssetMenu()
  } else {
    loadCustomFolders()
    getUserAssetMenu()
  }
}

// Handle expand/collapse state changes and save to user config
const handleExpandChange = async (expandedKeys: any[]) => {
  try {
    const currentConfig = await userConfigStore.getConfig()
    await userConfigStore.saveConfig({
      ...currentConfig,
      workspaceExpandedKeys: expandedKeys.map((key) => String(key))
    })
  } catch (error) {
    logger.error('Failed to save workspace expanded keys', { error: error })
  }
}

// Wrapper function for Ant Design Vue tree expand event
const onTreeExpand = async (expandedKeys: any[]) => {
  await handleExpandChange(expandedKeys)
}

// Load saved expand state from user config
const loadSavedExpandState = async () => {
  try {
    const config = await userConfigStore.getConfig()
    // Always assign, including the empty case: expandedKeys is now only written
    // here, so a missing saved value has to clear the previous state explicitly.
    expandedKeys.value = config.workspaceExpandedKeys ? config.workspaceExpandedKeys.map((key) => String(key)) : []
    // Load display mode preference
    if (config.workspaceShowIpMode !== undefined) {
      showIpMode.value = config.workspaceShowIpMode
    }
  } catch (error) {
    logger.error('Failed to load saved expand state', { error: error })
  }
}

const handleTabChange = (activeKey: string | number) => {
  // Close context menu when switching tabs
  contextMenuVisible.value = false
  contextMenuData.value = null

  const item = workspaceData.value.find((item) => item.key === activeKey)
  if (item) {
    companyChange(item)
  }
}

const isPersonalWorkspace = computed(() => {
  const currentWorkspace = workspaceData.value.find((item) => item.key === company.value)
  return currentWorkspace?.type === 'personal'
})
const handleFavoriteClick = (dataRef: any) => {
  // Check if necessary fields exist
  if (!dataRef) {
    logger.error('dataRef is empty')
    return
  }

  if (dataRef.favorite === undefined) {
    logger.error('dataRef.favorite is undefined')
    return
  }

  toggleFavorite(dataRef)
}
const getLocalAssetMenu = () => {
  api
    .getLocalAssetRoute({ searchType: 'tree', params: ['person'] })
    .then(async (res) => {
      if (res && res.data) {
        const data = res.data.routers || []
        originalTreeData.value = deepClone(data) as AssetNode[]
        // Resolve the saved expand state before the tree data lands, so the tree
        // renders already expanded instead of expanding after the fact.
        await expandDefaultNodes()
        assetTreeData.value = deepClone(data) as AssetNode[]
        const localShell = await api.getShellsLocal()
        const isExist = assetTreeData.value.some((node) => node.key === 'localTerm')
        if (!isExist && localShell) {
          assetTreeData.value.push(localShell)
        }
      }
    })
    .catch((err) => logger.error('Error get local asset menu', { error: err }))
}

const getUserAssetMenu = () => {
  api
    .getLocalAssetRoute({ searchType: 'tree', params: ['organization'] })
    .then(async (res) => {
      if (res && res.data) {
        const data = res.data.routers || []
        originalTreeData.value = deepClone(data) as AssetNode[]
        // Resolve the saved expand state before the tree data lands, so the tree
        // renders already expanded instead of expanding after the fact.
        await expandDefaultNodes()
        enterpriseData.value = deepClone(data) as AssetNode[]
      }
    })
    .catch((err) => logger.error('Error get user asset menu', { error: err }))
}

const expandDefaultNodes = async () => {
  // Load saved expand state instead of expanding all nodes
  await loadSavedExpandState()
}

const filterTreeNodes = (inputValue: string): AssetNode[] => {
  if (!inputValue.trim()) return deepClone(originalTreeData.value) as AssetNode[]

  const lowerCaseInput = inputValue.toLowerCase()

  const filterNodes = (nodes: AssetNode[]): AssetNode[] => {
    return nodes
      .map((node) => {
        const titleMatch = node.title.toLowerCase().includes(lowerCaseInput)
        const ipMatch = node.ip && node.ip.toLowerCase().includes(lowerCaseInput)
        const commentMatch = node.comment && node.comment.toLowerCase().includes(lowerCaseInput)

        if (titleMatch || ipMatch || commentMatch) {
          return { ...node }
        }

        if (node.children) {
          const filteredChildren = filterNodes(node.children)
          if (filteredChildren.length > 0) {
            return {
              ...node,
              children: filteredChildren
            }
          }
        }

        return null
      })
      .filter(Boolean) as AssetNode[]
  }

  return filterNodes(deepClone(originalTreeData.value) as AssetNode[])
}

const onSearchInput = () => {
  // Close context menu when searching
  contextMenuVisible.value = false
  contextMenuData.value = null

  if (isPersonalWorkspace.value) {
    assetTreeData.value = filterTreeNodes(searchValue.value)
    expandedKeys.value = getAllKeys(assetTreeData.value)
  } else {
    enterpriseData.value = filterTreeNodes(searchValue.value)
    expandedKeys.value = getAllKeys(enterpriseData.value)
  }
}

const focusSearchInput = async () => {
  let retries = 0
  const maxRetries = 10

  const tryFocus = async () => {
    await nextTick()
    let inputElement: HTMLInputElement | null = null
    if (searchInputRef.value) {
      inputElement =
        (searchInputRef.value.$el?.querySelector('input') as HTMLInputElement) ||
        (searchInputRef.value.input as HTMLInputElement) ||
        (searchInputRef.value.$el?.querySelector('.ant-input') as HTMLInputElement) ||
        null
    }

    if (inputElement && inputElement.offsetParent !== null) {
      inputElement.focus()
      inputElement.select()
      return true
    }

    return false
  }

  const attemptFocus = async () => {
    const success = await tryFocus()
    if (!success && retries < maxRetries) {
      retries++
      setTimeout(attemptFocus, 50 * retries)
    }
  }

  await attemptFocus()
}

const getAllKeys = (nodes: AssetNode[]): string[] => {
  const keys: string[] = []
  const traverse = (items: AssetNode[]) => {
    if (!items) return
    items.forEach((item) => {
      keys.push(item.key)
      if (item.children) {
        traverse(item.children)
      }
    })
  }
  traverse(nodes)
  return keys
}

const handleSelect = (_, { selected, selectedNodes }) => {
  if (selected && selectedNodes.length > 0) {
    machines.value = {
      value: selectedNodes[0].key,
      label: selectedNodes[0].title
    }
  } else {
    machines.value = null
  }
}

const isSecondLevel = (node) => {
  return node && node.children === undefined
}

const getOriginalChildrenCount = (dataRef: any): number => {
  if (!dataRef || !dataRef.key) return 0

  // Find corresponding node in original data
  const findNodeInOriginal = (nodes: AssetNode[], targetKey: string): AssetNode | null => {
    if (!nodes) return null

    for (const node of nodes) {
      if (node.key === targetKey) {
        return node
      }
      if (node.children) {
        const found = findNodeInOriginal(node.children, targetKey)
        if (found) return found
      }
    }
    return null
  }

  const originalNode = findNodeInOriginal(originalTreeData.value, dataRef.key)
  return originalNode?.children?.length || 0
}

const toggleFavorite = (dataRef: any): void => {
  if (isPersonalWorkspace.value) {
    api
      .updateLocalAsseFavorite({ uuid: dataRef.uuid, status: dataRef.favorite ? 2 : 1 })
      .then((res) => {
        if (res.data.message === 'success') {
          dataRef.favorite = !dataRef.favorite
          getLocalAssetMenu()
        }
      })
      .catch((err) => logger.error(t('common.personalAssetFavoriteError'), { error: err }))
  } else {
    if (isOrganizationAsset(dataRef.asset_type) && !dataRef.organizationId) {
      api
        .updateLocalAsseFavorite({ uuid: dataRef.uuid, status: dataRef.favorite ? 2 : 1 })
        .then((res) => {
          if (res.data.message === 'success') {
            dataRef.favorite = !dataRef.favorite
            getUserAssetMenu()
          }
        })
        .catch((err) => logger.error(t('common.organizationAssetFavoriteError'), { error: err }))
    } else {
      if (!api.updateOrganizationAssetFavorite) {
        logger.error(t('common.updateOrganizationAssetFavoriteMethodNotFound'))
        return
      }

      api
        .updateOrganizationAssetFavorite({
          organizationUuid: dataRef.organizationId,
          host: dataRef.ip,
          status: dataRef.favorite ? 2 : 1
        })
        .then((res) => {
          if (res && res.data && res.data.message === 'success') {
            dataRef.favorite = !dataRef.favorite
            getUserAssetMenu()
          } else {
            logger.error(t('common.favoriteStatusUpdateFailed'))
          }
        })
        .catch((err) => {
          logger.error(t('common.updateOrganizationAssetFavoriteError'), { error: err })
        })
    }
  }
}

const clickServer = (item) => {
  emit('currentClickServer', item)
}

const toggleDisplayMode = async () => {
  showIpMode.value = !showIpMode.value
  // Save preference to user config
  try {
    const currentConfig = await userConfigStore.getConfig()
    await userConfigStore.saveConfig({
      ...currentConfig,
      workspaceShowIpMode: showIpMode.value
    })
  } catch (error) {
    logger.error('Failed to save display mode preference:', { error: error })
  }
}

const getDisplayText = (dataRef: any, title: string): string => {
  if (showIpMode.value && dataRef.ip) {
    return dataRef.ip
  }
  return title
}

const FILES_DRAG_MIME = 'application/x-asset-sftp'

const toSftpDragPayload = (dataRef: any) => {
  return {
    uuid: dataRef?.uuid,
    ip: dataRef?.ip,
    title: dataRef?.title,
    hostname: dataRef?.hostname,
    host: dataRef?.host,
    port: dataRef?.port,
    username: dataRef?.username,
    organizationId: dataRef?.organizationId,
    sshType: dataRef?.sshType,
    asset_type: dataRef?.asset_type,
    proxyCommand: dataRef?.proxyCommand || ''
  }
}

const emitOpenSftpInFiles = (dataRef: any, side: 'left' | 'right' | 'auto' = 'auto', source: 'click' | 'drag' = 'click') => {
  const payload = toSftpDragPayload(dataRef)
  if (!payload?.uuid) return
  eventBus.emit('files-open-sftp-by-asset-node', { node: payload, side, source })
  eventBus.emit('open-user-tab', 'files')
}

let clickTimer: any = null
const handleClick = (dataRef: any) => {
  if (clickTimer) clearTimeout(clickTimer)
  clickTimer = setTimeout(() => {
    emitOpenSftpInFiles(dataRef, 'auto', 'click')
    clickTimer = null
  }, 250)
}
const handleDblClick = (dataRef: any) => {
  if (clickTimer) {
    clearTimeout(clickTimer)
    clickTimer = null
  }
  clickServer(dataRef)
}

const onAssetDragStart = (e: DragEvent, dataRef: any) => {
  const payload = toSftpDragPayload(dataRef)
  if (!payload?.uuid) return
  try {
    e.dataTransfer?.setData(FILES_DRAG_MIME, JSON.stringify(payload))
    e.dataTransfer?.setData('text/plain', payload.title || payload.ip || '')
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'
  } catch (err) {
    logger.error('dragstart setData failed', { error: err })
  }
}

const onAssetDragEnd = (_e: DragEvent) => {
  // noop
}

const handleRefresh = async (dataRef: any) => {
  refreshingNode.value = dataRef.key

  try {
    await refreshOrganizationAssetFromWorkspace(dataRef, () => {
      getUserAssetMenu()
    })
  } catch (error) {
    logger.error('Error refresh', { error: error })
    getUserAssetMenu()
  } finally {
    setTimeout(() => {
      refreshingNode.value = null
    }, 800)
  }
}

const handleCommentClick = (dataRef: any) => {
  commentNode.value = dataRef.key
  editingComment.value = dataRef.comment || ''
}

const saveComment = async (dataRef: any) => {
  try {
    if (!api.updateOrganizationAssetComment) {
      return
    }

    const result = await api.updateOrganizationAssetComment({
      organizationUuid: dataRef.organizationId,
      host: dataRef.ip,
      comment: editingComment.value
    })

    if (result && result.data && result.data.message === 'success') {
      dataRef.comment = editingComment.value
      commentNode.value = null
      editingComment.value = ''
      // Refresh menu to show updates
      getUserAssetMenu()
    } else {
      logger.error('Comment save failed')
    }
  } catch (error) {
    logger.error('Save comment error', { error: error })
  }
}

const cancelComment = () => {
  commentNode.value = null
  editingComment.value = ''
}

const loadCustomFolders = async () => {
  try {
    const result = await api.getCustomFolders()
    if (result && result.data && result.data.message === 'success') {
      customFolders.value = result.data.folders || []
    }
  } catch (error) {
    logger.error('Failed to load custom folders', { error: error })
  }
}

const handleCreateFolder = async () => {
  try {
    if (!createFolderForm.value.name.trim()) {
      message.error(t('personal.pleaseInputFolderName'))
      return
    }

    const result = await api.createCustomFolder({
      name: createFolderForm.value.name.trim(),
      description: createFolderForm.value.description.trim()
    })

    if (result && result.data && result.data.message === 'success') {
      message.success(t('personal.folderCreated'))
      showCreateFolderModal.value = false
      createFolderForm.value = { name: '', description: '' }
      await loadCustomFolders()
      getUserAssetMenu()
    } else {
      message.error(t('personal.folderCreateFailed'))
    }
  } catch (error) {
    logger.error('Failed to create folder', { error: error })
    message.error(t('personal.folderCreateFailed'))
  }
}

const handleEditFolder = (dataRef: any) => {
  editFolderForm.value = {
    uuid: dataRef.folderUuid,
    name: dataRef.title,
    description: dataRef.description || ''
  }
  showEditFolderModal.value = true
}

const handleUpdateFolder = async () => {
  try {
    if (!editFolderForm.value.name.trim()) {
      message.error(t('personal.pleaseInputFolderName'))
      return
    }

    const result = await api.updateCustomFolder({
      folderUuid: editFolderForm.value.uuid,
      name: editFolderForm.value.name.trim(),
      description: editFolderForm.value.description.trim()
    })

    if (result && result.data && result.data.message === 'success') {
      message.success(t('personal.folderUpdated'))
      showEditFolderModal.value = false
      editFolderForm.value = { uuid: '', name: '', description: '' }
      await loadCustomFolders()
      getUserAssetMenu()
    } else {
      message.error(t('personal.folderUpdateFailed'))
    }
  } catch (error) {
    logger.error('Failed to update folder', { error: error })
    message.error(t('personal.folderUpdateFailed'))
  }
}

const handleDeleteFolder = (dataRef: any) => {
  const assetCount = dataRef.children ? dataRef.children.length : 0
  const confirmContent =
    assetCount > 0
      ? t('personal.folderDeleteConfirmWithAssets', { name: dataRef.title, count: assetCount })
      : t('personal.folderDeleteConfirmContent', { name: dataRef.title })

  Modal.confirm({
    title: t('personal.folderDeleteConfirm'),
    content: confirmContent,
    onOk: async () => {
      try {
        const result = await api.deleteCustomFolder({
          folderUuid: dataRef.folderUuid
        })

        if (result && result.data && result.data.message === 'success') {
          message.success(t('personal.folderDeleted'))
          await loadCustomFolders()
          getUserAssetMenu()
        } else {
          message.error(t('personal.folderDeleteFailed'))
        }
      } catch (error) {
        logger.error('Failed to delete folder', { error: error })
        message.error(t('personal.folderDeleteFailed'))
      }
    }
  })
}

const handleMoveToFolder = (dataRef: any) => {
  selectedAssetForMove.value = dataRef
  showMoveToFolderModal.value = true
}

const handleMoveAssetToFolder = async (folderUuid: string) => {
  try {
    if (!selectedAssetForMove.value) return

    const result = await api.moveAssetToFolder({
      folderUuid: folderUuid,
      organizationUuid: selectedAssetForMove.value.organizationId,
      assetHost: selectedAssetForMove.value.ip
    })

    if (result && result.data && result.data.message === 'success') {
      message.success(t('personal.assetMoved'))
      showMoveToFolderModal.value = false
      selectedAssetForMove.value = null
      getUserAssetMenu()
    } else {
      message.error(t('personal.assetMoveFailed'))
    }
  } catch (error) {
    logger.error('Failed to move asset', { error: error })
    message.error(t('personal.assetMoveFailed'))
  }
}

const handleRemoveFromFolder = async (dataRef: any) => {
  try {
    const result = await api.removeAssetFromFolder({
      folderUuid: dataRef.folderUuid,
      organizationUuid: dataRef.organizationId,
      assetHost: dataRef.ip
    })

    if (result && result.data && result.data.message === 'success') {
      message.success(t('personal.assetRemoved'))
      getUserAssetMenu()
    } else {
      message.error(t('personal.assetRemoveFailed'))
    }
  } catch (error) {
    logger.error('Failed to remove asset from folder', { error: error })
    message.error(t('personal.assetRemoveFailed'))
  }
}

const handleCreateFolderFromMoveModal = () => {
  showCreateFolderModal.value = true
  showMoveToFolderModal.value = false
}

const handleContextMenu = (event: MouseEvent, dataRef: any) => {
  event.preventDefault()
  event.stopPropagation()

  // Check if the node has any available menu options
  const hasFavoriteOption = dataRef.favorite !== undefined
  const hasCommentOption = isOrganizationAsset(dataRef.asset_type) && !dataRef.key.startsWith('common_')
  const hasMoveOption = isOrganizationAsset(dataRef.asset_type) && !dataRef.key.startsWith('common_') && !dataRef.key.startsWith('folder_')
  const hasRemoveOption = isOrganizationAsset(dataRef.asset_type) && dataRef.key.startsWith('folder_') && dataRef.folderUuid
  const hasEditFolderOption = dataRef.asset_type === 'custom_folder' && !dataRef.key.startsWith('common_')
  const hasDeleteFolderOption = dataRef.asset_type === 'custom_folder' && !dataRef.key.startsWith('common_')

  // If no menu options are available, don't show the context menu
  if (!hasFavoriteOption && !hasCommentOption && !hasMoveOption && !hasRemoveOption && !hasEditFolderOption && !hasDeleteFolderOption) {
    return
  }

  // Select the host when right-clicking to show selection state
  if (isSecondLevel(dataRef)) {
    selectedKeys.value = [dataRef.key]
    // Update machines value to reflect the selection
    machines.value = {
      value: dataRef.key,
      label: dataRef.title
    }
  }

  // Calculate the number of menu items that will be shown
  const menuItemCount = [hasFavoriteOption, hasCommentOption, hasMoveOption, hasRemoveOption, hasEditFolderOption, hasDeleteFolderOption].filter(
    Boolean
  ).length

  // Estimate menu dimensions based on CSS styles
  const menuItemHeight = 25 // approximate height per menu item (12px font * 1.4 line-height + 8px padding)
  const menuPadding = 4 // top + bottom padding (2px each)
  const menuBorder = 2 // border width
  const menuWidth = 160 // approximate menu width
  const estimatedMenuHeight = menuPadding + menuBorder + menuItemCount * menuItemHeight

  // Get viewport dimensions
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight

  // Calculate position with overflow handling
  let left = event.clientX
  let top = event.clientY

  // Check horizontal overflow
  if (left + menuWidth > viewportWidth) {
    left = viewportWidth - menuWidth - 5
  }

  // Check vertical overflow - if menu would extend below viewport, show above cursor
  if (top + estimatedMenuHeight > viewportHeight) {
    top = event.clientY - estimatedMenuHeight
    // Ensure menu doesn't go above viewport
    if (top < 0) {
      top = 5
    }
  }

  contextMenuData.value = dataRef
  contextMenuStyle.value = {
    position: 'fixed',
    left: left + 'px',
    top: top + 'px',
    zIndex: 9999
  }
  contextMenuVisible.value = true
}

const handleContextMenuAction = (action: string) => {
  if (!contextMenuData.value) return

  switch (action) {
    case 'favorite':
      handleFavoriteClick(contextMenuData.value)
      break
    case 'comment':
      handleCommentClick(contextMenuData.value)
      break
    case 'move':
      handleMoveToFolder(contextMenuData.value)
      break
    case 'remove':
      handleRemoveFromFolder(contextMenuData.value)
      break
    case 'editFolder':
      handleEditFolder(contextMenuData.value)
      break
    case 'deleteFolder':
      handleDeleteFolder(contextMenuData.value)
      break
  }

  contextMenuVisible.value = false
  contextMenuData.value = null
}

// Handle folder row click for expand/collapse
const handleFolderRowClick = async (event: MouseEvent, dataRef: any) => {
  // Check if the click is on the refresh button or its children
  const target = event.target as HTMLElement
  if (target.closest('.refresh-icon') || target.closest('.ant-btn')) {
    return // Don't handle expand/collapse if clicking on refresh button
  }
  // Only handle expand/collapse for folder nodes (not leaf nodes)
  if (dataRef.children && dataRef.children.length > 0) {
    const isExpanded = expandedKeys.value.includes(dataRef.key)
    if (isExpanded) {
      // Collapse the folder
      expandedKeys.value = expandedKeys.value.filter((key) => key !== dataRef.key)
    } else {
      // Expand the folder
      expandedKeys.value = [...expandedKeys.value, dataRef.key]
    }
    // Save the new expand state
    await handleExpandChange(expandedKeys.value)
  }
}

getLocalAssetMenu()

const getSSHAgentStatus = async () => {
  const savedConfig = await userConfigStore.getConfig()
  if (savedConfig && savedConfig.sshAgentsStatus == 1) {
    api.agentEnableAndConfigure({ enabled: true }).then((res) => {
      if (res.success) {
        const sshAgentMaps = savedConfig.sshAgentsMap ? JSON.parse(savedConfig.sshAgentsMap) : {}
        for (const keyId in sshAgentMaps) {
          loadKey(sshAgentMaps[keyId])
        }
      }
    })
  }
}

const loadKey = (keyId) => {
  api.getKeyChainInfo({ id: keyId }).then((res) => {
    api.addKey({
      keyData: res.private_key,
      comment: res.chain_name,
      passphrase: res.passphrase
    })
  })
}

getSSHAgentStatus()

const refreshAssetMenu = () => {
  if (isPersonalWorkspace.value) {
    getLocalAssetMenu()
  } else {
    getUserAssetMenu()
  }
}

const handleLanguageChanged = () => {
  refreshAssetMenu()
}

const handleDocumentClick = () => {
  contextMenuVisible.value = false
  contextMenuData.value = null
}

onMounted(() => {
  eventBus.on('LocalAssetMenu', refreshAssetMenu)
  eventBus.on('languageChanged', handleLanguageChanged)
  eventBus.on('focusHostSearch', focusSearchInput)

  loadCustomFolders()

  document.addEventListener('click', handleDocumentClick)
})

onUnmounted(() => {
  eventBus.off('LocalAssetMenu', refreshAssetMenu)
  eventBus.off('languageChanged', handleLanguageChanged)
  eventBus.off('focusHostSearch', focusSearchInput)

  document.removeEventListener('click', handleDocumentClick)
})
</script>

<style lang="less" scoped>
// One surface for the title and the list, so the title is not left bare over a
// background image and the list no longer overflows the pane by the title's height.
.files_panel {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-color);
  color: var(--text-color);
  overflow: hidden;
}

.term_host_list {
  width: 100%;
  flex: 1;
  min-height: 0;
  padding: 4px;
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  overflow: hidden;

  .term_host_header {
    width: 100%;
    height: auto;
    overflow: hidden;
  }

  .manage {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px;

    .transparent-Input {
      height: 28px;
      border-radius: var(--radius-md);

      :deep(.ant-input-suffix) {
        color: var(--text-color-tertiary) !important;
      }
    }

    .workspace-button {
      background-color: var(--bg-color-secondary) !important;
      border: 1px solid var(--border-color) !important;
      color: var(--text-color) !important;

      &:hover {
        color: var(--primary-color) !important;
        border-color: var(--primary-color) !important;
      }
    }
  }
}
.tree-container {
  margin-top: 4px;
  overflow-y: auto;
  overflow-x: hidden;
  border-radius: 2px;
  background-color: transparent;
  max-height: calc(100vh - 120px);
  height: auto;

  /* Scrollbar styles */
  &::-webkit-scrollbar {
    width: var(--scrollbar-size);
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background-color: var(--border-color-light);
    border-radius: var(--radius-sm);
  }

  &::-webkit-scrollbar-thumb:hover {
    background-color: var(--text-color-tertiary);
  }

  /* Firefox scrollbar styles */
  scrollbar-width: thin;
  scrollbar-color: var(--border-color-light) transparent;
}

:deep(.dark-tree) {
  background-color: transparent;
  height: auto !important;
  min-width: 0;

  .ant-tree-node-content-wrapper,
  .ant-tree-title,
  .ant-tree-switcher,
  .ant-tree-node-selected {
    color: var(--text-color) !important;
  }

  .ant-tree-node-content-wrapper {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
    flex: 1 1 auto;
    cursor: pointer;

    &:hover {
      background-color: var(--hover-bg-color) !important;
    }

    &.ant-tree-node-selected {
      background-color: var(--hover-bg-color) !important;
    }
  }

  .ant-tree-title {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
  }

  .ant-tree-switcher {
    color: var(--text-color-tertiary) !important;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .ant-tree-node-selected {
    background-color: transparent;
  }

  // Selected host: blue text + blue icon, no border
  .ant-tree-node-selected .title-with-icon {
    color: var(--primary-color) !important;

    .computer-icon {
      color: var(--primary-color) !important;
    }
  }

  .ant-tree-treenode {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    align-items: center;
  }

  .ant-tree-indent {
    display: none !important;
  }
}

.custom-tree-node {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  position: relative;
  padding-right: 4px;
  min-width: 0;
  overflow: hidden;

  .title-with-icon {
    display: flex;
    align-items: center;
    color: var(--text-color);
    flex: 1;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    cursor: pointer;
    border-radius: var(--radius-sm);
    padding: 0 4px;
    font-size: var(--font-size-sm);
    transition:
      color var(--motion-duration-base) var(--motion-ease),
      background-color var(--motion-duration-base) var(--motion-ease);
    border: 1px solid transparent;

    &:hover {
      background-color: transparent;
    }

    // Selection state for right-clicked hosts
    &.selected {
      color: var(--primary-color) !important;

      .computer-icon {
        color: var(--primary-color) !important;
      }
    }

    .computer-icon {
      margin-right: 6px;
      font-size: var(--font-size-md);
      color: var(--text-color);
      flex-shrink: 0;
    }

    .folder-title {
      display: flex;
      align-items: center;
      flex: 1;
      min-width: 0;
    }

    .folder-title-text {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    // Host name text style - Display in one line, ellipsis displayed when exceeding the limit
    .hostname-text {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      word-break: break-all;
    }
  }

  .action-buttons {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .edit-icon {
    display: none;
    cursor: pointer;
    color: var(--text-color-tertiary);
    font-size: var(--font-size-md);
    &:hover {
      color: var(--primary-color);
    }
  }

  .refresh-icon {
    margin-right: 3px;
  }

  .refresh-button {
    background-color: var(--bg-color) !important;
    border-color: var(--bg-color) !important;
    color: var(--text-color-tertiary) !important;
    transition:
      color var(--motion-duration-base) var(--motion-ease),
      background-color var(--motion-duration-base) var(--motion-ease),
      border-color var(--motion-duration-base) var(--motion-ease) !important;

    &:hover {
      background-color: var(--primary-color) !important;
      border-color: var(--primary-color) !important;
      color: #ffffff !important;
    }

    &:focus {
      background-color: var(--primary-color) !important;
      border-color: var(--primary-color) !important;
      color: #ffffff !important;
    }

    &:active {
      background-color: var(--primary-color-active) !important;
      border-color: var(--primary-color-active) !important;
      color: #ffffff !important;
    }
  }

  .comment-text {
    color: var(--text-color-tertiary);
    font-size: var(--font-size-xs);
    opacity: 0.8;
    flex: 0 1 auto;
    min-width: 0;
    max-width: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin-left: 6px;
  }

  .comment-edit-container {
    display: flex;
    align-items: center;
    flex-grow: 1;
    width: 100%;
    margin-left: 6px;
    max-width: 200px;

    .ant-input {
      flex: 1;
      min-width: 60px;
      max-width: 120px;
      height: 24px;
      padding: 0 4px;
      font-size: var(--font-size-xs);
    }

    .confirm-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-left: 2px;
      cursor: pointer;
      color: var(--success-color);
      min-width: 14px;
      height: 24px;
      flex-shrink: 0;
      &:hover {
        color: color-mix(in srgb, var(--success-color) 80%, white);
      }
    }

    .cancel-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-left: 2px;
      cursor: pointer;
      color: var(--error-color);
      min-width: 14px;
      height: 24px;
      flex-shrink: 0;
      &:hover {
        color: color-mix(in srgb, var(--error-color) 80%, white);
      }
    }
  }
}

.child-count {
  color: var(--text-color-tertiary);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  margin-left: auto;
  padding-left: 8px;
  flex-shrink: 0;
  opacity: 0.8;
}

.edit-container {
  display: flex;
  align-items: center;
  flex-grow: 1;
  width: 100%;

  .ant-input {
    flex: 1;
    min-width: 50px;
    height: 24px;
    padding: 0 4px;
  }

  .confirm-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-left: 10px;
    cursor: pointer;
    color: var(--primary-color);
    min-width: 10px;
    height: 24px;
    flex-shrink: 0;
    &:hover {
      color: var(--primary-color-hover);
    }
  }
}
.workspace-button {
  flex-shrink: 0;
  font-size: var(--font-size-md);
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.08);

  &:hover {
    background-color: rgb(110, 114, 135);
    border-color: rgb(110, 114, 135);
  }

  &:active {
    background-color: rgb(130, 134, 155);
    border-color: rgb(130, 134, 155);
  }
}

/* Enhanced dropdown menu styles for better theme adaptation */
.ant-dropdown-menu {
  width: 160px !important;
}

:deep(.ant-form-item-label > label) {
  color: var(--text-color) !important;
}
.top-icon {
  &:hover {
    color: var(--success-color);
    transition: color var(--motion-duration-slow) var(--motion-ease);
  }
}
:deep(.ant-card) {
  background-color: var(--bg-color-secondary);
  border: 1px solid var(--border-color);
}

//:global(.ant-select-dropdown) {
//  background-color: var(--bg-color-secondary) !important;
//  border-color: var(--border-color) !important;
//}
//:global(.ant-select-dropdown .ant-select-item) {
//  color: var(--text-color-secondary) !important;
//}
//:global(.ant-select-item-option-selected:not(.ant-select-item-option-disabled)) {
//  background-color: var(--hover-bg-color) !important;
//  color: var(--text-color) !important;
//}
//:global(.ant-select-item-option-active:not(.ant-select-item-option-disabled)) {
//  background-color: var(--hover-bg-color) !important;
//}
.manage {
  display: flex;
  gap: 10px;
}
:deep(.css-dev-only-do-not-override-1p3hq3p.ant-btn-primary.ant-btn-background-ghost) {
  border-color: transparent !important;
}

/* Override Ant Design primary button styles for workspace buttons */
:deep(.workspace-button.ant-btn-primary) {
  background-color: rgba(255, 255, 255, 0.08) !important;
  border-color: rgba(255, 255, 255, 0.08) !important;
  color: var(--text-color) !important;
  box-shadow: none !important;
}

/* Workspace tabs container */
.workspace-tabs-container {
  width: 100%;
  padding: 4px 4px 0;
  margin-bottom: 2px;
}

/* Workspace tabs styling */
.workspace-tabs {
  width: 100%;

  // The two workspaces are shown as one segmented control: a rounded track with the
  // selected segment raised.
  :deep(.ant-tabs-nav) {
    margin-bottom: 0;
    padding: 2px;
    background-color: var(--bg-color-secondary);
    width: 100%;
    border: 1px solid var(--border-color);
    border-radius: var(--radius-lg);

    &::before {
      display: none;
    }
  }

  :deep(.ant-tabs-nav-wrap) {
    width: 100%;
  }

  :deep(.ant-tabs-nav-list) {
    width: 100%;
    display: flex;
    justify-content: space-between;
  }

  :deep(.ant-tabs-tab) {
    flex: 1;
    background-color: transparent;
    border: none;
    border-radius: var(--radius-md);
    margin: 0;
    padding: 0 8px;
    color: var(--text-color-secondary);
    transition:
      color var(--motion-duration-slow) var(--motion-ease),
      background-color var(--motion-duration-slow) var(--motion-ease),
      border-color var(--motion-duration-slow) var(--motion-ease);
    text-align: center;
    font-size: var(--font-size-sm);
    font-weight: 400;
    position: relative;
    overflow: hidden;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;

    &:hover {
      color: var(--text-color) !important;
    }

    &:active {
      transform: translateY(0);
    }
  }

  :deep(.ant-tabs-tab-active) {
    background-color: var(--active-bg-color);
    font-weight: 500;

    .ant-tabs-tab-btn {
      color: var(--text-color) !important;
    }
  }

  :deep(.ant-tabs-content-holder) {
    display: none;
  }

  :deep(.ant-tabs-ink-bar) {
    display: none;
  }

  :deep(.ant-tabs-tab-btn) {
    width: 100%;
    text-align: center;
  }

  // The overflow ("more") button is taller than the tab row by default, so when
  // ant-design-vue transiently inserts it during a sidebar resize it grows the
  // nav bar and shifts everything below down by ~7px for one frame. Cap its
  // height so it can never stretch the flex line.
  :deep(.ant-tabs-nav-operations) {
    height: 26px;
    max-height: 26px;
    align-self: flex-start;
  }

  :deep(.ant-tabs-nav-more) {
    height: 26px;
    max-height: 26px;
    padding: 0 8px;
  }
}

/* Context menu styles */
.move-folder-item {
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  margin-bottom: 8px;
  cursor: pointer;
  transition: background-color var(--motion-duration-base) var(--motion-ease);

  &:hover {
    background-color: var(--hover-bg-color);
  }

  &__name {
    font-weight: 500;
    margin-bottom: 4px;
    color: var(--text-color);
  }

  &__desc {
    color: var(--text-color-secondary);
    font-size: var(--font-size-xs);
  }
}

.context-menu {
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  padding: 2px 0;
  min-width: 140px;
  z-index: 9999;

  .context-menu-item {
    display: flex;
    align-items: center;
    padding: 4px 8px;
    cursor: pointer;
    color: var(--text-color);
    font-size: var(--font-size-xs);
    transition: background-color var(--motion-duration-fast) var(--motion-ease);
    line-height: 1.4;

    &:hover {
      background-color: var(--hover-bg-color);
    }

    .menu-icon {
      margin-right: 6px;
      font-size: var(--font-size-xs);
      width: 14px;
      text-align: center;
      flex-shrink: 0;
    }
  }
}

.panel_header {
  padding: 16px 16px 8px 16px;
  flex-shrink: 0;
}
.panel_title {
  font-size: var(--font-size-md);
  font-weight: 600;
  color: var(--ant-text-color);
}
</style>
