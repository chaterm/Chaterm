<template>
  <div
    class="asset-config-container"
    @keydown="handleSearchShortcut"
  >
    <div class="split-layout">
      <div class="left-section">
        <AssetSearch
          ref="assetSearchRef"
          v-model="searchValue"
          :selection-mode="selectionMode"
          :selection-disabled="batchDeleteLoading"
          :batch-delete-disabled="hostConfigurations.length === 0"
          @search="handleSearch"
          @new-asset="openNewPanel"
          @import-assets="handleImportAssets"
          @import-file="handleImportFile"
          @export-assets="handleExportAssets"
          @batch-delete="startBatchSelection"
          @cancel-selection="cancelBatchSelection"
        />
        <AssetList
          :asset-groups="assetGroups"
          :search-value="searchValue"
          :selection-mode="selectionMode"
          :selected-uuids="selectedAssetUuids"
          :selection-disabled="batchDeleteLoading"
          @selection-change="handleSelectionChange"
          @batch-delete="handleBatchDelete"
          @asset-click="handleAssetClick"
          @asset-double-click="handleAssetConnect"
          @asset-edit="handleAssetEdit"
          @asset-delete="handleAssetRemove"
          @asset-favorite="handleAssetFavorite"
          @asset-context-menu="handleAssetContextMenu"
          @empty-new-asset="openNewPanel"
          @empty-import-assets="handleEmptyImportAssets"
        />
        <AssetContextMenu
          v-if="contextMenuVisible"
          :visible="contextMenuVisible"
          :position="contextMenuPosition"
          :asset="selectedAsset"
          @close="closeContextMenu"
          @connect="handleContextMenuConnect"
          @edit="handleContextMenuEdit"
          @clone="handleContextMenuClone"
          @favorite="handleContextMenuFavorite"
          @copy-ip="handleContextMenuCopy('ip')"
          @copy-ssh-command="handleContextMenuCopy('ssh')"
          @refresh="handleContextMenuRefresh"
          @remove="handleContextMenuRemove"
          @manage-assets="handleContextMenuManageAssets"
        />
      </div>

      <div
        class="right-section"
        :class="{ collapsed: !isRightSectionVisible }"
      >
        <AssetForm
          v-if="isRightSectionVisible"
          :is-edit-mode="isEditMode"
          :initial-data="formData"
          :key-chain-options="keyChainOptions"
          :password-chain-options="passwordChainOptions"
          :ssh-proxy-configs="sshProxyConfigs"
          :default-groups="defaultGroups"
          :jump-host-options="jumpHostOptions"
          :editing-asset-uuid="editingAssetUUID"
          :submitting="isSubmitting"
          @close="closeForm"
          @submit="handleFormSubmit"
          @add-keychain="addKeychain"
          @auth-change="handleAuthChange"
        />
      </div>
    </div>

    <a-modal
      v-model:open="showExportModal"
      :title="t('personal.selectExportHostsTitle')"
      :ok-text="t('common.confirm')"
      :cancel-text="t('common.cancel')"
      :ok-button-props="{ disabled: resolvedExportLeafCount === 0 }"
      centered
      width="520px"
      class="export-assets-modal"
      @ok="handleExportModalOk"
      @cancel="handleExportModalCancel"
    >
      <div class="export-modal-body">
        <p class="export-modal-tip">{{ t('personal.selectExportHostsDescription') }}</p>
        <div class="export-modal-toolbar">
          <a-input
            v-model:value="exportSearchValue"
            :placeholder="t('personal.searchHosts')"
            allow-clear
            class="export-modal-search"
          />
          <a-button
            size="small"
            @click="selectAllExportKeys"
          >
            {{ t('personal.selectAll') }}
          </a-button>
          <a-button
            size="small"
            @click="exportCheckedKeys = []"
          >
            {{ t('personal.clearSelection') }}
          </a-button>
        </div>
        <div class="export-modal-tree-wrap">
          <a-tree
            v-if="filteredExportTree.length > 0"
            v-model:checked-keys="exportCheckedKeys"
            v-model:expanded-keys="exportExpandedKeys"
            :tree-data="filteredExportTree"
            :field-names="{ children: 'children', title: 'title', key: 'key' }"
            checkable
            block-node
          />
          <div
            v-else
            class="export-modal-empty"
          >
            {{ t('personal.selectExportHostsEmpty') }}
          </div>
        </div>
        <div class="export-modal-count">
          {{ t('personal.selectedCount', { count: resolvedExportLeafCount }) }}
        </div>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { Modal, message, notification } from 'ant-design-vue'
import { ref, onMounted, onBeforeUnmount, reactive, watch, computed, h } from 'vue'
import AssetSearch from '../components/AssetSearch.vue'
import AssetList from '../components/AssetList.vue'
import AssetForm from '../components/AssetForm.vue'
import AssetContextMenu from '../components/AssetContextMenu.vue'
import eventBus from '@/utils/eventBus'
import i18n from '@/locales'
import { useOnboardingStore } from '@/store/onboardingStore'

import { handleRefreshOrganizationAssets } from '../components/refreshOrganizationAssets'
import type { AssetNode, AssetFormData, KeyChainItem, PasswordChainItem, SshProxyConfigItem } from '../utils/types'
import { isOrganizationAsset } from '../utils/types'
import { buildSshCommand } from '../utils/assetListView'
import {
  buildExportTree,
  collectAllGroupKeys,
  collectAllLeafKeys,
  countExportableLeaves,
  filterExportTree,
  resolveCheckedLeafNodes,
  toExportPayloads
} from '../utils/exportAssets'

const logger = createRendererLogger('config.asset')

interface ParsedSession {
  name: string
  host: string
  port: number
  username: string
  password?: string
  authType: 'password' | 'keyBased'
  keyFile?: string
  protocol?: string
  groupName?: string
  proxyHost?: string
  proxyPort?: number
  proxyUser?: string
  proxyPass?: string
}

const { t } = i18n.global
const onboardingStore = useOnboardingStore()

const isEditMode = ref(false)
const editingAssetUUID = ref<string | null>(null)
const isRightSectionVisible = ref(false)
const searchValue = ref('')
const assetSearchRef = ref<InstanceType<typeof AssetSearch> | null>(null)
const assetGroups = ref<AssetNode[]>([])
const keyChainOptions = ref<KeyChainItem[]>([])
const passwordChainOptions = ref<PasswordChainItem[]>([])
const sshProxyConfigs = ref<SshProxyConfigItem[]>([])
const defaultGroups = ref(['development', 'production', 'staging', 'testing', 'database'])
const contextMenuVisible = ref(false)
const contextMenuPosition = reactive({ x: 0, y: 0 })
const selectedAsset = ref<AssetNode | null>(null)
const selectionMode = ref(false)
const selectedAssetUuids = ref<string[]>([])
const batchDeleteLoading = ref(false)
const batchDeleteConfirmOpen = ref(false)

const hostConfigurations = computed(() => {
  const configurations = new Map<string, AssetNode>()
  for (const group of assetGroups.value) {
    for (const asset of group.children || []) {
      if (asset.uuid) configurations.set(asset.uuid, asset)
    }
  }
  return [...configurations.values()]
})

const selectedAssets = computed(() => {
  const uuids = new Set(selectedAssetUuids.value)
  return hostConfigurations.value.filter((asset) => asset.uuid && uuids.has(asset.uuid))
})

