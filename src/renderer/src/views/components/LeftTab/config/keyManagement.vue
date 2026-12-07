<template>
  <div
    class="keychain-config-container"
    @keydown="handleSearchShortcut"
  >
    <div class="split-layout">
      <div class="left-section">
        <div class="credential-toolbar">
          <a-input
            ref="searchInputRef"
            v-model:value="searchValue"
            :placeholder="t('common.search')"
            allow-clear
            class="search-input"
          >
            <template #prefix>
              <search-outlined />
            </template>
            <template #suffix>
              <kbd class="search-shortcut">{{ searchShortcut }}</kbd>
            </template>
          </a-input>
          <a-button
            type="primary"
            size="small"
            class="new-credential-button"
            @click="openNewPanel"
          >
            <template #icon>
              <PlusOutlined />
            </template>
            {{ t('keyChain.newCredential') }}
          </a-button>
        </div>
        <div
          v-if="keyChainList.length > 0"
          class="view-filters"
        >
          <button
            v-for="option in typeOptions"
            :key="option.value"
            type="button"
            class="view-filter"
            :class="{ active: typeFilter === option.value }"
            @click="typeFilter = option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <!-- Keychain list -->
        <div class="keychain-list-container">
          <div
            class="keychain-cards"
            @keydown="handleCardNavigation"
          >
            <div
              v-for="item in filteredKeyChainList"
              :key="item.key_chain_id"
              class="keychain-card"
              :class="{ active: isRightSectionVisible && editingKeyChainId === item.key_chain_id }"
              tabindex="0"
              @contextmenu.prevent="showContextMenu($event, item)"
              @click="handleEdit(item)"
              @keydown.enter.self.prevent="handleEdit(item)"
            >
              <div class="keychain-icon">
                <LockOutlined v-if="isPasswordChain(item)" />
                <!-- Drawn here because the Ant Design key glyph reads as a magnifier at this size -->
                <svg
                  v-else
                  class="key-glyph"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle
                    cx="7.5"
                    cy="15.5"
                    r="4.5"
                  />
                  <path d="M10.7 12.3 20 3M16.5 6.5l3 3M13.5 9.5l2.5 2.5" />
                </svg>
              </div>
              <div class="keychain-info">
                <div
                  class="keychain-name"
                  :title="item.chain_name"
                >
                  <template
                    v-for="(segment, index) in splitHighlight(item.chain_name, searchValue)"
                    :key="index"
                  >
                    <mark
                      v-if="segment.match"
                      class="keychain-highlight"
                      >{{ segment.text }}</mark
                    >
                    <template v-else>{{ segment.text }}</template>
                  </template>
                </div>
                <div class="keychain-meta">
                  <span class="keychain-type">{{ getCredentialSummary(item) }}</span>
                  <span class="keychain-usage">
                    {{ item.host_count ? t('keyChain.hostCount', { count: item.host_count }) : t('keyChain.unused') }}
                  </span>
                </div>
              </div>
              <div class="action-buttons">
                <button
                  type="button"
                  class="action-button edit-button"
                  :title="t('common.edit')"
                  @click.stop="handleEdit(item)"
                >
                  <EditOutlined />
                </button>
                <button
                  type="button"
                  class="action-button delete-button"
                  :title="t('common.remove')"
                  @click.stop="handleRemove(item)"
                >
                  <DeleteOutlined />
                </button>
              </div>
            </div>
          </div>

          <EmptyState
            v-if="filteredKeyChainList.length === 0"
            :title="isFiltered ? t('common.noSearchResults') : t('keyChain.noCredentials')"
          >
            <template #icon>
              <KeyOutlined />
            </template>
            <template
              v-if="!isFiltered"
              #default
            >
              <a-button
                type="primary"
                size="small"
                @click="openNewPanel"
              >
                <template #icon>
                  <PlusOutlined />
                </template>
                {{ t('keyChain.newCredential') }}
              </a-button>
            </template>
          </EmptyState>
        </div>

        <KeyContextMenu
          v-if="contextMenuVisible"
          :visible="contextMenuVisible"
          :position="contextMenuPosition"
          :key-chain="selectedKeyChain"
          @close="closeContextMenu"
          @edit="handleContextMenuEdit"
          @remove="handleContextMenuRemove"
        />
      </div>

      <div
        v-if="isRightSectionVisible"
        ref="panelRef"
        class="right-section"
        :class="{ 'right-section-visible': isRightSectionVisible }"
        @keydown.esc="requestClosePanel"
      >
        <div class="right-section-header">
          <h3 class="panel-title">{{ isEditMode ? t('keyChain.editCredential') : t('keyChain.newCredential') }}</h3>
          <button
            type="button"
            class="panel-close"
            :title="t('common.close')"
            :aria-label="t('common.close')"
            @click="requestClosePanel"
          >
            <CloseOutlined />
          </button>
        </div>

        <div
          class="right-section-content"
          @keydown.enter="handleEnterSubmit"
        >
          <a-form
            :label-col="{ span: 27 }"
            :wrapper-col="{ span: 27 }"
            layout="vertical"
            class="custom-form"
          >
            <a-form-item :label="t('keyChain.credentialType')">
              <a-radio-group
                v-model:value="createForm.credentialType"
                button-style="solid"
                class="segmented-control"
                :disabled="isCredentialTypeLocked"
              >
                <a-radio-button :value="PASSWORD_CHAIN_TYPE">{{ t('keyChain.passwordCredential') }}</a-radio-button>
                <a-radio-button :value="KEY_CREDENTIAL_TYPE">{{ t('keyChain.keyCredential') }}</a-radio-button>
              </a-radio-group>
              <div class="credential-type-hint">
                {{ createForm.credentialType === PASSWORD_CHAIN_TYPE ? t('keyChain.passwordCredentialHint') : t('keyChain.keyCredentialHint') }}
              </div>
            </a-form-item>

            <a-form-item
              :label="t('keyChain.name')"
              required
              :validate-status="validationErrors.label ? 'error' : ''"
              :help="validationErrors.label"
            >
              <a-input
                ref="nameInputRef"
                v-model:value="createForm.label"
                :class="{ 'error-input': validationErrors.label }"
                :placeholder="t('keyChain.namePlaceholder')"
                @input="validateField('label', createForm.label)"
              />
            </a-form-item>

            <template v-if="createForm.credentialType === PASSWORD_CHAIN_TYPE">
              <a-form-item :label="t('keyChain.username')">
                <a-input
                  :key="`password-username-${editingKeyChainId ?? 'new'}`"
                  v-model:value="createForm.username"
                  :placeholder="t('keyChain.usernamePlaceholder')"
                  autocomplete="off"
                />
              </a-form-item>
              <a-form-item
                :label="t('keyChain.password')"
                required
                :validate-status="validationErrors.password ? 'error' : ''"
                :help="validationErrors.password"
              >
                <a-input-password
                  v-model:value="createForm.password"
                  :class="{ 'error-input': validationErrors.password }"
                  :placeholder="t('keyChain.pleaseInputPassword')"
                />
              </a-form-item>
            </template>

            <template v-else>
              <a-form-item
                :label="t('keyChain.privateKey')"
                required
                :validate-status="validationErrors.privateKey ? 'error' : ''"
                :help="validationErrors.privateKey"
              >
                <a-textarea
                  v-model:value="createForm.privateKey"
                  :class="{ 'error-input': validationErrors.privateKey }"
                  :rows="4"
                  :auto-size="{ minRows: 5, maxRows: 8 }"
                  spellcheck="false"
                  autocorrect="off"
                  autocapitalize="off"
                  autocomplete="off"
                  :placeholder="t('keyChain.privateKeyPlaceholder')"
                />
                <div
                  v-if="keySummary"
                  class="key-summary"
                >
                  <span class="key-summary-type">{{ keySummary.type }}</span>
                  <span class="key-summary-fingerprint">{{ keySummary.fingerprint }}</span>
                </div>
              </a-form-item>
              <div
                class="drag-drop-area"
                :class="{ 'drag-over': isDragOver }"
                @dragover.prevent
                @dragenter.prevent="isDragOver = true"
                @dragleave.prevent="isDragOver = false"
                @drop.prevent="handleDrop"
                @click="handleClickUpload"
              >
                <input
                  ref="fileInputRef"
                  type="file"
                  style="display: none"
                  accept=".pem,.key,.txt,.pub,.asc,.crt,.cer,.der,.p12,.pfx,.ssh,.ppk,.gpg"
                  @change="handleFileChange"
                />
                <UploadOutlined class="drag-drop-icon" />
                <div class="drag-drop-text">{{ t('keyChain.keyDrop') }}</div>
              </div>
              <a-form-item
                :label="t('keyChain.publicKey')"
                :validate-status="validationErrors.publicKey ? 'error' : ''"
                :help="validationErrors.publicKey"
              >
                <a-textarea
                  v-model:value="createForm.publicKey"
                  :class="{ 'error-input': validationErrors.publicKey }"
                  :rows="4"
                  :auto-size="{ minRows: 3, maxRows: 8 }"
                  spellcheck="false"
                  autocorrect="off"
                  autocapitalize="off"
                  autocomplete="off"
                  :placeholder="t('keyChain.optional')"
                  @input="validateField('publicKey', createForm.publicKey)"
                />
              </a-form-item>
              <a-form-item
                :label="t('keyChain.passphrase')"
                :validate-status="validationErrors.passphrase ? 'error' : ''"
                :help="validationErrors.passphrase"
              >
                <a-input-password
                  v-model:value="createForm.passphrase"
                  :class="{ 'error-input': validationErrors.passphrase }"
                  :placeholder="t('keyChain.optional')"
                  @input="validateField('passphrase', createForm.passphrase)"
                />
              </a-form-item>
            </template>
          </a-form>
        </div>

        <div class="connect-button-container">
          <a-button
            type="primary"
            class="connect-button"
            :loading="submitting"
            @click="handleSubmit"
          >
            {{ isEditMode ? t('keyChain.saveCredential') : t('keyChain.createCredential') }}
          </a-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import { ref, onMounted, onBeforeUnmount, reactive, computed, watch, nextTick, h } from 'vue'
