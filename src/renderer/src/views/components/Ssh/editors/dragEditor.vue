<template>
  <div
    class="editor-container"
    @click="emit('focusEditor', editor.key)"
    @focusin="setFileEditorFocused(true)"
    @focusout="handleFileEditorFocusOut"
  >
    <DraggableResizable
      :x="editor.vimEditorX"
      :y="editor.vimEditorY"
      :width="editor.vimEditorWidth"
      :height="editor.vimEditorHeight"
      :boundary-el="boundaryEl"
      class="file-vim-content"
      :drag-handle="'.drag-handle'"
      :z-index="isActive ? 100 : 10"
      @drag-stop="(args) => onDragStop(args, editor)"
      @resize-stop="(args) => onResizeStop(args, editor)"
    >
      <div class="editor-container">
        <div class="editor-toolbar drag-handle">
          <div class="toolbar-left">
            <a-button
              class="toolbar-btn save-btn"
              :loading="editor.loading"
              @click="handleSave(editor.key, false)"
            >
              <span class="btn-icon"><SaveOutlined /></span>
              <span>{{ t('common.save') }}</span>
            </a-button>
          </div>
          <div class="toolbar-center">
            <span
              class="file-path"
              :title="editorFilter(editor.action) + editor.filePath"
            >
              {{ editorFilter(editor.action) }}{{ editor.filePath }}
            </span>
          </div>
          <div class="toolbar-right">
            <a-tooltip :title="isFullscreen ? t('common.exitFullscreen') : t('common.fullscreen')">
              <a-button
                class="toolbar-btn op-btn fullscreen-toggle"
                @click="toggleFullScreenVimEditor"
              >
                <span class="btn-icon">
                  <FullscreenExitOutlined
                    v-if="isFullscreen"
                    :style="{ fontSize: '18px' }"
                  />
                  <FullscreenOutlined
                    v-else
                    :style="{ fontSize: '18px' }"
                  />
                </span>
              </a-button>
            </a-tooltip>

            <a-tooltip :title="t('common.close')">
              <a-button
                class="toolbar-btn op-btn"
                @click="closeVimEditor(editor.key)"
              >
                <span class="btn-icon"><CloseOutlined :style="{ fontSize: '18px' }" /></span>
              </a-button>
            </a-tooltip>
          </div>
        </div>
        <EditorCode
          ref="editorCodeRef"
          :model-value="editor.vimText"
          :language="editor.contentType"
          :theme="currentTheme"
          @update:model-value="(newValue) => handleTextChange(editor, newValue)"
        />
      </div>
    </DraggableResizable>
  </div>
</template>