const startBatchSelection = () => {
  if (batchDeleteLoading.value || hostConfigurations.value.length === 0) return
  closeContextMenu()
  selectedAssetUuids.value = []
  selectionMode.value = true
}

const cancelBatchSelection = () => {
  if (batchDeleteLoading.value) return
  selectedAssetUuids.value = []
  selectionMode.value = false
}

const handleSelectionChange = (uuids: string[]) => {
  if (batchDeleteLoading.value || !selectionMode.value) return
  const availableUuids = new Set(hostConfigurations.value.map((asset) => asset.uuid))
  selectedAssetUuids.value = [...new Set(uuids)].filter((uuid) => availableUuids.has(uuid))
}

watch(searchValue, () => {
  selectedAssetUuids.value = []
})

watch(hostConfigurations, (assets) => {
  const availableUuids = new Set(assets.map((asset) => asset.uuid))
  selectedAssetUuids.value = selectedAssetUuids.value.filter((uuid) => availableUuids.has(uuid))
})

// Build jump host options: only personal assets (asset_type === 'person') with a real uuid.
const jumpHostOptions = computed(() => {
  const opts: { value: string; label: string }[] = []
  for (const group of assetGroups.value) {
    for (const child of group.children || []) {
      if (child.asset_type === 'person' && child.uuid) {
        const display = child.label || child.title || child.ip || ''
        opts.push({
          value: child.uuid,
          label: `${display} (${child.username || ''}@${child.ip || ''}:${child.port || 22})`
        })
      }
    }
  }
  return opts
})
import { userConfigStore } from '@/services/userConfigStoreService'

const formData = reactive<AssetFormData>({
  username: '',
  password: '',
  ip: '',
  label: '',
  group_name: t('personal.defaultGroup'),
  auth_type: 'password',
  keyChain: undefined,
  port: 22,
  asset_type: 'person',
  needProxy: false,
  proxyName: '',
  jumpHostUuid: '',
  colorTag: ''
})

const resetForm = () => {
  Object.assign(formData, {
    username: '',
    password: '',
    ip: '',
    label: '',
    group_name: t('personal.defaultGroup'),
    auth_type: 'password',
    keyChain: undefined,
    port: 22,
    asset_type: 'person',
    needProxy: false,
    proxyName: '',
    jumpHostUuid: '',
    colorTag: ''
  })
}

const openNewPanel = () => {
  isEditMode.value = false
  editingAssetUUID.value = null
  resetForm()
  getAssetGroup()
  if (formData.auth_type === 'keyBased') {
    getkeyChainData()
  } else if (formData.auth_type === 'passwordCredential') {
    getPasswordChainData()
  }
  isRightSectionVisible.value = true
}

const closeForm = () => {
  isRightSectionVisible.value = false
}

const handleSearch = () => {
  // Search is handled by computed property in AssetList, so we don't need to do anything here
}

const handleEmptyImportAssets = () => {
  assetSearchRef.value?.openImportDialog()
}

const handleShowAssetImportHelp = () => {
  assetSearchRef.value?.showImportHelp()
}

// Cmd/Ctrl+F focuses the host search while focus is inside this page.
const handleSearchShortcut = (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    assetSearchRef.value?.focusSearch()
  }
}

const handleAssetClick = (asset: AssetNode) => {
  if (selectionMode.value) return
  logger.info('Asset clicked', { event: 'asset.click', uuid: asset.uuid, title: asset.title })
  if (onboardingStore.activeTour === 'addAndConnectHost' && onboardingStore.activeStepIndex >= 5) {
    handleAssetConnect(asset)
  }
}

const handleAssetConnect = (asset: AssetNode) => {
  if (selectionMode.value) return
  logger.info('Connecting to asset', { event: 'asset.connect', uuid: asset.uuid, title: asset.title })
  eventBus.emit('currentClickServer', asset)
  if (onboardingStore.activeTour === 'addAndConnectHost') {
    onboardingStore.markModuleComplete('addAndConnectHost')
    onboardingStore.stopTour()
  }
}

const handleAssetEdit = (asset: AssetNode) => {
  if (!asset || selectionMode.value) return
  isEditMode.value = true
  editingAssetUUID.value = asset.uuid || null

  let keyChain = asset.key_chain_id
  logger.info('keyChain value', { event: 'asset.edit.keychain', hasKeyChain: !!keyChain && keyChain !== 0 })
  if (keyChain === 0) {
    keyChain = undefined
  }

  Object.assign(formData, {
    username: asset.username || '',
    password: asset.password || '',
    ip: asset.ip || '',
    label: asset.title || '',
    group_name: asset.group_name || 'Hosts',
    auth_type: asset.auth_type || 'password',
    keyChain: keyChain,
    port: asset.port || 22,
    asset_type: asset.asset_type || 'person',
    needProxy: asset.needProxy || false,
    proxyName: asset.proxyName || '',
    jumpHostUuid: asset.jumpHostUuid || '',
    colorTag: asset.colorTag || ''
  })

  getAssetGroup()
  if (formData.auth_type === 'keyBased') {
    getkeyChainData()
  } else if (formData.auth_type === 'passwordCredential') {
    getPasswordChainData()
  }
  isRightSectionVisible.value = true
}

const handleAssetClone = (asset: AssetNode) => {
  if (!asset) return

  // Set to create mode (not edit mode)
  isEditMode.value = false
  editingAssetUUID.value = null

  let keyChain = asset.key_chain_id
  if (keyChain === 0) {
    keyChain = undefined
  }

  // Copy asset data but modify label to indicate it's a clone
  Object.assign(formData, {
    username: asset.username || '',
    password: asset.password || '',
    ip: asset.ip || '',
    label: (asset.title || '') + '_Clone',
    group_name: asset.group_name || 'Hosts',
    auth_type: asset.auth_type || 'password',
    keyChain: keyChain,
    port: asset.port || 22,
    asset_type: asset.asset_type || 'person',
    needProxy: asset.needProxy || false,
    proxyName: asset.proxyName || '',
    jumpHostUuid: asset.jumpHostUuid || '',
    colorTag: asset.colorTag || ''
  })

  getAssetGroup()
  if (formData.auth_type === 'keyBased') {
    getkeyChainData()
  } else if (formData.auth_type === 'passwordCredential') {
    getPasswordChainData()
  }
  isRightSectionVisible.value = true
}

const handleAssetFavorite = async (asset: AssetNode) => {
  if (!asset.uuid) return
  try {
    // The favorite column stores 1 for favorite and 2 for not favorite.
    const res = await window.api.updateLocalAsseFavorite({ uuid: asset.uuid, status: asset.favorite ? 2 : 1 })
    if (res?.data?.message === 'success') {
      await getAssetList()
      eventBus.emit('LocalAssetMenu')
    } else {
      message.error(t('personal.favoriteUpdateFailure'))
    }
  } catch {
    message.error(t('personal.favoriteUpdateError'))
  }
}

const handleAssetRefresh = async (asset: AssetNode) => {
  if (!asset || !isOrganizationAsset(asset.asset_type)) return

  await handleRefreshOrganizationAssets(asset, () => {
    getAssetList()
  })
  closeContextMenu()
}

const handleAssetContextMenu = (event: MouseEvent, asset: AssetNode) => {
  event.preventDefault()
  if (selectionMode.value) return
  contextMenuPosition.x = event.clientX
  contextMenuPosition.y = event.clientY
  selectedAsset.value = asset
  contextMenuVisible.value = true

  const closeMenu = () => {
    contextMenuVisible.value = false
    document.removeEventListener('click', closeMenu)
  }

  setTimeout(() => {
    document.addEventListener('click', closeMenu)
  }, 0)
}