import { Modal, message } from 'ant-design-vue'
import {
  EditOutlined,
  DeleteOutlined,
  CloseOutlined,
  SearchOutlined,
  KeyOutlined,
  LockOutlined,
  PlusOutlined,
  UploadOutlined
} from '@ant-design/icons-vue'
import i18n from '@/locales'
import eventBus from '@/utils/eventBus'
import KeyContextMenu from '../components/KeyContextMenu.vue'
import { findCardInDirection, splitHighlight } from '../utils/assetListView'
import { describeKey, type KeySummary } from '../utils/keyFingerprint'

const { t } = i18n.global
const logger = createRendererLogger('config.keyManagement')
const PASSWORD_CHAIN_TYPE = 'PASSWORD'
const KEY_CREDENTIAL_TYPE = 'KEY'

interface KeyChainItem {
  key_chain_id: number
  chain_name: string
  chain_type: string
  private_key?: string
  public_key?: string
  passphrase?: string
  // List-only fields: login user of a password credential, and how many hosts use the credential.
  username?: string
  host_count?: number
}

type CredentialTypeFilter = 'all' | 'password' | 'key'

type KeyChainDetail = KeyChainItem & {
  publicKey?: string
  privateKey?: string
}

const isPasswordChainType = (type?: string | null): boolean => {
  return (
    String(type || '')
      .trim()
      .toUpperCase() === PASSWORD_CHAIN_TYPE
  )
}