<script setup lang="ts">
import EditorCode from '@views/components/Editors/base/monacoEditor.vue'
import DraggableResizable from './dragResize.vue'
import { FullscreenOutlined, FullscreenExitOutlined, CloseOutlined, SaveOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { PropType, shallowRef, onBeforeUnmount, watch, ref, onMounted } from 'vue'
import { getMonacoTheme } from '@/utils/themeUtils'

export interface editorData {
  filePath: string
  visible: boolean
  vimText: string
  originVimText: string
  action: string
  vimEditorX: number
  vimEditorY: number
  contentType: string
  vimEditorHeight: number
  vimEditorWidth: number
  lastVimEditorY: number
  lastVimEditorHeight: number
  lastVimEditorWidth: number
  lastVimEditorX: number
  loading: boolean
  fileChange: boolean
  saved: boolean
  key: string
  terminalId: string
  editorType: string
  userResized?: boolean
  lastUserResized?: boolean
}
// Define properties
type EditorCodeInstance = {
  getEditor?: () => {
    getAction?: (id: string) => { run?: () => unknown } | null
  } | null
}
const props = defineProps({
  editor: {
    type: Object as PropType<editorData>,
    default: () => ({})
  },
  isActive: {
    type: Boolean,
    default: false
  },
  boundaryEl: {
    type: HTMLElement,
    default: null
  }
})

const editorCodeRef = ref<EditorCodeInstance | null>(null)
let cleanupFileEditorReplace: (() => void) | undefined
let themeObserver: MutationObserver | null = null

const openEditorReplace = () => {
  if (!props.isActive) return
  editorCodeRef.value?.getEditor?.()?.getAction?.('editor.action.startFindReplaceAction')?.run?.()
}

onMounted(() => {
  cleanupFileEditorReplace = window.api?.onFileEditorReplace?.(openEditorReplace)
  themeObserver = new MutationObserver(() => {
    currentTheme.value = getMonacoTheme()
  })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})
const setFileEditorFocused = (focused: boolean) => {
  ;(window as any).electron?.ipcRenderer?.send('file-editor:focus-changed', focused)
}

const handleFileEditorFocusOut = (event: FocusEvent) => {
  const current = event.currentTarget as HTMLElement | null
  const next = event.relatedTarget as Node | null
  if (current && next && current.contains(next)) {
    return
  }
  setFileEditorFocused(false)
}

const handleKeydown = (e: KeyboardEvent) => {
  const isSaveShortcut = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's'
  if (isSaveShortcut) {
    e.preventDefault()
    // Call save method
    handleSave(editor.key, false)
  }
}

watch(
  () => props.isActive,
  (val) => {
    if (val) {
      window.addEventListener('keydown', handleKeydown)
    } else {
      window.removeEventListener('keydown', handleKeydown)
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  cleanupFileEditorReplace?.()
  themeObserver?.disconnect()
  setFileEditorFocused(false)
})
const { t } = useI18n()
const editor = props.editor
const emit = defineEmits(['handleSave', 'closeVimEditor', 'focusEditor'])

const handleSave = (key, needClose) => {
  emit('handleSave', {
    key: key,
    needClose: needClose,
    editorType: props.editor.editorType
  })
}
const closeVimEditor = (key) => {
  emit('closeVimEditor', { key: key, editorType: props.editor.editorType })
}

const isFullscreen = shallowRef(false)

// Set editor theme based on current theme
const currentTheme = ref(getMonacoTheme())

const handleTextChange = (editor, newValue) => {
  editor.vimText = newValue
  if (editor.originVimText !== newValue) {
    editor.fileChange = true
    editor.saved = false
  } else {
    editor.fileChange = false
  }
}
const getFullscreenBounds = () => {
  const rect = props.boundaryEl?.getBoundingClientRect()

  return {
    x: 0,
    y: 0,
    width: Math.round(rect?.width || window.innerWidth),
    height: Math.round(rect?.height || window.innerHeight)
  }
}

const fullScreenVimEditor = () => {
  editor.lastVimEditorX = editor.vimEditorX
  editor.lastVimEditorY = editor.vimEditorY
  editor.lastVimEditorHeight = editor.vimEditorHeight
  editor.lastVimEditorWidth = editor.vimEditorWidth
  editor.lastUserResized = editor.userResized

  const bounds = getFullscreenBounds()
  editor.vimEditorX = bounds.x
  editor.vimEditorY = bounds.y
  editor.vimEditorHeight = bounds.height
  editor.vimEditorWidth = bounds.width
  editor.userResized = true
  isFullscreen.value = true
}
const exitFullScreenVimEditor = () => {
  editor.vimEditorHeight = editor.lastVimEditorHeight
  editor.vimEditorWidth = editor.lastVimEditorWidth
  editor.vimEditorX = editor.lastVimEditorX
  editor.vimEditorY = editor.lastVimEditorY
  editor.userResized = editor.lastUserResized

  isFullscreen.value = false
}
const toggleFullScreenVimEditor = () => {
  if (isFullscreen.value) {
    exitFullScreenVimEditor()
  } else {
    fullScreenVimEditor()
  }
}

function onDragStop(args: { x: number; y: number }, editor: editorData) {
  editor.vimEditorX = args.x
  editor.vimEditorY = args.y
}

function onResizeStop(args: { x: number; y: number; width: number; height: number }, editor: editorData) {
  editor.vimEditorX = args.x
  editor.vimEditorY = args.y
  editor.vimEditorWidth = args.width
  editor.vimEditorHeight = args.height
  editor.userResized = true
}
const editorFilter = (action) => {
  if (action === 'editor') {
    return t('common.editFile')
  } else {
    return t('common.newFile')
  }
}
</script>

<style scoped>
.editor-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background-color: var(--bg-color-vim-editor);
}

.editor-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 40px;
  min-height: 40px;
  padding: 0 10px;
  background-color: var(--bg-color-vim-editor);
  border-bottom: 1px solid var(--border-color-light);
  transition:
    background-color var(--motion-duration-slow) var(--motion-ease),
    border-color var(--motion-duration-slow) var(--motion-ease);
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.toolbar-center {
  flex: 1;
  display: flex;
  justify-content: center;
  overflow: hidden;
  margin: 0 10px;
  transition: opacity var(--motion-duration-slow) var(--motion-ease);
}

.file-path {
  cursor: default;
  font-size: var(--font-size-md);
  color: var(--text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.toolbar-btn {
  display: flex;
  align-items: center;
  padding: 4px 12px;
  border: none;
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: var(--font-size-sm);
  transition: background-color var(--motion-duration-base) var(--motion-ease);
  margin-right: 4px;
}

.save-btn {
  background-color: var(--primary-color);
  color: white;
}

.save-btn:hover {
  background-color: var(--primary-color-hover);
  color: white;
}

.op-btn {
  color: gray;
}
.op-btn:hover {
  color: var(--text-color-secondary);
}

.op-btn {
  background-color: transparent;
  color: var(--text-color-secondary-light);
}

.btn-icon {
  margin-right: 6px;
  font-size: var(--font-size-md);
}

.file-vim-content {
  background: var(--bg-color-vim-editor);
  padding: 4px;
  box-sizing: border-box;
  border-radius: var(--radius-lg);
  width: 1000px;
  box-shadow: var(--shadow-md);
  position: fixed;
  top: 12px;
  z-index: 1000;
  border: 0px;
}
</style>