const closeContextMenu = () => {
  contextMenuVisible.value = false
}

const handleContextMenuConnect = () => {
  if (selectedAsset.value) {
    handleAssetConnect(selectedAsset.value)
  }
  closeContextMenu()
}

const handleContextMenuEdit = () => {
  if (selectedAsset.value) {
    handleAssetEdit(selectedAsset.value)
  }
  closeContextMenu()
}

const handleContextMenuClone = () => {
  if (selectedAsset.value) {
    handleAssetClone(selectedAsset.value)
  }
  closeContextMenu()
}

const handleContextMenuFavorite = () => {
  if (selectedAsset.value) {
    handleAssetFavorite(selectedAsset.value)
  }
  closeContextMenu()
}

const handleContextMenuCopy = async (kind: 'ip' | 'ssh') => {
  const asset = selectedAsset.value
  closeContextMenu()
  if (!asset?.ip) return
  const text = kind === 'ip' ? asset.ip : buildSshCommand(asset)
  try {
    await navigator.clipboard.writeText(text)
    message.success(t('personal.copySuccess'))
  } catch {
    message.error(t('personal.copyFailed'))
  }
}

const handleContextMenuRefresh = () => {
  if (selectedAsset.value) {
    handleAssetRefresh(selectedAsset.value)
  }
}

const handleContextMenuRemove = () => {
  if (selectedAsset.value) {
    handleAssetRemove(selectedAsset.value)
  }
}

const handleContextMenuManageAssets = () => {
  if (selectedAsset.value && isOrganizationAsset(selectedAsset.value.asset_type)) {
    const orgUuid = selectedAsset.value.uuid || ''
    const bastionName = selectedAsset.value.asset_ip || selectedAsset.value.label || ''
    eventBus.emit('open-user-tab', {
      key: 'assetManagement',
      title: `${t('personal.manageAssets')} - ${bastionName}`,
      props: {
        organizationUuid: orgUuid
      }
    })
    closeContextMenu()
  }
}