const normalizeKeyChainDetail = (raw: KeyChainDetail | null, fallback: KeyChainItem): KeyChainItem | null => {
  if (!raw || raw.key_chain_id == null) {
    return null
  }

  return {
    key_chain_id: raw.key_chain_id,
    chain_name: raw.chain_name ?? fallback.chain_name,
    chain_type: raw.chain_type ?? fallback.chain_type,
    private_key: raw.private_key ?? raw.privateKey,
    public_key: raw.public_key ?? raw.publicKey,
    passphrase: raw.passphrase
  }
}

const keyChainList = ref<KeyChainItem[]>([])
const searchValue = ref('')
const isRightSectionVisible = ref(false)
const isEditMode = ref(false)
const editingKeyChainId = ref<number | null>(null)
const contextMenuVisible = ref(false)
const contextMenuPosition = reactive({ x: 0, y: 0 })
const selectedKeyChain = ref<KeyChainItem | null>(null)
const isDragOver = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const searchInputRef = ref<{ focus: () => void }>()
const nameInputRef = ref<{ focus: () => void }>()
const panelRef = ref<HTMLElement | null>(null)
const submitting = ref(false)
const searchShortcut = /mac/i.test(navigator.platform) ? '\u2318F' : 'Ctrl F'
const typeFilter = ref<CredentialTypeFilter>('all')

interface CreateFormType {
  label: string
  privateKey: string
  publicKey: string
  credentialType: string
  type: string
  passphrase: string
  username: string
  password: string
}

const createForm = reactive<CreateFormType>({
  label: '',
  privateKey: '',
  publicKey: '',
  credentialType: PASSWORD_CHAIN_TYPE,
  type: 'RSA',
  passphrase: '',
  username: '',
  password: ''
})

const validationErrors = reactive({
  label: '',
  publicKey: '',
  passphrase: '',
  password: '',
  privateKey: ''
})

// The form as last opened, to tell whether closing would throw away edits.
let cleanSnapshot = ''
const markClean = () => {
  cleanSnapshot = JSON.stringify(createForm)
}

const resetForm = () => {
  Object.assign(createForm, {
    label: '',
    privateKey: '',
    publicKey: '',
    credentialType: PASSWORD_CHAIN_TYPE,
    type: 'RSA',
    passphrase: '',
    username: '',
    password: ''
  })
  Object.assign(validationErrors, {
    label: '',
    publicKey: '',
    passphrase: '',
    password: '',
    privateKey: ''
  })
}

const isCredentialTypeLocked = computed(() => isEditMode.value)

const isPasswordChain = (item: KeyChainItem | null): boolean => {
  return isPasswordChainType(item?.chain_type)
}

const getCredentialTypeLabel = (type?: string | null): string => {
  return isPasswordChainType(type) ? t('keyChain.passwordCredential') : t('keyChain.keyCredential')
}

watch(
  () => createForm.credentialType,
  () => {
    validationErrors.publicKey = ''
    validationErrors.passphrase = ''
    validationErrors.password = ''
    validationErrors.privateKey = ''
  }
)

watch(
  () => createForm.password,
  () => {
    validationErrors.password = ''
  }
)

watch(
  () => createForm.privateKey,
  () => {
    validationErrors.privateKey = ''
  }
)

// Type and fingerprint of the key being entered, so it can be checked without reading the key text.
const keySummary = ref<KeySummary | null>(null)

watch([() => createForm.privateKey, () => createForm.publicKey], async ([privateKey, publicKey]) => {
  const summary = await describeKey(privateKey, publicKey)
  // Ignore a result that arrives after the key was changed again.
  if (createForm.privateKey === privateKey && createForm.publicKey === publicKey) {
    keySummary.value = summary
  }
})

const validateField = (field: keyof typeof validationErrors, value: string) => {
  if (value.includes(' ')) {
    switch (field) {
      case 'label':
        validationErrors.label = t('keyChain.nameContainsSpace')
        break
      case 'publicKey':
        validationErrors.publicKey = t('keyChain.publicKeyContainsSpace')
        break
      case 'passphrase':
        validationErrors.passphrase = t('keyChain.passphraseContainsSpace')
        break
    }
  } else {
    validationErrors[field] = ''
  }
}

const validateAllFields = () => {
  const isPassword = createForm.credentialType === PASSWORD_CHAIN_TYPE
  validateField('label', createForm.label)
  if (!createForm.label) {
    validationErrors.label = t('common.pleaseInputLabel')
  }
  validationErrors.password = isPassword && !createForm.password ? t('keyChain.pleaseInputPassword') : ''
  validationErrors.privateKey = !isPassword && !createForm.privateKey ? t('common.pleaseInputPrivateKey') : ''
  if (!isPassword) {
    validateField('publicKey', createForm.publicKey)
    validateField('passphrase', createForm.passphrase)
  }

  return !Object.values(validationErrors).some((error) => error !== '')
}

const typeOptions = computed<Array<{ value: CredentialTypeFilter; label: string }>>(() => [
  { value: 'all', label: t('common.all') },
  { value: 'password', label: t('keyChain.passwordCredential') },
  { value: 'key', label: t('keyChain.keyCredential') }
])

const isFiltered = computed(() => !!searchValue.value || typeFilter.value !== 'all')

// "Key credential - ED25519" or "Password credential - root"; the detail is left out when unknown.
const getCredentialSummary = (item: KeyChainItem): string => {
  const detail = isPasswordChain(item) ? item.username : item.chain_type
  return [getCredentialTypeLabel(item.chain_type), detail].filter(Boolean).join(' \u00b7 ')
}

const filteredKeyChainList = computed(() => {
  const ofType =
    typeFilter.value === 'all' ? keyChainList.value : keyChainList.value.filter((item) => isPasswordChain(item) === (typeFilter.value === 'password'))
  if (!searchValue.value.trim()) return ofType

  const lowerCaseInput = searchValue.value.toLowerCase()
  return ofType.filter(
    (item) =>
      item.chain_name.toLowerCase().includes(lowerCaseInput) ||
      (item.username || '').toLowerCase().includes(lowerCaseInput) ||
      String(item.chain_type || '')
        .toLowerCase()
        .includes(lowerCaseInput) ||
      getCredentialTypeLabel(item.chain_type).toLowerCase().includes(lowerCaseInput)
  )
})

const fetchKeyChainList = async () => {
  try {
    const api = window.api as any
    const result = await api.getKeyChainList()
    if (result && result.data && result.data.keyChain) {
      keyChainList.value = result.data.keyChain
    }
  } catch (error) {
    logger.error('Failed to get key list', { error: error })
    message.error(t('keyChain.getKeyListFailed'))
  }
}