const handleAssetRemove = (asset: AssetNode) => {
  if (!asset || !asset.uuid || selectionMode.value) return
  closeContextMenu()
  Modal.confirm({
    title: t('personal.deleteConfirm'),
    content: t('personal.deleteConfirmContent', { name: asset.title }),
    okText: t('common.delete'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    maskClosable: true,
    onOk: async () => {
      try {
        const api = window.api as any
        const res = await api.deleteAsset({ uuid: asset.uuid })
        if (res?.data?.message === 'success') {
          message.success(t('personal.deleteSuccess', { name: asset.title }))
          getAssetList()
          eventBus.emit('LocalAssetMenu')
        } else {
          message.error(t('personal.deleteFailure'))
        }
      } catch (err: any) {
        message.error(t('personal.deleteError', { error: err.message || t('ssh.unknownError') }))
      }
    }
  })
}

const handleBatchDelete = () => {
  if (!selectionMode.value || batchDeleteLoading.value || batchDeleteConfirmOpen.value) return
  const assets = [...selectedAssets.value]
  const uuids = assets.flatMap((asset) => (asset.uuid ? [asset.uuid] : []))
  if (uuids.length === 0) return

  batchDeleteConfirmOpen.value = true
  const confirm = Modal.confirm({
    title: t('personal.deleteConfirm'),
    content: h('div', [
      h('p', t('personal.batchDeleteHostsConfirm', { count: uuids.length })),
      ...(assets.some((asset) => isOrganizationAsset(asset.asset_type)) ? [h('p', t('personal.batchDeleteHostsBastionWarning'))] : []),
      h(
        'ul',
        { style: 'max-height: 200px; overflow-y: auto; overflow-wrap: anywhere; padding-left: 20px;' },
        assets.map((asset) => h('li', { key: asset.uuid }, asset.title))
      )
    ]),
    okText: t('common.delete'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    maskClosable: true,
    onCancel: () => {
      batchDeleteConfirmOpen.value = false
    },
    onOk: async () => {
      if (batchDeleteLoading.value) return
      batchDeleteLoading.value = true
      confirm.update({ cancelButtonProps: { disabled: true }, maskClosable: false, keyboard: false })
      try {
        const result = await window.api.batchDeleteAssets({ uuids })
        if (result?.data.message !== 'success') {
          message.error(t('personal.deleteFailure'))
          return
        }
        message.success(t('personal.batchDeleteHostsSuccess', { count: result.data.changes }))
        if (editingAssetUUID.value && uuids.includes(editingAssetUUID.value)) {
          closeForm()
        }
        selectedAssetUuids.value = []
        selectionMode.value = false
        await getAssetList()
        eventBus.emit('LocalAssetMenu')
      } catch {
        message.error(t('personal.deleteFailure'))
      } finally {
        batchDeleteLoading.value = false
        batchDeleteConfirmOpen.value = false
      }
    }
  })
}

const showDuplicateConfirmDialog = async (duplicateAssets: any[]): Promise<boolean> => {
  return new Promise((resolve) => {
    Modal.confirm({
      title: t('personal.importDuplicateTitle'),
      content: h('div', [
        h('p', t('personal.importDuplicateMessage', { count: duplicateAssets.length })),
        h('div', { style: 'max-height: 200px; overflow-y: auto; margin-top: 10px;' }, [
          h(
            'ul',
            duplicateAssets.map((asset) =>
              h('li', { key: asset.ip + asset.username, style: 'margin: 5px 0;' }, [
                h('strong', `${asset.label || asset.ip}`),
                h('span', ` (${asset.ip}:${asset.port}) - `),
                h(
                  'span',
                  { style: 'color: #666;' },
                  t('personal.existingAsset', {
                    label: asset.existingLabel,
                    date: new Date(asset.existingCreatedAt).toLocaleString()
                  })
                )
              ])
            )
          )
        ])
      ]),
      okText: t('personal.importOverwrite'),
      cancelText: t('personal.importSkip'),
      onOk: () => resolve(true),
      onCancel: () => resolve(false)
    })
  })
}

const handleImportAssets = async (assets: any[]) => {
  if (!assets || assets.length === 0) {
    message.warning(t('personal.importNoData'))
    return
  }

  try {
    const api = window.api as any
    let successCount = 0
    let errorCount = 0
    let duplicateCount = 0
    const duplicateAssets: any[] = []

    for (const asset of assets) {
      try {
        if (!asset.ip || !asset.username) {
          errorCount++
          continue
        }

        const cleanForm = {
          username: asset.username || '',
          password: asset.password || '',
          ip: asset.ip || '',
          label: asset.label || asset.ip,
          group_name: asset.group_name || t('personal.defaultGroup'),
          auth_type: asset.auth_type || 'password',
          keyChain: asset.keyChain,
          port: asset.port || 22,
          asset_type: asset.asset_type || 'person',
          needProxy: asset.needProxy || false,
          proxyName: asset.proxyName || ''
        }

        const result = await api.createAsset({ form: cleanForm })
        if (result && result.data) {
          if (result.data.message === 'success') {
            successCount++
          } else if (result.data.message === 'duplicate') {
            duplicateCount++
            duplicateAssets.push({
              ...cleanForm,
              existingLabel: result.data.existingLabel,
              existingCreatedAt: result.data.existingCreatedAt,
              existingUuid: result.data.existingUuid || result.data.uuid
            })
          } else {
            errorCount++
          }
        } else {
          errorCount++
        }
      } catch (error) {
        logger.error('Import asset error', { error: error })
        errorCount++
      }
    }

    if (duplicateAssets.length > 0) {
      const shouldOverwrite = await showDuplicateConfirmDialog(duplicateAssets)
      if (shouldOverwrite) {
        // User chooses to overwrite, using the updateAsset method
        for (const asset of duplicateAssets) {
          try {
            // Build updated data, including uuid
            const updateForm = {
              uuid: asset.existingUuid,
              username: asset.username,
              password: asset.password,
              ip: asset.ip,
              label: asset.label,
              group_name: asset.group_name,
              auth_type: asset.auth_type,
              keyChain: asset.keyChain,
              port: asset.port,
              asset_type: asset.asset_type,
              needProxy: asset.needProxy,
              proxyName: asset.proxyName
            }

            const result = await api.updateAsset({ form: updateForm })
            if (result && result.data && result.data.message === 'success') {
              successCount++
              duplicateCount--
            } else {
              errorCount++
            }
          } catch (error) {
            logger.error('Update duplicate asset error', { error: error })
            errorCount++
          }
        }
      }
    }

    if (successCount > 0) {
      message.success(t('personal.importSuccessCount', { count: successCount }))
      getAssetList()
      eventBus.emit('LocalAssetMenu')
    }

    if (duplicateCount > 0) {
      message.warning(t('personal.importDuplicateCount', { count: duplicateCount }))
    }

    if (errorCount > 0) {
      message.warning(t('personal.importErrorCount', { count: errorCount }))
    }
  } catch (error) {
    logger.error('Batch import error', { error: error })
    message.error(t('personal.importError'))
  }
}

// Export dialog state
const showExportModal = ref<boolean>(false)
const exportCheckedKeys = ref<string[]>([])
const exportExpandedKeys = ref<string[]>([])
const exportSearchValue = ref<string>('')

// Rebuild the asset tree with guaranteed-unique keys for export use.
// Backend can produce duplicate keys (e.g. same IP across groups), which causes
// a-tree to treat them as one node — checking one ticks all siblings.
const exportTreeSource = computed<AssetNode[]>(() => buildExportTree(assetGroups.value))

// Filter tree by search value; mirrors AssetList.vue filterNodes pattern.
const filteredExportTree = computed<AssetNode[]>(() => filterExportTree(exportTreeSource.value, exportSearchValue.value))

const resolvedExportLeafCount = computed<number>(() => {
  return resolveCheckedLeafNodes(exportTreeSource.value, new Set(exportCheckedKeys.value)).length
})

const selectAllExportKeys = () => {
  exportCheckedKeys.value = collectAllLeafKeys(exportTreeSource.value)
}

type ExportResult = 'success' | 'cancelled' | 'empty' | 'error'

const exportAssetsByKeys = async (checkedKeys: string[]): Promise<ExportResult> => {
  const leaves = resolveCheckedLeafNodes(exportTreeSource.value, new Set(checkedKeys))
  if (leaves.length === 0) {
    message.warning(t('personal.exportNoData'))
    return 'empty'
  }

  try {
    const allAssets = toExportPayloads(leaves)
    const dataStr = JSON.stringify(allAssets, null, 2)
    const fileName = `chaterm-assets-${new Date().toISOString().split('T')[0]}.json`

    const filePath = await (window as any).api.openSaveDialog({ fileName })
    if (!filePath) {
      return 'cancelled'
    }

    await (window as any).api.writeLocalFile(filePath, dataStr)
    message.success(t('personal.exportSuccess', { count: allAssets.length }))
    return 'success'
  } catch (error) {
    logger.error('Export assets error', { error: error })
    message.error(t('personal.exportError'))
    return 'error'
  }
}

// Auto-expand matched groups when search value changes so results are visible.
watch(exportSearchValue, (val) => {
  if (!showExportModal.value) return
  if (val.trim()) {
    exportExpandedKeys.value = collectAllGroupKeys(filteredExportTree.value)
  } else {
    exportExpandedKeys.value = collectAllGroupKeys(exportTreeSource.value)
  }
})

const handleExportAssets = () => {
  if (countExportableLeaves(assetGroups.value) === 0) {
    message.warning(t('personal.exportNoData'))
    return
  }
  exportCheckedKeys.value = []
  exportSearchValue.value = ''
  exportExpandedKeys.value = collectAllGroupKeys(exportTreeSource.value)
  showExportModal.value = true
}

const handleExportModalOk = async () => {
  const result = await exportAssetsByKeys(exportCheckedKeys.value)
  if (result === 'success') {
    showExportModal.value = false
  }
}

const handleExportModalCancel = () => {
  exportCheckedKeys.value = []
  exportSearchValue.value = ''
  exportExpandedKeys.value = []
  showExportModal.value = false
}

// Handle file import
const handleImportFile = async (data: { file: File; type: string }) => {
  try {
    let parsedSessions: ParsedSession[] = []

    // Select parser based on file type
    if (data.type === 'xshell') {
      // Check if it's an XTS file
      if (data.file.name.toLowerCase().endsWith('.xts')) {
        parsedSessions = await parseXShellXTS(data.file)
      } else {
        // Other XShell formats (CSV, XSH)
        const content = await readFileContent(data.file)
        parsedSessions = parseXShellFile(content, data.file.name)
      }
    } else if (data.type === 'securecrt') {
      const content = await readFileContent(data.file)
      parsedSessions = parseSecureCRTFile(content, data.file.name)
    } else if (data.type === 'mobaxterm') {
      const content = await readFileContent(data.file)
      parsedSessions = parseMobaXtermFile(content, data.file.name)
    }

    if (parsedSessions.length === 0) {
      message.warning(t('personal.importNoData'))
      return
    }

    // Convert to Chaterm format
    const convertedAssets = convertToAssetFormat(parsedSessions)

    // Show password warning for third-party tools
    if (data.type !== 'chaterm') {
      notification.warning({
        message: t('personal.importPasswordWarningTitle'),
        description: t('personal.importPasswordWarningDesc'),
        duration: 8,
        placement: 'topRight'
      })
    }

    // Import directly without showing preview dialog
    await handleImportAssets(convertedAssets)

    // Remind again after successful import
    if (data.type !== 'chaterm') {
      message.info(t('personal.importSuccessNeedPassword', { count: convertedAssets.length }))
    }
  } catch (error) {
    logger.error('File parsing error', { error: error })
    message.error(t('personal.importParseError'))
  }
}

// File reading helper function
const readFileContent = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => resolve(e.target?.result as string)
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsText(file, 'utf-8')
  })
}

// XShell file parser
const parseXShellFile = (content: string, fileName: string): ParsedSession[] => {
  const fileExtension = fileName.split('.').pop()?.toLowerCase()

  if (fileExtension === 'xsh') {
    return parseXShellXSH(content)
  }
  // XTS files are handled separately by parseXShellXTS, not here
  return []
}