const openNewPanel = () => {
  isEditMode.value = false
  editingKeyChainId.value = null
  resetForm()
  markClean()
  isRightSectionVisible.value = true
  nextTick(() => nameInputRef.value?.focus())
}

const requestClosePanel = () => {
  if (JSON.stringify(createForm) === cleanSnapshot) {
    isRightSectionVisible.value = false
    return
  }
  Modal.confirm({
    title: t('common.unsavedChangesTitle'),
    content: t('common.unsavedChangesContent'),
    okText: t('common.discard'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    maskClosable: true,
    onOk: () => {
      isRightSectionVisible.value = false
    }
  })
}

const handleEnterSubmit = (event: KeyboardEvent) => {
  if (event.isComposing || (event.target as HTMLElement).tagName !== 'INPUT') return
  handleSubmit()
}

const handleSubmit = async () => {
  if (submitting.value) return
  if (!validateAllFields()) {
    nextTick(() => panelRef.value?.querySelector<HTMLElement>('.ant-form-item-has-error input, .ant-form-item-has-error textarea')?.focus())
    return
  }
  submitting.value = true
  try {
    await (isEditMode.value ? handleUpdateKeyChain() : handleCreateKeyChain())
  } finally {
    submitting.value = false
  }
}

const showContextMenu = (event: MouseEvent, keyChain: KeyChainItem) => {
  event.preventDefault()
  contextMenuPosition.x = event.clientX
  contextMenuPosition.y = event.clientY
  selectedKeyChain.value = keyChain
  contextMenuVisible.value = true

  const closeMenu = () => {
    contextMenuVisible.value = false
    document.removeEventListener('click', closeMenu)
  }

  setTimeout(() => {
    document.addEventListener('click', closeMenu)
  }, 0)
}

// Cmd/Ctrl+F focuses the credential search while focus is inside this page.
const handleSearchShortcut = (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    searchInputRef.value?.focus()
  }
}

// Arrow keys move focus between credential cards.
const handleCardNavigation = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement
  if (!event.key.startsWith('Arrow') || !target.classList.contains('keychain-card')) return

  const cards = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.keychain-card'))
  const positions = cards.map((card) => {
    const { top, left } = card.getBoundingClientRect()
    return { top, left }
  })
  const next = findCardInDirection(positions, cards.indexOf(target), event.key)
  if (next === -1) return
  event.preventDefault()
  cards[next].focus()
}

const handleEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && contextMenuVisible.value) {
    contextMenuVisible.value = false
  }
}

const closeContextMenu = () => {
  contextMenuVisible.value = false
}

const handleContextMenuEdit = () => {
  if (selectedKeyChain.value) {
    handleEdit(selectedKeyChain.value)
  }
  closeContextMenu()
}

const handleContextMenuRemove = () => {
  if (selectedKeyChain.value) {
    handleRemove(selectedKeyChain.value)
  }
}

const applyKeyChainToForm = (detail: KeyChainItem) => {
  const isPassword = isPasswordChainType(detail.chain_type)

  Object.assign(createForm, {
    label: detail.chain_name || '',
    privateKey: isPassword ? '' : detail.private_key || '',
    publicKey: isPassword ? '' : detail.public_key || '',
    credentialType: isPassword ? PASSWORD_CHAIN_TYPE : KEY_CREDENTIAL_TYPE,
    type: isPassword ? PASSWORD_CHAIN_TYPE : detail.chain_type || 'RSA',
    passphrase: isPassword ? '' : detail.passphrase || '',
    username: isPassword ? detail.public_key || '' : '',
    password: isPassword ? detail.passphrase || '' : ''
  })
}

const handleEdit = async (keyChain: KeyChainItem | null) => {
  if (!keyChain) return
  editingKeyChainId.value = keyChain.key_chain_id

  const api = window.api as any
  let detail: KeyChainItem = keyChain

  try {
    const res = await api.getKeyChainInfo({ id: keyChain.key_chain_id })
    const normalized = normalizeKeyChainDetail(res, keyChain)
    if (normalized) {
      detail = normalized
      logger.info('Loaded keyChain info', { event: 'keychain.loaded', id: detail.key_chain_id })
    } else {
      logger.warn('KeyChain detail missing after load', { event: 'keychain.load_empty', id: keyChain.key_chain_id })
      message.error(t('keyChain.getKeyListFailed'))
    }
  } catch (error) {
    logger.error('Failed to load keychain info', { error: error })
    message.error(t('keyChain.getKeyListFailed'))
  }

  logger.info('KeyChain data for editing', {
    event: 'keychain.edit',
    id: detail.key_chain_id,
    type: detail.chain_type,
    isPassword: isPasswordChainType(detail.chain_type),
    hasUsername: isPasswordChainType(detail.chain_type) ? !!detail.public_key : false
  })

  isEditMode.value = true
  applyKeyChainToForm(detail)
  markClean()
  isRightSectionVisible.value = true
  await nextTick()
}

const handleRemove = (keyChain: KeyChainItem | null) => {
  if (!keyChain) return

  Modal.confirm({
    title: t('keyChain.deleteConfirm'),
    content: h('div', [
      h('p', t('keyChain.deleteConfirmContent', { name: keyChain.chain_name })),
      ...(keyChain.host_count ? [h('p', t('keyChain.deleteInUseWarning', { count: keyChain.host_count }))] : [])
    ]),
    okText: t('common.delete'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    maskClosable: true,
    onOk: async () => {
      try {
        const api = window.api as any
        if (api.deleteKeyChain) {
          const res = await api.deleteKeyChain({ id: keyChain.key_chain_id })
          if (res?.data?.message === 'success') {
            message.success(t('keyChain.deleteSuccess', { name: keyChain.chain_name }))
            fetchKeyChainList()
            eventBus.emit('keyChainUpdated')
          } else {
            message.error(t('keyChain.deleteFailure'))
          }
        } else {
          logger.error('deleteKeyChain API not implemented')
          message.error(t('keyChain.deleteError'))
        }
      } catch (err: any) {
        message.error(t('keyChain.deleteError', { error: err.message || t('ssh.unknownError') }))
      }
    }
  })
}

const handleCreateKeyChain = async () => {
  try {
    const api = window.api as any
    if (api.createKeyChain) {
      const cleanForm = {
        chain_name: createForm.label,
        private_key: createForm.credentialType === PASSWORD_CHAIN_TYPE ? '' : createForm.privateKey,
        public_key: createForm.credentialType === PASSWORD_CHAIN_TYPE ? createForm.username : createForm.publicKey,
        chain_type: createForm.credentialType === PASSWORD_CHAIN_TYPE ? PASSWORD_CHAIN_TYPE : createForm.type,
        passphrase: createForm.credentialType === PASSWORD_CHAIN_TYPE ? createForm.password : createForm.passphrase
      }
      if (createForm.credentialType !== PASSWORD_CHAIN_TYPE) {
        cleanForm.chain_type = detectKeyType(createForm.privateKey, createForm.publicKey)
      }

      const res = await api.createKeyChain({ form: cleanForm })
      if (res?.data?.message === 'success') {
        message.success(t('keyChain.createCredentialSuccess'))
        isRightSectionVisible.value = false
        fetchKeyChainList()
        eventBus.emit('keyChainUpdated')
      } else {
        throw new Error('Creation failed')
      }
    }
  } catch (e: any) {
    message.error(e.message || t('keyChain.createError'))
  }
}

const handleUpdateKeyChain = async () => {
  if (!editingKeyChainId.value) return message.error(t('keyChain.missingKeyId'))

  try {
    const api = window.api as any
    if (api.updateKeyChain) {
      const cleanForm = {
        key_chain_id: editingKeyChainId.value,
        chain_name: createForm.label,
        private_key: createForm.credentialType === PASSWORD_CHAIN_TYPE ? '' : createForm.privateKey,
        public_key: createForm.credentialType === PASSWORD_CHAIN_TYPE ? createForm.username : createForm.publicKey,
        chain_type: createForm.credentialType === PASSWORD_CHAIN_TYPE ? PASSWORD_CHAIN_TYPE : createForm.type,
        passphrase: createForm.credentialType === PASSWORD_CHAIN_TYPE ? createForm.password : createForm.passphrase
      }
      if (createForm.credentialType !== PASSWORD_CHAIN_TYPE) {
        cleanForm.chain_type = detectKeyType(createForm.privateKey, createForm.publicKey)
      }

      const res = await api.updateKeyChain({ form: cleanForm })
      if (res?.data?.message === 'success') {
        message.success(t('common.saveSuccess'))
        isRightSectionVisible.value = false
        fetchKeyChainList()
        eventBus.emit('keyChainUpdated')
      } else {
        throw new Error(t('common.saveFailed'))
      }
    } else {
      logger.error('updateKeyChain API not implemented')
    }
  } catch (e: any) {
    message.error(e.message || t('common.saveError'))
  }
}

function detectKeyType(privateKey = '', publicKey = ''): 'RSA' | 'ED25519' | 'ECDSA' {
  if (publicKey.trim()) {
    const algo = publicKey.trim().split(/\s+/)[0]
    if (algo === 'ssh-ed25519') return 'ED25519'
    if (algo === 'ssh-rsa') return 'RSA'
    if (algo.startsWith('ecdsa-')) return 'ECDSA'
  }

  if (privateKey.includes('BEGIN RSA PRIVATE KEY')) return 'RSA'
  if (privateKey.includes('BEGIN EC PRIVATE KEY')) return 'ECDSA'

  if (privateKey.includes('BEGIN OPENSSH PRIVATE KEY')) {
    try {
      const body = privateKey.replace(/-----(BEGIN|END)[\s\S]+?KEY-----/g, '').replace(/\s+/g, '')
      const decoded = atob(body)
      if (decoded.includes('ssh-ed25519')) return 'ED25519'
      if (decoded.includes('ssh-rsa')) return 'RSA'
      if (decoded.includes('ecdsa-sha2')) return 'ECDSA'
    } catch (_) {
      /* Ignore */
    }
  }

  return 'RSA'
}

function handleDrop(e: DragEvent) {
  isDragOver.value = false
  const files = e.dataTransfer?.files
  if (files && files.length > 0) {
    const file = files[0]
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      createForm.privateKey = text
      message.success(t('keyChain.keyFileImported'))
    }
    reader.onerror = () => {
      message.error(t('keyChain.readFileFailed'))
    }
    reader.readAsText(file)
  }
}