// XShell XSH parser
const parseXShellXSH = (content: string): ParsedSession[] => {
  const sessions: ParsedSession[] = []

  // Check if it's a single XSH file format (contains [SessionInfo])
  if (content.includes('[SessionInfo]') && content.includes('Xshell session file')) {
    // This is a single XSH session file
    const session = parseXShellXSHContent(content, 'session')
    if (session.host && session.username) {
      sessions.push(session)
    }
    return sessions
  }

  // Original multi-session parsing logic (backward compatible)
  const lines = content.split('\n')
  let currentSession: Partial<ParsedSession> = {}
  let sessionCount = 0

  for (const line of lines) {
    const trimmedLine = line.trim()

    // XShell uses [CONNECTION] to identify new sessions
    if (trimmedLine === '[CONNECTION]') {
      // Save previous session
      if (currentSession.host && currentSession.username) {
        sessions.push(currentSession as ParsedSession)
      }
      sessionCount++
      currentSession = {
        name: `Session ${sessionCount}` // Default name, may be overwritten later
      }
    } else if (trimmedLine.includes('=')) {
      const [key, value] = trimmedLine.split('=', 2)
      const cleanKey = key.trim()
      const cleanValue = value.trim()

      switch (cleanKey) {
        case 'Host':
          currentSession.host = cleanValue
          currentSession.name = cleanValue // Use hostname as session name
          break
        case 'Port':
          currentSession.port = parseInt(cleanValue) || 22
          break
        case 'UserName':
          currentSession.username = cleanValue
          break
        case 'Method':
          currentSession.authType = cleanValue === 'PUBLICKEY' ? 'keyBased' : 'password'
          break
        case 'PrivateKeyFile':
          if (cleanValue) {
            currentSession.keyFile = cleanValue
            currentSession.authType = 'keyBased'
          }
          break
      }
    }
  }

  // Add the last session
  if (currentSession.host && currentSession.username) {
    sessions.push(currentSession as ParsedSession)
  }

  return sessions
}

// XShell XTS parser (directly handles ZIP format)
const parseXShellXTS = async (file: File): Promise<ParsedSession[]> => {
  const sessions: ParsedSession[] = []

  try {
    // Read file as ArrayBuffer
    const arrayBuffer = await file.arrayBuffer()
    const uint8Array = new Uint8Array(arrayBuffer)

    // Check ZIP file header (50 4B 03 04)
    if (uint8Array[0] === 0x50 && uint8Array[1] === 0x4b && uint8Array[2] === 0x03 && uint8Array[3] === 0x04) {
      // Process ZIP file through main process
      const api = window.api as any
      const zipData = Array.from(uint8Array)
      const result = await api.parseXtsFile({ data: zipData, fileName: file.name })

      if (result && result.success && result.sessions) {
        const parsedSessions = result.sessions.map((session: any) => ({
          name: session.name,
          host: session.host,
          port: session.port || 22,
          username: session.username,
          password: session.password || '',
          authType: session.authType || 'password',
          protocol: session.protocol || 'SSH',
          groupName: session.groupName
        }))

        if (parsedSessions.length > 0) {
          message.success(t('personal.xtsParseSuccess', { count: parsedSessions.length }))
        } else {
          message.warning(t('personal.xtsNoSessions'))
        }

        return parsedSessions
      } else {
        throw new Error(result?.error || 'Failed to parse XTS file')
      }
    } else {
      // Not a ZIP file, might be text format
      const content = new TextDecoder().decode(uint8Array)
      const lines = content.split('\n')

      // Find possible connection information
      for (const line of lines) {
        const trimmedLine = line.trim()

        // Find IP address pattern
        const ipMatch = trimmedLine.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/g)
        const portMatch = trimmedLine.match(/:(\d+)/)
        const userMatch = trimmedLine.match(/user[=:]([^\s,;]+)/i)

        if (ipMatch && ipMatch.length > 0) {
          const host = ipMatch[0]
          const port = portMatch ? parseInt(portMatch[1]) : 22
          const username = userMatch ? userMatch[1] : 'root'

          // Avoid duplicates
          const existingSession = sessions.find((s) => s.host === host && s.port === port)
          if (!existingSession) {
            sessions.push({
              name: `${host}:${port}`,
              host: host,
              port: port,
              username: username,
              authType: 'password',
              protocol: 'SSH'
            })
          }
        }
      }
    }
  } catch (error) {
    logger.error('Error parsing XTS file', { error: error })
    message.error(t('personal.xtsParseError'))
  }

  return sessions
}

// XShell XSH file parser (for extracted .xsh files)
const parseXShellXSHContent = (content: string, fileName: string): ParsedSession => {
  const session: Partial<ParsedSession> = {}
  const lines = content.split('\n')

  // Extract session name from filename (remove .xsh extension)
  session.name = fileName.replace('.xsh', '')

  for (const line of lines) {
    const trimmedLine = line.trim()

    if (trimmedLine.includes('=')) {
      const [key, value] = trimmedLine.split('=', 2)
      const cleanKey = key.trim()
      const cleanValue = value.trim()

      switch (cleanKey) {
        case 'Host':
          session.host = cleanValue
          // If session name is an IP address, use hostname as a more friendly name
          if (session.name === fileName.replace('.xsh', '') && cleanValue !== session.name) {
            session.name = cleanValue
          }
          break
        case 'Port':
          session.port = parseInt(cleanValue) || 22
          break
        case 'UserName':
          session.username = cleanValue
          break
        case 'Password':
          // XShell passwords are usually encrypted, only check if it exists
          if (cleanValue && cleanValue !== '') {
            session.password = '' // Don't save encrypted password, user needs to re-enter
          }
          break
        case 'Protocol':
          session.protocol = cleanValue
          break
        case 'Description':
          // If there's a description, it can be used as a supplement to the session name
          if (cleanValue && cleanValue !== 'Xshell session file') {
            session.name = cleanValue
          }
          break
      }
    }
  }

  // Set default values
  if (!session.port) session.port = 22
  if (!session.protocol) session.protocol = 'SSH'
  if (!session.authType) {
    session.authType = 'password' // Default password authentication
  }

  return session as ParsedSession
}

// SecureCRT file parser
const parseSecureCRTFile = (content: string, fileName: string): ParsedSession[] => {
  const fileExtension = fileName.split('.').pop()?.toLowerCase()

  if (fileExtension === 'ini') {
    return parseSecureCRTINI(content, fileName)
  } else if (fileExtension === 'xml') {
    return parseSecureCRTXML(content)
  }
  return []
}