function handleClickUpload() {
  if (fileInputRef.value) {
    fileInputRef.value.value = '' // Clear to ensure same file can be selected again
    fileInputRef.value.click()
  }
}

function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    const file = input.files[0]
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      createForm.privateKey = text
      message.success(t('keyChain.keyFileImported'))
    }
    reader.onerror = () => {
      message.error(t('keyChain.readFileFailed'))
    }
    reader.readAsText(file)
  }
}

onMounted(() => {
  fetchKeyChainList()
  document.addEventListener('keydown', handleEscape)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleEscape)
})

watch(isRightSectionVisible, (val) => {
  if (!val) {
    resetForm()
    isEditMode.value = false
    editingKeyChainId.value = null
  }
})
</script>

<style lang="less" scoped>
.keychain-config-container {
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

.credential-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}

.search-input {
  flex: 1;
  min-width: 200px;
  background-color: var(--bg-color-secondary) !important;
  border: 1px solid var(--border-color) !important;

  :deep(.ant-input) {
    background-color: var(--bg-color-secondary) !important;
  }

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

.new-credential-button {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
}

.view-filters {
  display: inline-flex;
  gap: 2px;
  margin-bottom: 16px;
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

  &:hover,
  &:focus-visible {
    outline: none;
    color: var(--text-color);
  }

  &.active {
    color: var(--text-color);
    background-color: var(--active-bg-color);
  }
}

.keychain-list-container {
  width: 100%;
}

.keychain-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 8px;
  margin-bottom: 16px;
}

.keychain-card {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 58px;
  padding: 8px 12px;
  background-color: var(--bg-color-card);
  border: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  border-radius: var(--radius-md);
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
  &:focus-within,
  &.active {
    border-color: var(--primary-color);
  }

  &.active {
    background-color: var(--active-bg-color);
  }
}

.keychain-icon {
  width: 32px;
  height: 32px;
  min-width: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
  border-radius: var(--radius-md);
  color: var(--primary-color);
  background-color: color-mix(in srgb, var(--primary-color) 14%, transparent);
  font-size: 18px;
}

.key-glyph {
  width: 20px;
  height: 20px;
}

.keychain-info {
  flex: 1;
  min-width: 0;
}

.keychain-name {
  margin-bottom: 2px;
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.keychain-highlight {
  padding: 0;
  border-radius: 2px;
  color: var(--text-color);
  background-color: color-mix(in srgb, var(--warning-color) 35%, transparent);
}

.keychain-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color-tertiary);
}

.keychain-type {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.keychain-usage {
  flex-shrink: 0;
  white-space: nowrap;
}

// The actions take layout space only while shown, so long names are not truncated for buttons nobody sees.
.action-buttons {
  display: none;
  align-items: center;
  gap: 2px;
  margin-left: 8px;
  flex-shrink: 0;
}

.keychain-card:hover,
.keychain-card:focus-within {
  .action-buttons {
    display: flex;
  }

  .keychain-usage {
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

.delete-button:hover,
.delete-button:focus-visible {
  color: var(--error-color);
  background-color: color-mix(in srgb, var(--error-color) 15%, transparent);
}

.right-section {
  flex: 0 0 30%;
  background: var(--bg-color);
  border-left: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  height: 100%;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 0;
  overflow: hidden;
  max-width: 30%;
  min-width: 300px;
}

.right-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 10px 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  flex-shrink: 0;
}

.panel-title {
  margin: 0;
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: 28px;
  color: var(--text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.panel-close {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-md);
  color: var(--text-color-tertiary);
  background-color: transparent;
  cursor: pointer;
  transition:
    color var(--motion-duration-base) var(--motion-ease),
    background-color var(--motion-duration-base) var(--motion-ease);

  &:hover,
  &:focus-visible {
    outline: none;
    color: var(--text-color);
    background-color: var(--hover-bg-color);
  }
}

.right-section-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 12px 16px 0 16px;
  overflow: auto;
  height: calc(100% - 40px);
}

.custom-form {
  color: var(--text-color);
  :deep(.ant-form-item) {
    margin-bottom: 12px;
    color: var(--text-color-secondary);
  }
}

/* Same pill-shaped segmented control as the list filters. */
.custom-form :deep(.segmented-control) {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-md);
  background-color: var(--bg-color-secondary);

  .ant-radio-button-wrapper {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 8px;
    border: none !important;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-xs);
    line-height: 26px;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-color-secondary) !important;
    background: transparent !important;
    box-shadow: none !important;
    transition:
      color var(--motion-duration-base) var(--motion-ease),
      background-color var(--motion-duration-base) var(--motion-ease);

    &::before {
      display: none !important;
    }

    &:hover {
      color: var(--text-color) !important;
    }
  }

  .ant-radio-button-wrapper-checked {
    color: var(--text-color) !important;
    background: var(--active-bg-color) !important;
  }

  .ant-radio-button-wrapper-disabled {
    cursor: not-allowed;

    &:not(.ant-radio-button-wrapper-checked) {
      color: var(--text-color-tertiary) !important;
    }
  }
}

.credential-type-hint {
  margin-top: 8px;
  font-size: var(--font-size-xs);
  line-height: 18px;
  color: var(--text-color-tertiary);
}

.key-summary {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 6px;
  font-size: var(--font-size-xs);
  line-height: 18px;
  color: var(--text-color-tertiary);
}

.key-summary-type {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  color: var(--primary-color);
  background-color: color-mix(in srgb, var(--primary-color) 14%, transparent);
}

.key-summary-fingerprint {
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow-wrap: anywhere;
}

.connect-button-container {
  width: 100%;
  padding: 12px 16px;
  margin-top: auto;
  border-top: 1px solid color-mix(in srgb, var(--text-color) 8%, transparent);
  flex-shrink: 0;
  position: sticky;
  bottom: 0;
}

.connect-button {
  width: 100%;
  border-radius: var(--radius-sm);
  background-color: var(--primary-color);
  border-color: var(--primary-color);

  &:hover {
    background-color: var(--primary-color-hover);
    border-color: var(--primary-color-hover);
  }
}

/* Right section form input styles */
.right-section {
  :deep(.ant-input),
  :deep(.ant-select:not(.ant-select-customize-input) .ant-select-selector),
  :deep(.ant-input-number),
  :deep(.ant-input-affix-wrapper),
  :deep(.ant-textarea) {
    color: var(--text-color);
    background-color: var(--bg-color) !important;
    border-color: var(--border-color) !important;
    padding: 4px 11px;

    &::placeholder {
      color: var(--text-color-tertiary) !important;
    }
    &:hover,
    &:focus {
      border-color: var(--primary-color);
    }
  }
  :deep(.ant-form-item-label) {
    padding-bottom: 4px;
    > label {
      color: var(--text-color);
    }
  }
  /* The affix wrapper already carries the padding; padding the inner input again made password fields taller. */
  :deep(.ant-input-affix-wrapper .ant-input) {
    padding: 0;
  }
  :deep(.anticon.ant-input-password-icon) {
    color: var(--text-color);
  }
}

.drag-drop-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 14px 0;
  border: 1px dashed var(--border-color-light);
  border-radius: var(--radius-lg);
  color: var(--text-color-tertiary);
  background: var(--bg-color-secondary);
  cursor: pointer;
  transition:
    border-color var(--motion-duration-base) var(--motion-ease),
    background var(--motion-duration-base) var(--motion-ease);

  &:hover,
  &.drag-over {
    border-color: var(--primary-color);
  }

  &.drag-over {
    background: color-mix(in srgb, var(--primary-color) 10%, transparent);
  }
}

.drag-drop-icon {
  font-size: 22px;
}

.drag-drop-text {
  font-size: var(--font-size-sm);
}

/* Error input styles */
.error-input {
  border-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 20%, transparent) !important;
}

.error-input:focus {
  border-color: var(--error-color) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color) 20%, transparent) !important;
}

.error-input:hover {
  border-color: var(--error-color) !important;
}
</style>