// SecureCRT INI parser
const parseSecureCRTINI = (content: string, fileName: string): ParsedSession[] => {
  const sessions: ParsedSession[] = []
  const lines = content.split('\n')

  // Default to using filename as initial session name (for single file import)
  let currentSession: Partial<ParsedSession> = {
    name: fileName.replace(/\.ini$/i, '')
  }

  for (const line of lines) {
    const trimmedLine = line.trim()
    if (!trimmedLine) continue

    // Detect session section [Sessions\SessionName]
    // Note: Single file import may not have this section, or format may differ
    if (trimmedLine.startsWith('[Sessions\\') && trimmedLine.endsWith(']')) {
      // If previous session is valid, save it first
      if (currentSession.host) {
        if (!currentSession.username) currentSession.username = 'root'
        sessions.push(currentSession as ParsedSession)
      }
      // Start new session
      currentSession = {
        name: trimmedLine.slice(10, -1) // Remove [Sessions\ and ]
      }
    } else if (trimmedLine.includes('=')) {
      const equalIndex = trimmedLine.indexOf('=')
      const rawKey = trimmedLine.substring(0, equalIndex).trim()
      const rawValue = trimmedLine.substring(equalIndex + 1).trim()

      // Process Key: remove S:, D: prefix, remove quotes
      // Example: S:"Hostname"=10.0.0.1 -> Hostname
      const key = rawKey.replace(/^[SD]:/, '').replace(/"/g, '')
      // Process Value: remove quotes
      const value = rawValue.replace(/"/g, '')

      switch (key) {
        case 'Hostname':
          currentSession.host = value
          break
        case 'Port':
          // SecureCRT port may be hexadecimal (00000016) or decimal
          // Usually hexadecimal starts with 00 and is longer
          if (value.length > 5 && value.startsWith('00')) {
            currentSession.port = parseInt(value, 16) || 22
          } else {
            currentSession.port = parseInt(value) || 22
          }
          break
        case 'Username':
          currentSession.username = value
          break
        case 'Protocol Name':
          currentSession.protocol = value
          break
        case 'Auth Method':
          // "PublicKey", "Password", "Keyboard Interactive"
          // Only set auth type if no key file detected, to avoid overwriting keyBased
          if (!currentSession.keyFile) {
            currentSession.authType = value.toLowerCase().includes('publickey') ? 'keyBased' : 'password'
          }
          break
        case 'Identity Filename V2':
          if (value) {
            currentSession.keyFile = value
            currentSession.authType = 'keyBased'
          }
          break
      }
    }
  }

  // Add the last session
  if (currentSession.host) {
    if (!currentSession.username) currentSession.username = 'root'
    sessions.push(currentSession as ParsedSession)
  }

  return sessions
}

// SecureCRT XML parser (handles real format)
const parseSecureCRTXML = (content: string): ParsedSession[] => {
  const sessions: ParsedSession[] = []

  try {
    // SecureCRT uses <key name="SessionName"> format
    const sessionMatches = content.match(/<key name="[^"]*"[^>]*>[\s\S]*?<\/key>/gi)

    if (sessionMatches) {
      for (const sessionXml of sessionMatches) {
        // Extract session name
        const nameMatch = sessionXml.match(/<key name="([^"]*)"/)
        if (!nameMatch || nameMatch[1] === 'Sessions') continue // Skip root node

        const sessionName = nameMatch[1]

        // Extract each field
        const hostMatch = sessionXml.match(/<string name="Hostname">([^<]*)<\/string>/i)
        const portMatch = sessionXml.match(/<dword name="Port">(\d+)<\/dword>/i)
        const usernameMatch = sessionXml.match(/<string name="Username">([^<]*)<\/string>/i)
        const authMatch = sessionXml.match(/<string name="Auth Method">([^<]*)<\/string>/i)
        const keyFileMatch = sessionXml.match(/<string name="Identity Filename V2">([^<]*)<\/string>/i)

        if (hostMatch && usernameMatch) {
          const authMethod = authMatch?.[1] || 'Password'
          const keyFilePath = keyFileMatch?.[1]

          // If Identity Filename V2 exists, force keyBased
          // Otherwise determine based on Auth Method
          let authType: 'password' | 'keyBased'
          if (keyFilePath && keyFilePath.trim() !== '') {
            authType = 'keyBased'
          } else {
            authType = authMethod.toLowerCase().includes('key') ? 'keyBased' : 'password'
          }

          sessions.push({
            name: sessionName,
            host: hostMatch[1],
            port: parseInt(portMatch?.[1] || '22'),
            username: usernameMatch[1],
            authType: authType,
            keyFile: keyFilePath || undefined,
            protocol: 'SSH'
          })
        }
      }
    }
  } catch (error) {
    logger.error('Error parsing SecureCRT XML', { error: error })

    // Fallback to simple parsing (compatible with other formats)
    const simpleMatches = content.match(/<session[^>]*>[\s\S]*?<\/session>/gi)
    if (simpleMatches) {
      for (const sessionXml of simpleMatches) {
        const nameMatch = sessionXml.match(/<name>(.*?)<\/name>/i)
        const hostMatch = sessionXml.match(/<hostname>(.*?)<\/hostname>/i)
        const portMatch = sessionXml.match(/<port>(.*?)<\/port>/i)
        const usernameMatch = sessionXml.match(/<username>(.*?)<\/username>/i)

        if (hostMatch && usernameMatch) {
          sessions.push({
            name: nameMatch?.[1] || hostMatch[1],
            host: hostMatch[1],
            port: parseInt(portMatch?.[1] || '22'),
            username: usernameMatch[1],
            authType: 'password',
            protocol: 'SSH'
          })
        }
      }
    }
  }

  return sessions
}

// MobaXterm file parser
const parseMobaXtermFile = (content: string, fileName: string): ParsedSession[] => {
  const fileExtension = fileName.split('.').pop()?.toLowerCase()

  if (fileExtension === 'mxtsessions' || fileName.includes('mobaxterm')) {
    return parseMobaXtermINI(content)
  }
  return []
}

// MobaXterm INI parser
const parseMobaXtermINI = (content: string): ParsedSession[] => {
  const sessions: ParsedSession[] = []
  const lines = content.split('\n')

  for (const line of lines) {
    const trimmedLine = line.trim()

    // Skip empty lines and [Bookmarks] section
    if (!trimmedLine || trimmedLine === '[Bookmarks]' || trimmedLine.startsWith('SubRep=') || trimmedLine.startsWith('ImgNum=')) {
      continue
    }

    // Detect if it's bookmark section format [Bookmarks_N]
    if (trimmedLine.match(/^\[Bookmarks_\d+\]$/)) {
      continue
    }

    // Parse MobaXterm encoded format
    // Format: IP=#109#0%IP%PORT%USERNAME%%-1%-1%%%PORT%%...
    if (trimmedLine.includes('=#109#0%') || trimmedLine.includes('=')) {
      try {
        const session = parseMobaXtermEncodedLine(trimmedLine)
        if (session) {
          sessions.push(session)
        }
      } catch (error) {
        logger.warn('Failed to parse MobaXterm line', { line: trimmedLine, error: error })
        continue
      }
    }
  }

  return sessions
}

// Parse MobaXterm encoded line
const parseMobaXtermEncodedLine = (line: string): ParsedSession | null => {
  try {
    // Split key-value pair
    const [sessionName, encodedData] = line.split('=', 2)
    if (!encodedData) return null

    // MobaXterm format detailed analysis:
    // #109#0%HOST%PORT%USERNAME%PASSWORD%DOMAIN%GATEWAY_HOST%GATEWAY_PORT%GATEWAY_USER%GATEWAY_PASS%ACTUAL_PORT%FLAGS%...
    if (encodedData.startsWith('#109#0%')) {
      const parts = encodedData.substring(7).split('%') // Remove #109#0% prefix

      if (parts.length >= 3) {
        const host = parts[0] || sessionName.trim() // Field 0: host address
        const username = parts[2] || 'root' // Field 2: username
        const password = parts[3] || '' // Field 3: password
        const gatewayHost = parts[5] || '' // Field 5: gateway host
        const gatewayPort = parts[6] || '' // Field 6: gateway port
        const gatewayUser = parts[7] || '' // Field 7: gateway user
        const gatewayPass = parts[8] || '' // Field 8: gateway password
        const actualPort = parts[9] || parts[1] || '22' // Field 9: actual port (may be duplicated)

        // Check if gateway/jump server is used
        const needProxy = !!(gatewayHost && gatewayHost !== '-1')

        // Check authentication method
        let authType: 'password' | 'keyBased' = 'password'
        let keyFile = ''

        // Iterate through all fields to find key file path
        // MobaXterm usually uses _ProfileDir_ prefix, or in specific positions
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i]
          if (!part || part === '-1') continue

          // Check if it starts with _ProfileDir_
          if (part.startsWith('_ProfileDir_')) {
            keyFile = part
            authType = 'keyBased'
            break
          }

          // Check common key file extensions (as fallback)
          if (i > 9 && (part.endsWith('.pem') || part.endsWith('.ppk') || part.includes('id_rsa'))) {
            keyFile = part
            authType = 'keyBased'
            break
          }
        }

        // Check if there's a valid host and username
        if (host && username && host !== '-1' && username !== '-1') {
          return {
            name: sessionName.trim(),
            host: host,
            port: parseInt(actualPort) || parseInt(parts[1]) || 22,
            username: username,
            password: password && password !== '-1' ? password : '',
            authType: authType,
            keyFile: keyFile || undefined,
            protocol: 'SSH',
            // If there's gateway information, it can be handled here
            ...(needProxy && {
              proxyHost: gatewayHost,
              proxyPort: parseInt(gatewayPort) || 22,
              proxyUser: gatewayUser !== '-1' ? gatewayUser : '',
              proxyPass: gatewayPass !== '-1' ? gatewayPass : ''
            })
          }
        }
      }
    }

    // Try to parse other MobaXterm formats
    if (encodedData.startsWith('#')) {
      // Might be other session types (RDP, VNC, etc.), skip for now
      return null
    }

    // Try to parse traditional INI format (if exists)
    if (line.includes('SessionName=') || line.includes('ServerHost=')) {
      return parseMobaXtermTraditionalINI(line)
    }

    return null
  } catch (error) {
    logger.error('Error parsing MobaXterm encoded line', { error: error })
    return null
  }
}

// Parse traditional INI format MobaXterm line (fallback method)
const parseMobaXtermTraditionalINI = (line: string): ParsedSession | null => {
  const session: Partial<ParsedSession> = {}

  if (line.includes('SessionName=')) {
    const match = line.match(/SessionName=([^%\s]+)/)
    if (match) session.name = match[1]
  }

  if (line.includes('ServerHost=')) {
    const match = line.match(/ServerHost=([^%\s]+)/)
    if (match) session.host = match[1]
  }

  if (line.includes('UserName=')) {
    const match = line.match(/UserName=([^%\s]+)/)
    if (match) session.username = match[1]
  }

  if (line.includes('PortNum=')) {
    const match = line.match(/PortNum=(\d+)/)
    if (match) session.port = parseInt(match[1]) || 22
  }

  if (session.host && session.username) {
    return {
      name: session.name || session.host,
      host: session.host,
      port: session.port || 22,
      username: session.username,
      authType: 'password',
      protocol: 'SSH'
    }
  }

  return null
}

// Data converter
const convertToAssetFormat = (sessions: ParsedSession[]): any[] => {
  return sessions.map((session) => ({
    username: session.username,
    password: session.password || '',
    ip: session.host,
    label: session.name || session.host,
    group_name: session.groupName || t('personal.defaultGroup'),
    auth_type: session.authType,
    keyChain: undefined, // Need to handle based on keyFile
    port: session.port || 22,
    asset_type: 'person',
    needProxy: !!(session.proxyHost && session.proxyHost !== '-1'),
    proxyName: session.proxyHost && session.proxyHost !== '-1' ? `${session.proxyHost}:${session.proxyPort || 22}` : ''
  }))
}

const handleAuthChange = (authType: string) => {
  if (authType === 'keyBased') {
    getkeyChainData()
  } else if (authType === 'passwordCredential') {
    getPasswordChainData()
  }
}

const getkeyChainData = () => {
  const api = window.api as any
  api.getKeyChainSelect().then((res) => {
    keyChainOptions.value = res?.data?.keyChain || []
  })
}

const getPasswordChainData = () => {
  const api = window.api as any
  api.getPasswordChainSelect().then((res) => {
    passwordChainOptions.value = res?.data?.passwordChain || []
  })
}

const getProxyConfigData = async () => {
  try {
    const savedConfig = await userConfigStore.getConfig()
    if (savedConfig) {
      const savedConfigProxyConfig = savedConfig.sshProxyConfigs || []
      sshProxyConfigs.value = savedConfigProxyConfig.map((config) => ({
        key: config.name,
        label: config.name
      }))
    }
  } catch (error) {
    logger.error('Failed to load config', { error: error })
    notification.error({
      message: t('user.loadConfigFailed'),
      description: t('user.loadConfigFailedDescription')
    })
  }
}

const getAssetGroup = () => {
  const api = window.api as any
  api.getAssetGroup().then((res) => {
    defaultGroups.value = res.data.groups
  })
}

const addKeychain = () => {
  eventBus.emit('openUserTab', 'keyManagement')
}

const isSubmitting = ref(false)

const handleFormSubmit = async (data: AssetFormData) => {
  isSubmitting.value = true
  try {
    if (isEditMode.value) {
      await handleSaveAsset(data)
    } else {
      await handleCreateAsset(data)
    }
  } catch (error) {
    logger.error('Form submission error', { error: error })
  } finally {
    isSubmitting.value = false
  }
}

const handleCreateAsset = async (data: AssetFormData) => {
  try {
    let groupName = data.group_name
    if (Array.isArray(groupName) && groupName.length > 0) {
      groupName = groupName[0]
    }

    const cleanForm = {
      username: data.username,
      password: data.auth_type === 'passwordCredential' ? '' : data.password,
      ip: data.ip,
      label: data.label || data.ip,
      group_name: groupName,
      auth_type: data.auth_type,
      keyChain: data.auth_type === 'password' ? undefined : data.keyChain,
      port: data.port,
      asset_type: data.asset_type,
      needProxy: data.needProxy,
      proxyName: data.proxyName,
      jumpHostUuid: data.jumpHostUuid || '',
      colorTag: data.colorTag || ''
    }

    const api = window.api as any
    const result = await api.createAsset({ form: cleanForm })

    if (result && result.data && result.data.message === 'success') {
      message.success(t('personal.createSuccess'))
      resetForm()
      isRightSectionVisible.value = false
      getAssetList()
      eventBus.emit('LocalAssetMenu')
      if (onboardingStore.activeTour === 'addAndConnectHost') {
        onboardingStore.setActiveStepIndex(5)
      }
    } else {
      throw new Error('Failed to create asset')
    }
  } catch (error) {
    logger.error('Create asset error', { error: error })
    message.error(t('personal.createError'))
  }
}

const handleSaveAsset = async (data: AssetFormData) => {
  if (!editingAssetUUID.value) {
    message.error(t('personal.missingAssetId'))
    return
  }

  try {
    let groupName = data.group_name
    if (Array.isArray(groupName) && groupName.length > 0) {
      groupName = groupName[0]
    }

    const cleanForm = {
      uuid: editingAssetUUID.value,
      username: data.username,
      password: data.auth_type === 'passwordCredential' ? '' : data.password,
      ip: data.ip,
      label: data.label || data.ip,
      group_name: groupName,
      auth_type: data.auth_type,
      keyChain: data.auth_type === 'password' ? undefined : data.keyChain,
      port: data.port,
      asset_type: data.asset_type,
      needProxy: data.needProxy,
      proxyName: data.proxyName,
      jumpHostUuid: data.jumpHostUuid || '',
      colorTag: data.colorTag || ''
    }

    const api = window.api as any
    const res = await api.updateAsset({ form: cleanForm })

    if (res?.data?.message === 'success') {
      message.success(t('personal.saveSuccess'))
      isRightSectionVisible.value = false
      getAssetList()
      eventBus.emit('LocalAssetMenu')
    } else {
      throw new Error('保存失败')
    }
  } catch (e: any) {
    message.error(e.message || t('personal.saveError'))
  }
}

const getAssetList = async () => {
  const api = window.api as any
  try {
    const res = await api.getLocalAssetRoute({ searchType: 'assetConfig', params: [] })
    if (res && res.data) {
      const data = res.data.routers || []
      assetGroups.value = data as AssetNode[]
    } else {
      assetGroups.value = []
    }
  } catch {
    logger.error('Failed to get asset list', { event: 'assetConfig.list.failed' })
  }
}

onMounted(() => {
  getAssetList()
  getkeyChainData()
  getPasswordChainData()
  getProxyConfigData()
  eventBus.on('keyChainUpdated', () => {
    getkeyChainData()
    getPasswordChainData()
  })
  eventBus.on('sshProxyConfigsUpdated', () => {
    getProxyConfigData()
  })
  eventBus.on('onboarding:openAssetCreate', openNewPanel)
  eventBus.on('onboarding:showAssetImportHelp', handleShowAssetImportHelp)
  // Listen to language change event, reload asset data
  eventBus.on('languageChanged', () => {
    logger.info('Language changed in asset config, refreshing asset list')
    getAssetList()
    eventBus.emit('LocalAssetMenu') // Notify workspace component to refresh as well
  })
})

onBeforeUnmount(() => {
  eventBus.off('keyChainUpdated')
  eventBus.off('sshProxyConfigsUpdated')
  eventBus.off('onboarding:openAssetCreate')
  eventBus.off('onboarding:showAssetImportHelp')
  eventBus.off('languageChanged')
})

watch(isRightSectionVisible, (val) => {
  if (!val) {
    resetForm()
    isEditMode.value = false
    editingAssetUUID.value = null
  }
})
</script>

<style lang="less" scoped>
.asset-config-container {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.split-layout {
  display: flex;
  width: 100%;
  height: 100%;
  position: relative;
  flex: 1;
  overflow: hidden;
  justify-content: flex-start;
}

.left-section {
  flex: 1 1 auto;
  position: relative;
  padding: 10px;
  overflow-y: auto;
  background-color: var(--bg-color);
  width: 100%;
  scrollbar-width: thin;
  scrollbar-color: var(--border-color-light) transparent;
}

.right-section {
  flex: 0 0 30%;
  background: var(--bg-color);
  border-left: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  transition:
    flex var(--motion-duration-slow) var(--motion-ease),
    width var(--motion-duration-slow) var(--motion-ease),
    max-width var(--motion-duration-slow) var(--motion-ease),
    min-width var(--motion-duration-slow) var(--motion-ease),
    opacity var(--motion-duration-slow) var(--motion-ease),
    visibility var(--motion-duration-slow) var(--motion-ease);
  height: 100%;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 0;
  overflow: hidden;
  max-width: 30%;
  min-width: 300px;
}

.right-section.collapsed {
  flex: 0 0 0 !important;
  width: 0 !important;
  max-width: 0 !important;
  min-width: 0 !important;
  flex: 0 !important;
  border-left: 0 !important;
  padding: 0;
  margin: 0;
  opacity: 0;
  visibility: hidden;
  overflow: hidden;
  pointer-events: none;
}
</style>

<style lang="less">
.ant-modal-wrap .ant-modal.export-assets-modal {
  .ant-modal-content,
  .ant-modal-body,
  .ant-modal-header,
  .ant-modal-footer {
    background-color: var(--bg-color-senary) !important;
  }

  .ant-modal-close {
    color: var(--text-color-secondary) !important;
    &:hover {
      color: var(--text-color) !important;
    }
  }

  .export-modal-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .export-modal-tip {
    margin: 0;
    color: var(--text-color-secondary) !important;
    font-size: var(--font-size-xs);
  }

  .export-modal-toolbar {
    display: flex;
    align-items: center;
    gap: 8px;

    .export-modal-search {
      flex: 1;
    }

    .ant-input-affix-wrapper,
    .ant-input {
      background-color: var(--bg-color-quinary) !important;
      border-color: var(--border-color) !important;
      color: var(--text-color) !important;

      &::placeholder {
        color: var(--text-color-tertiary) !important;
      }

      &:hover {
        border-color: var(--text-color-secondary) !important;
      }

      &:focus,
      &.ant-input-focused {
        border-color: var(--primary-color) !important;
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 20%, transparent) !important;
      }
    }

    .ant-input-affix-wrapper .ant-input {
      background-color: transparent !important;
      border: none !important;
      box-shadow: none !important;
    }

    .ant-btn {
      background-color: var(--bg-color-quinary) !important;
      border-color: var(--border-color) !important;
      color: var(--text-color) !important;

      &:hover {
        color: var(--primary-color) !important;
        border-color: var(--primary-color) !important;
      }
    }
  }

  .export-modal-tree-wrap {
    max-height: 320px;
    overflow: auto;
    border: 1px solid var(--border-color) !important;
    border-radius: var(--radius-sm);
    padding: 6px 8px;
    background-color: var(--bg-color-senary) !important;
  }

  .ant-tree {
    background-color: transparent !important;
    color: var(--text-color) !important;

    .ant-tree-treenode {
      padding: 2px 0;
    }

    .ant-tree-node-content-wrapper {
      color: var(--text-color) !important;
      background-color: transparent !important;
      transition: background-color var(--motion-duration-fast) var(--motion-ease);

      &:hover {
        background-color: rgba(255, 255, 255, 0.06) !important;
      }

      &.ant-tree-node-selected {
        background-color: color-mix(in srgb, var(--primary-color) 18%, transparent) !important;
        color: var(--text-color) !important;
      }
    }

    .ant-tree-switcher {
      color: var(--text-color-secondary) !important;
    }

    .ant-tree-checkbox-inner {
      background-color: var(--bg-color-quinary) !important;
      border-color: var(--border-color) !important;
    }

    .ant-tree-checkbox-checked .ant-tree-checkbox-inner,
    .ant-tree-checkbox-indeterminate .ant-tree-checkbox-inner {
      background-color: var(--primary-color) !important;
      border-color: var(--primary-color) !important;
    }

    .ant-tree-checkbox-disabled .ant-tree-checkbox-inner {
      background-color: var(--bg-color-secondary) !important;
      border-color: var(--border-color) !important;
    }

    .ant-tree-title {
      color: var(--text-color) !important;
    }
  }

  .export-modal-empty {
    padding: 24px 0;
    text-align: center;
    color: var(--text-color-secondary) !important;
    font-size: var(--font-size-sm);
  }

  .export-modal-count {
    text-align: right;
    font-size: var(--font-size-xs);
    color: var(--text-color-secondary) !important;
  }

  .ant-modal-footer {
    border-top: 1px solid var(--border-color) !important;
    .ant-btn {
      background-color: var(--bg-color-quinary) !important;
      border-color: var(--border-color) !important;
      color: var(--text-color) !important;

      &:hover:not([disabled]) {
        color: var(--primary-color) !important;
        border-color: var(--primary-color) !important;
      }

      &[disabled] {
        color: var(--text-color-tertiary) !important;
        background-color: var(--bg-color-secondary) !important;
        border-color: var(--border-color) !important;
      }
    }

    .ant-btn-primary:not([disabled]) {
      background-color: var(--primary-color) !important;
      border-color: var(--primary-color) !important;
      color: #fff !important;

      &:hover {
        background-color: var(--primary-color-hover) !important;
        border-color: var(--primary-color-hover) !important;
        color: #fff !important;
      }
    }
  }
}
</style>
