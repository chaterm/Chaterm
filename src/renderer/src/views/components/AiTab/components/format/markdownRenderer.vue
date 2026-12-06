<template>
  <div ref="containerRef">
    <div
      v-if="props.ask === 'command' || props.ask === 'db_sql_approval' || props.say === 'command'"
      ref="editorContainer"
      class="command-editor-container"
    >
      <a-collapse
        v-model:active-key="codeActiveKey"
        :default-active-key="['1']"
        :class="{ 'collapse-expand-icon-hidden': totalLines < 10 }"
        class="code-collapse"
        expand-icon-position="start"
        :expand-icon="
          (props) =>
            h('span', { class: 'code-collapse-expand-icon-wrap' }, [
              props.isActive ? h(ChatIcon, { name: 'chevronDown' }) : h(ChatIcon, { name: 'chevronRight' })
            ])
        "
      >
        <a-collapse-panel
          key="1"
          class="code-panel"
        >
          <template #header>
            <div
              class="command-header-inner"
              @click="
                (e) => {
                  if (totalLines < 10) e.stopPropagation()
                }
              "
            >
              <div class="output-title-section">
                <span class="output-title">{{ isSqlCommand ? 'SQL' : 'Command' }}</span>
                <HostTag
                  :host-id="props.hostId"
                  :host-name="props.hostName"
                  :color-tag="props.colorTag"
                />
                <a-tooltip
                  :title="t('ai.explainCommand')"
                  placement="top"
                >
                  <a-button
                    class="copy-button-header explain-button"
                    type="text"
                    size="small"
                    @click.stop="handleExplainClick()"
                  >
                    <LoadingOutlined
                      v-if="props.explanationLoading"
                      class="explain-icon explain-icon-loading"
                    />
                    <ChatIcon
                      v-else
                      name="help"
                      class="explain-icon"
                    />
                  </a-button>
                </a-tooltip>
              </div>
              <div class="output-controls">
                <span class="output-lines">{{ totalLines }} {{ totalLines === 1 ? 'line' : 'lines' }}</span>
                <a-button
                  class="copy-button-header"
                  type="text"
                  size="small"
                  @click.stop="copyEditorContent"
                >
                  <ChatIcon
                    name="copy"
                    class="copy-icon"
                  />
                </a-button>
              </div>
            </div>
          </template>
          <div class="monaco-wrapper">
            <div
              ref="monacoContainer"
              class="monaco-container"
              :class="{ collapsed: !codeActiveKey.includes('1') }"
            />
          </div>
        </a-collapse-panel>
      </a-collapse>
      <!-- AI explain block below command (inline, not in history); only when result exists -->
      <div
        v-if="props.explanation"
        class="command-explain-block"
      >
        <a-collapse
          :default-active-key="['1']"
          class="command-explain-collapse"
        >
          <a-collapse-panel
            key="1"
            class="command-explain-panel"
          >
            <template #header>
              <span class="command-explain-title">{{ t('ai.explainCommandTitle') }}</span>
            </template>
            <div
              class="command-explain-content markdown-content"
              v-html="renderedExplanationHtml"
            />
          </a-collapse-panel>
        </a-collapse>
      </div>
    </div>
    <div v-else>
      <!-- Skill activation notification -->
      <div
        v-if="props.say === 'skill_activated'"
        class="skill-activated-notice"
      >
        <ChatIcon
          name="skill"
          class="skill-activated-icon"
        />
        <span class="skill-activated-text">Activated Skill: {{ props.content }}</span>
      </div>
      <div
        v-else-if="kbSearchProgress"
        class="kb-search-progress"
        data-testid="kb-search-progress"
      >
        <button
          type="button"
          class="kb-search-progress-header"
          :class="{ toggleable: !props.partial }"
          :disabled="props.partial"
          :aria-expanded="kbSearchProgressExpanded"
          @click="toggleKbSearchProgress"
        >
          <span
            class="kb-search-progress-status"
            :class="{ loading: props.partial, failed: kbSearchProgress.phase === 'failed' }"
          >
            {{ props.partial ? '' : kbSearchProgress.phase === 'failed' ? '!' : '✓' }}
          </span>
          <span>{{ kbSearchProgressTitle }}</span>
          <ChatIcon
            v-if="!props.partial && kbSearchProgressExpanded"
            name="chevronDown"
            class="kb-search-progress-toggle"
          />
          <ChatIcon
            v-else-if="!props.partial"
            name="chevronRight"
            class="kb-search-progress-toggle"
          />
        </button>
        <div
          v-if="kbSearchProgressExpanded"
          class="kb-search-progress-steps"
        >
          <div
            v-for="step in kbSearchProgressSteps"
            :key="step.key"
            class="kb-search-progress-step"
            :class="step.status"
          >
            <span class="kb-search-progress-dot">{{ step.status === 'completed' ? '✓' : '' }}</span>
            <span class="kb-search-progress-label">{{ step.label }}</span>
            <span
              v-if="step.detail"
              class="kb-search-progress-detail"
              >{{ step.detail }}</span
            >
          </div>
        </div>
        <div
          v-if="kbSearchProgressExpanded && kbSearchResults"
          class="kb-search-result-list"
        >
          <button
            v-for="item in kbSearchResults.items"
            :key="`${item.relPath}:${item.startLine}-${item.endLine}`"
            type="button"
            class="kb-search-result-link"
            @click="openKbSearchResult(item)"
          >
            {{ item.displayText }}
          </button>
        </div>
      </div>
      <!-- Code content of command_output uses markdown rendering -->
      <div
        v-else-if="props.say === 'command_output' && codeDetection.isCode"
        class="terminal-output-container"
      >
        <div
          v-show="true"
          class="terminal-output-header"
        >
          <div
            class="output-title-section"
            @click="toggleCodeOutput"
          >
            <a-button
              class="toggle-button"
              type="text"
              size="small"
            >
              <ChatIcon
                v-if="isCodeExpanded"
                name="chevronDown"
              />
              <ChatIcon
                v-else
                name="chevronRight"
              />
            </a-button>
            <span class="output-title">OUTPUT</span>
            <span
              v-if="commandDurationText"
              class="output-duration"
              >{{ commandDurationText }}</span
            >
          </div>
          <div class="output-controls">
            <span class="output-lines">{{ props.content.split('\n').length }} {{ props.content.split('\n').length === 1 ? 'line' : 'lines' }}</span>
            <a-button
              class="copy-button-header"
              type="text"
              size="small"
              @click="copyCodeContent"
            >
              <ChatIcon
                name="copy"
                class="copy-icon"
              />
            </a-button>
          </div>
        </div>
        <div
          v-show="isCodeExpanded"
          class="code-content-body"
          v-html="renderedCodeOutputHtml"
        ></div>
      </div>
      <TerminalOutputRenderer
        v-else-if="props.say === 'command_output'"
        :content="props.content"
        :host-id="props.hostId"
        :host-name="props.hostName"
        :color-tag="props.colorTag"
        :started-at="props.commandStartedAt"
        :duration-ms="props.commandDurationMs"
        :running="props.partial && props.commandRunning"
      />
      <div
        v-else-if="props.say === 'search_result'"
        class="command-output-container search-result"
      >
        <div
          class="command-output-header"
          @click="toggleCommandOutput"
        >
          <span class="output-title">
            <ChatIcon
              name="terminal"
              class="output-icon"
            />
            Search Result
          </span>
          <div class="output-controls">
            <span class="output-lines">{{ contentLines.length }} {{ contentLines.length === 1 ? 'line' : 'lines' }}</span>
            <a-button
              class="copy-button-header"
              type="text"
              size="small"
              @click.stop="copyCommandOutput"
            >
              <ChatIcon
                name="copy"
                class="copy-icon"
              />
            </a-button>
            <a-button
              class="toggle-button"
              type="text"
              size="small"
              @click.stop="toggleCommandOutput"
            >
              <ChatIcon
                v-if="commandOutputActiveKey.includes('1')"
                name="chevronDown"
              />
              <ChatIcon
                v-else
                name="chevronRight"
              />
            </a-button>
          </div>
        </div>
        <div
          v-show="commandOutputActiveKey.includes('1')"
          class="command-output"
        >
          <div
            v-for="(line, index) in contentLines"
            :key="index"
            class="output-line"
          >
            <span
              v-if="line.html"
              class="content"
              v-html="sanitizeHtml(line.html)"
            ></span>
            <span
              v-else
              class="content"
              >{{ line.content }}</span
            >
          </div>
        </div>
      </div>

      <template v-else-if="thinkingContent">
        <div
          v-if="showThinkingMeasurement"
          ref="contentRef"
          class="thinking-measurement"
        >
          <div
            class="thinking-content markdown-content"
            v-html="thinkingBodyHtml"
          ></div>
        </div>
        <a-collapse
          v-model:active-key="activeKey"
          :default-active-key="['1']"
          class="thinking-collapse"
          expand-icon-position="end"
          @change="onToggleExpand(activeKey)"
        >
          <a-collapse-panel
            key="1"
            class="thinking-panel"
          >
            <template #header>
              <a-space>
                <a-typography-text
                  type="secondary"
                  italic
                >
                  <LoadingOutlined
                    v-if="thinkingLoading && thinkingContent"
                    style="margin-right: 4px"
                  />
                  <ChatIcon
                    v-else
                    name="thinking"
                    class="thinking-icon"
                  />
                  {{ getThinkingTitle(thinkingContent) }}
                </a-typography-text>
              </a-space>
            </template>
            <div
              class="thinking-content markdown-content"
              v-html="thinkingBodyHtml"
            ></div>
          </a-collapse-panel>
        </a-collapse>
      </template>

      <div
        v-if="(normalContent || codeBlocks.length > 0 || kbSearchResults) && props.say !== 'skill_activated' && props.say !== 'kb_search_progress'"
      >
        <template v-if="kbSearchResults">
          <div
            class="markdown-content"
            :class="{ 'ssh-info-message': props.say === 'sshInfo' }"
            style="margin: 0 8px"
          >
            {{ kbSearchResults.title }}
          </div>
          <div
            v-for="item in kbSearchResults.items"
            :key="`${item.relPath}:${item.startLine}-${item.endLine}`"
            class="markdown-content"
            :class="{ 'ssh-info-message': props.say === 'sshInfo' }"
            style="margin: 0 8px"
          >
            <button
              type="button"
              class="kb-search-result-link"
              @click="openKbSearchResult(item)"
            >
              {{ item.displayText }}
            </button>
          </div>
        </template>
        <template v-else>
          <template
            v-for="(part, index) in renderedContentParts"
            :key="index"
          >
            <div
              v-if="part.type === 'text'"
              class="markdown-content"
              :class="{ 'ssh-info-message': props.say === 'sshInfo' }"
              style="margin: 0 8px"
              v-html="part.html || ''"
            ></div>
            <div
              v-else-if="part.type === 'code'"
              class="command-editor-container"
            >
              <a-collapse
                :active-key="part.block.lines < 10 ? ['1'] : part.block.activeKey"
                :default-active-key="['1']"
                :class="{ 'collapse-expand-icon-hidden': part.block.lines < 10 }"
                class="code-collapse"
                expand-icon-position="start"
                @update:active-key="
                  (keys) => {
                    if (part.block.lines >= 10) part.block.activeKey = keys
                  }
                "
              >
                <a-collapse-panel
                  key="1"
                  class="code-panel"
                >
                  <template #header>
                    <a-space @click.stop>
                      <a-typography-text
                        type="secondary"
                        italic
                      >
                        {{ t('ai.codePreview', { lines: part.block.lines }) }}
                      </a-typography-text>
                      <a-button
                        class="copy-button"
                        type="text"
                        size="small"
                        @click.stop="part.blockIndex !== undefined && copyBlockContent(part.blockIndex)"
                      >
                        <ChatIcon
                          name="copy"
                          class="copy-icon"
                        />
                      </a-button>
                    </a-space>
                  </template>
                  <div
                    :ref="
                      (el) => {
                        if (el && typeof part.blockIndex === 'number') {
                          codeEditors[part.blockIndex] = el as HTMLElement
                        }
                      }
                    "
                    class="monaco-container"
                  />
                </a-collapse-panel>
              </a-collapse>
            </div>
          </template>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch, onBeforeUnmount, nextTick, computed, h } from 'vue'
import { marked } from 'marked'
import { sanitizeHtml } from '@/utils/sanitize'
import 'highlight.js/styles/atom-one-dark.css'
import * as monaco from 'monaco-editor'
import 'monaco-editor/esm/vs/editor/editor.all.js'
import 'monaco-editor/esm/vs/basic-languages/shell/shell.contribution'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution'
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution'
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution'
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution'
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution'
import 'monaco-editor/esm/vs/basic-languages/csharp/csharp.contribution'
import 'monaco-editor/esm/vs/basic-languages/ruby/ruby.contribution'
import 'monaco-editor/esm/vs/basic-languages/php/php.contribution'
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution'
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution'
import { LoadingOutlined } from '@ant-design/icons-vue'
import ChatIcon from '../ChatIcon.vue'
import { message } from 'ant-design-vue'
import i18n from '@/locales'
import { extractFinalOutput, cleanAnsiEscapeSequences } from '@/utils/terminalOutputExtractor'
import { useCommandDuration } from '../../composables/useCommandDuration'
import { userConfigStore as userConfigStoreService } from '@/services/userConfigStoreService'
import { getCustomTheme, isDarkTheme } from '@/utils/themeUtils'
import eventBus from '@/utils/eventBus'
import type { KbSearchProgress } from '@shared/ExtensionMessage'
import type { ContentPart, ContextDocRef } from '@shared/WebviewMessage'
import TerminalOutputRenderer from '../format/terminalOutputRenderer.vue'
import HostTag from './HostTag.vue'

const logger = createRendererLogger('ai.markdown')

const { t } = i18n.global

// Add functions related to sensitive data de-identification
const applySecretRedactionToMarkdown = (text: string, enabled: boolean = true): string => {
  if (!enabled || !text) {
    return text
  }

  // Define the detection mode for sensitive data
  const SECRET_PATTERNS = [
    { name: 'IPv4 Address', pattern: /\b((25[0-5]|(2[0-4]|1\d|[1-9]|)\d)\.?\b){4}\b/g },
    { name: 'IPv6 Address', pattern: /\b((([0-9A-Fa-f]{1,4}:){1,6}:)|(([0-9A-Fa-f]{1,4}:){7}))([0-9A-Fa-f]{1,4})\b/g },
    { name: 'Slack App Token', pattern: /\bxapp-[0-9]+-[A-Za-z0-9_]+-[0-9]+-[a-f0-9]+\b/g },
    { name: 'Phone Number', pattern: /\b(\+\d{1,2}\s)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g },
    { name: 'AWS Access ID', pattern: /\b(AKIA|A3T|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{12,}\b/g },
    { name: 'MAC Address', pattern: /\b((([a-zA-Z0-9]{2}[-:]){5}([a-zA-Z0-9]{2}))|(([a-zA-Z0-9]{2}:){5}([a-zA-Z0-9]{2})))\b/g },
    { name: 'Google API Key', pattern: /\bAIza[0-9A-Za-z-_]{35}\b/g },
    { name: 'Google OAuth ID', pattern: /\b[0-9]+-[0-9A-Za-z_]{32}\.apps\.googleusercontent\.com\b/g },
    { name: 'GitHub Classic Personal Access Token', pattern: /\bghp_[A-Za-z0-9_]{36}\b/g },
    { name: 'GitHub Fine Grained Personal Access Token', pattern: /\bgithub_pat_[A-Za-z0-9_]{82}\b/g },
    { name: 'GitHub OAuth Access Token', pattern: /\bgho_[A-Za-z0-9_]{36}\b/g },
    { name: 'GitHub User to Server Token', pattern: /\bghu_[A-Za-z0-9_]{36}\b/g },
    { name: 'GitHub Server to Server Token', pattern: /\bghs_[A-Za-z0-9_]{36}\b/g },
    { name: 'Stripe Key', pattern: /\b(?:r|s)k_(test|live)_[0-9a-zA-Z]{24}\b/g },
    { name: 'Firebase Auth Domain', pattern: /\b([a-z0-9-]){1,30}(\.firebaseapp\.com)\b/g },
    { name: 'JSON Web Token', pattern: /\b(ey[a-zA-Z0-9_\-=]{10,}\.){2}[a-zA-Z0-9_\-=]{10,}\b/g },
    { name: 'OpenAI API Key', pattern: /\bsk-[a-zA-Z0-9]{48}\b/g },
    { name: 'Anthropic API Key', pattern: /\bsk-ant-api\d{0,2}-[a-zA-Z0-9\-]{80,120}\b/g },
    { name: 'Fireworks API Key', pattern: /\bfw_[a-zA-Z0-9]{24}\b/g }
  ]

  let redactedText = text
  for (const pattern of SECRET_PATTERNS) {
    redactedText = redactedText.replace(pattern.pattern, (match) => {
      // Use strikethrough Markdown syntax to mark sensitive information
      return `~~${match}~~`
    })
  }

  return redactedText
}

// Check if sensitive data de-identification has been enabled
const isMarkdownSecretRedactionEnabled = async (): Promise<boolean> => {
  try {
    const config = await userConfigStoreService.getConfig()
    return config?.secretRedaction === 'enabled'
  } catch (error) {
    logger.error('Failed to get secret redaction config for markdown', { error: error })
    return false
  }
}

const escapeHtml = (text: string): string => {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const renderPlainTextToHtml = (content: string): string => {
  if (!content) return ''
  return escapeHtml(content).replace(/\n/g, '<br>')
}

const renderMarkdownToHtml = (content: string, lightweight: boolean = false): string => {
  if (!content) return ''
  const html = lightweight ? renderPlainTextToHtml(content) : marked(content, null)
  return sanitizeHtml(html)
}

if (monaco.editor) {
  monaco.editor.defineTheme('custom-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '569cd6', fontStyle: 'bold' },
      { token: 'string', foreground: 'ce9178' },
      { token: 'number', foreground: 'b5cea8' },
      { token: 'comment', foreground: '6a9955' },
      { token: 'variable', foreground: '9cdcfe' },
      { token: 'type', foreground: '4ec9b0' },
      { token: 'function', foreground: 'dcdcaa' },
      { token: 'operator', foreground: 'd4d4d4' }
    ],
    colors: {
      'editor.background': '#1e1e1e',
      'editor.foreground': '#d4d4d4',
      'editorLineNumber.foreground': '#636d83',
      'editorLineNumber.activeForeground': '#9da5b4',
      'editor.selectionBackground': '#264f78',
      'editor.lineHighlightBackground': '#2c313c'
    }
  })
  monaco.editor.defineTheme('custom-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '0000ff', fontStyle: 'bold' },
      { token: 'string', foreground: 'a31515' },
      { token: 'number', foreground: '098658' },
      { token: 'comment', foreground: '008000' },
      { token: 'variable', foreground: '001080' },
      { token: 'type', foreground: '267f99' },
      { token: 'function', foreground: '795e26' },
      { token: 'operator', foreground: '000000' }
    ],
    colors: {
      'editor.background': '#f5f5f5',
      'editor.foreground': '#000000',
      'editorLineNumber.foreground': '#666666',
      'editorLineNumber.activeForeground': '#000000',
      'editor.selectionBackground': '#add6ff',
      'editor.lineHighlightBackground': '#f0f0f0'
    }
  })
}

const thinkingContent = ref('')
const normalContent = ref('')
const thinkingLoading = ref(false)
const showThinkingMeasurement = ref(false)
let thinkingMeasurementToken = 0
const isCancelled = ref(false)
const commandOutputActiveKey = ref<string[]>(['1'])
const activeKey = ref<string[]>(['1'])
const containerRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
// Template ref used in template
// @ts-expect-error - Template ref, used in template via ref="editorContainer"
const editorContainer = ref<HTMLElement | null>(null)
const codeActiveKey = ref<string[]>(['1'])
const monacoContainer = ref<HTMLElement | null>(null)
const totalLines = ref(0)
const secretRedactionEnabled = ref(false)

// When lines < 10, prevent collapse from toggling (keep expanded)
watch(
  codeActiveKey,
  (newVal) => {
    if (totalLines.value < 10 && (!newVal || newVal.length === 0)) {
      codeActiveKey.value = ['1']
    }
  },
  { flush: 'sync' }
)
let editor: monaco.editor.IStandaloneCodeEditor | null = null

const props = defineProps<{
  content: string
  ask?: string
  say?: string
  partial?: boolean
  messageContentParts?: ContentPart[]
  executedCommand?: string
  // Multi-host execution identification
  hostId?: string
  hostName?: string
  colorTag?: string
  // Command run time shown in the OUTPUT header
  commandStartedAt?: number
  commandDurationMs?: number
  commandRunning?: boolean
  // AI explanation for command (inline, not in history)
  explanation?: string
  explanationLoading?: boolean
}>()

const commandDurationText = useCommandDuration(() => ({
  startedAt: props.commandStartedAt,
  durationMs: props.commandDurationMs,
  running: props.partial && props.commandRunning
}))

const emit = defineEmits<{
  (e: 'explain-command', command: string): void
}>()

// Detect if content is code - reuse existing detectLanguage method
const isCodeContent = (content: string): { isCode: boolean; language?: string } => {
  if (!content || typeof content !== 'string') {
    return { isCode: false }
  }

  const lines = content.split('\n')
  const nonEmptyLines = lines.filter((line) => line.trim())

  // If content is too short, it is not considered code
  if (nonEmptyLines.length < 3) return { isCode: false }

  // Use existing detectLanguage method to detect language
  const detectedLanguage = detectLanguage(content)

  // If the detected language is not 'shell', it is considered code
  if (detectedLanguage && detectedLanguage !== 'shell') {
    return { isCode: true, language: detectedLanguage }
  }

  return { isCode: false }
}

// Computed property: detect if current content is code
const codeDetection = computed(() => {
  if (props.say === 'command_output' && props.content) {
    return isCodeContent(props.content)
  }
  return { isCode: false }
})

const shouldUseLightweightStreamingRender = computed(() => {
  return props.partial === true && props.say !== 'command_output' && props.say !== 'search_result'
})

const isSqlCommand = computed(() => {
  if (props.ask === 'db_sql_approval' || props.say === 'db_sql_approval') return true
  const content = (props.content || '').trim()
  if (!content) return false
  return detectLanguage(content) === 'sql'
})

const codeBlocks = ref<Array<{ content: string; activeKey: string[]; lines: number }>>([])
const codeEditors = ref<Array<HTMLElement | null>>([])
const isCodeExpanded = ref(false) // Code content default folded

const contentStableTimeout = ref<NodeJS.Timeout | null>(null)

type KbSearchResultItem = {
  relPath: string
  name: string
  startLine: number
  endLine: number
  displayText: string
}

const isKbSearchDocPart = (part: ContentPart): part is Extract<ContentPart, { type: 'chip'; chipType: 'doc' }> => {
  return (
    part.type === 'chip' &&
    part.chipType === 'doc' &&
    typeof part.ref.relPath === 'string' &&
    part.ref.relPath.length > 0 &&
    typeof part.ref.startLine === 'number' &&
    typeof part.ref.endLine === 'number'
  )
}

const kbSearchResults = computed<null | { title: string; items: KbSearchResultItem[] }>(() => {
  if (props.say !== 'text' && props.say !== 'kb_search_progress') return null

  const parts = props.messageContentParts || []
  const docParts = parts.filter(isKbSearchDocPart)
  if (docParts.length === 0) return null

  const titlePart = parts.find((part): part is Extract<ContentPart, { type: 'text' }> => part.type === 'text')
  const items = docParts.map((part) => {
    const ref = part.ref as ContextDocRef
    const relPath = ref.relPath || ''
    const startLine = ref.startLine || 1
    const endLine = ref.endLine || startLine
    return {
      relPath,
      name: ref.name || relPath.split('/').pop() || relPath,
      startLine,
      endLine,
      displayText: `${relPath} L${startLine}-${endLine}`
    }
  })

  return {
    title: titlePart?.text || 'Knowledge base search:',
    items
  }
})

const progressClock = ref(Date.now())
let progressClockTimer: ReturnType<typeof setInterval> | undefined
const validKbSearchPhases = new Set<KbSearchProgress['phase']>(['embedding', 'retrieving', 'reranking', 'completed', 'failed'])

const kbSearchProgress = computed<KbSearchProgress | null>(() => {
  if (props.say !== 'kb_search_progress') return null
  try {
    const value = JSON.parse(props.content) as Partial<KbSearchProgress>
    if (!validKbSearchPhases.has(value.phase as KbSearchProgress['phase']) || !Number.isFinite(value.elapsedMs)) return null
    return value as KbSearchProgress
  } catch {
    return null
  }
})

const kbSearchProgressExpanded = ref(false)

const toggleKbSearchProgress = () => {
  if (props.partial) return
  kbSearchProgressExpanded.value = !kbSearchProgressExpanded.value
}

const kbSearchElapsedMs = computed(() => {
  const progress = kbSearchProgress.value
  if (!progress) return 0
  const liveElapsed = props.partial && progress.startedAt ? progressClock.value - progress.startedAt : 0
  return Math.max(0, progress.elapsedMs, liveElapsed)
})

const formatProgressDuration = (durationMs: number): string => {
  const seconds = durationMs / 1000
  return seconds < 10 ? seconds.toFixed(1) : Math.round(seconds).toString()
}

const kbSearchProgressTitle = computed(() => {
  const progress = kbSearchProgress.value
  if (!progress) return ''
  const seconds = formatProgressDuration(kbSearchElapsedMs.value)
  if (progress.phase === 'failed') return t('ai.kbSearchProgressFailed', { seconds })
  return props.partial ? t('ai.kbSearchProgressRunning', { seconds }) : t('ai.kbSearchProgressCompleted', { seconds })
})

type KbSearchProgressStep = {
  key: string
  label: string
  detail?: string
  status: 'pending' | 'active' | 'completed' | 'failed'
}

const kbSearchProgressSteps = computed<KbSearchProgressStep[]>(() => {
  const progress = kbSearchProgress.value
  if (!progress) return []

  const phaseOrder: KbSearchProgress['phase'][] = ['embedding', 'retrieving', 'reranking', 'completed']
  const activeIndex = phaseOrder.indexOf(progress.phase)
  const statusFor = (phase: KbSearchProgress['phase']): KbSearchProgressStep['status'] => {
    if (progress.phase === 'failed') return phase === 'completed' ? 'failed' : 'pending'
    const stepIndex = phaseOrder.indexOf(phase)
    if (progress.phase === 'completed' || stepIndex < activeIndex) return 'completed'
    return stepIndex === activeIndex ? 'active' : 'pending'
  }
  const durationDetail = (durationMs?: number) =>
    durationMs === undefined ? undefined : t('ai.kbSearchProgressDuration', { seconds: formatProgressDuration(durationMs) })

  const steps: KbSearchProgressStep[] = [
    {
      key: 'embedding',
      label: t('ai.kbSearchProgressEmbedding'),
      detail: durationDetail(progress.embeddingMs),
      status: statusFor('embedding')
    },
    {
      key: 'retrieving',
      label: t('ai.kbSearchProgressRetrieving'),
      detail: durationDetail(progress.retrievalMs),
      status: statusFor('retrieving')
    }
  ]

  if (progress.rerankerType) {
    steps.push({
      key: 'reranking',
      label: progress.rerankFallback ? t('ai.kbSearchProgressRerankFallback') : t('ai.kbSearchProgressReranking'),
      detail:
        progress.candidateCount === undefined
          ? durationDetail(progress.rerankMs)
          : t('ai.kbSearchProgressCandidates', { count: progress.candidateCount }),
      status: statusFor('reranking')
    })
  }

  steps.push({
    key: 'completed',
    label:
      progress.phase === 'failed'
        ? t('ai.kbSearchProgressFailedStep')
        : progress.resultCount === undefined
          ? t('ai.kbSearchProgressPreparing')
          : t('ai.kbSearchProgressResults', { count: progress.resultCount }),
    status: statusFor('completed')
  })
  return steps
})

const updateProgressClock = () => {
  progressClock.value = Date.now()
  if (progressClockTimer) {
    clearInterval(progressClockTimer)
    progressClockTimer = undefined
  }
  if (props.say === 'kb_search_progress' && props.partial) {
    progressClockTimer = setInterval(() => {
      progressClock.value = Date.now()
    }, 1000)
  }
}

watch(() => [props.say, props.partial, props.content], updateProgressClock, { immediate: true })

watch(
  () => [props.say, props.partial, kbSearchProgress.value?.startedAt],
  () => {
    if (props.say === 'kb_search_progress') {
      kbSearchProgressExpanded.value = Boolean(props.partial)
    }
  },
  { immediate: true }
)

const detectLanguage = (content: string): string => {
  if (!content) return 'shell'

  const contentLower = content.toLowerCase()
  const firstLine = content.split('\n')[0].trim()

  if (firstLine.startsWith('#!')) {
    if (firstLine.includes('python')) return 'python'
    if (firstLine.includes('node')) return 'javascript'
    if (firstLine.includes('ruby')) return 'ruby'
    if (firstLine.includes('php')) return 'php'
    return 'shell'
  }

  const extensionMatch = firstLine.match(/\.(ts|js|py|go|java|cpp|cs|rb|php|rs|sql)$/i)
  if (extensionMatch) {
    const ext = extensionMatch[1].toLowerCase()
    const extensionMap: { [key: string]: string } = {
      ts: 'typescript',
      js: 'javascript',
      py: 'python',
      go: 'go',
      java: 'java',
      cpp: 'cpp',
      cs: 'csharp',
      rb: 'ruby',
      php: 'php',
      rs: 'rust',
      sql: 'sql'
    }
    if (extensionMap[ext]) return extensionMap[ext]
  }

  if (contentLower.includes('package ') && contentLower.includes('func ')) {
    return 'go'
  }
  if (contentLower.includes('def ') && (contentLower.includes('import ') || contentLower.includes('print('))) {
    return 'python'
  }
  if (contentLower.includes('interface ') && (contentLower.includes('extends ') || contentLower.includes('implements '))) {
    return 'typescript'
  }
  if (contentLower.includes('const ') || contentLower.includes('let ') || content.includes('=>')) {
    return 'javascript'
  }
  if (contentLower.includes('public class ') || contentLower.includes('private class ')) {
    return 'java'
  }
  if (contentLower.includes('#include') && (contentLower.includes('std::') || contentLower.includes('cout'))) {
    return 'cpp'
  }
  if (contentLower.includes('namespace ') && contentLower.includes('using ')) {
    return 'csharp'
  }
  if (contentLower.includes('require ') && contentLower.includes('end')) {
    return 'ruby'
  }
  if (contentLower.includes('<?php') || (contentLower.includes('namespace ') && contentLower.includes('use '))) {
    return 'php'
  }
  if (contentLower.includes('fn ') && contentLower.includes('impl ')) {
    return 'rust'
  }
  if (
    contentLower.includes('select ') ||
    contentLower.includes('insert ') ||
    contentLower.includes('update ') ||
    contentLower.includes('delete ') ||
    contentLower.includes('alter ') ||
    contentLower.includes('create ') ||
    contentLower.includes('drop ') ||
    contentLower.includes('truncate ') ||
    contentLower.includes('rename ')
  ) {
    return 'sql'
  }

  return 'shell'
}

const initEditor = (content: string) => {
  if (!monacoContainer.value || !monaco.editor) return

  const editorContent = content || ''
  const lines = editorContent.split('\n').length

  try {
    const options: monaco.editor.IStandaloneEditorConstructionOptions = {
      value: editorContent,
      language: detectLanguage(editorContent),
      theme: getCustomTheme(),
      readOnly: true,
      minimap: { enabled: false },
      lineNumbers: lines > 1 ? 'on' : 'off',
      lineNumbersMinChars: 3,
      lineDecorationsWidth: 2,
      scrollBeyondLastLine: false,
      automaticLayout: true,
      fontSize: 13,
      lineHeight: 20,
      wordWrap: 'on',
      scrollbar: {
        vertical: 'auto',
        horizontal: 'hidden',
        verticalScrollbarSize: 10,
        horizontalScrollbarSize: 0,
        alwaysConsumeMouseWheel: false
      },
      renderLineHighlight: 'none',
      selectionHighlight: false,
      domReadOnly: true,
      guides: {
        indentation: true,
        bracketPairs: false
      },
      cursorStyle: 'line-thin',
      cursorBlinking: 'solid',
      renderValidationDecorations: 'off',
      hideCursorInOverviewRuler: true,
      overviewRulerBorder: false,
      overviewRulerLanes: 0,
      occurrencesHighlight: 'off' as const,
      renderFinalNewline: 'off' as const,
      cursorWidth: 0,
      fixedOverflowWidgets: true,
      roundedSelection: false,
      renderWhitespace: 'none',
      contextmenu: false,
      links: false
    }

    editor = monaco.editor.create(monacoContainer.value, options)

    editor.setSelection(new monaco.Selection(0, 0, 0, 0))

    editor.onDidChangeModelContent(() => {
      if (!editor) return
      const model = editor.getModel()
      if (model) {
        const currentLines = model.getLineCount()
        editor.updateOptions({
          lineNumbers: currentLines > 1 ? 'on' : 'off'
        })
      }
    })

    const updateLinesAndCollapse = () => {
      if (!editor) return
      const model = editor.getModel()
      if (model) {
        const lines = model.getLineCount()
        totalLines.value = lines
        codeActiveKey.value = ['1']
      }
    }

    const updateHeight = () => {
      if (!editor) return

      const contentHeight = editor.getContentHeight()
      if (monacoContainer.value) {
        monacoContainer.value.style.height = `${contentHeight + 10}px`
        editor.layout()
      }
    }

    editor.onDidChangeModelContent(() => {
      updateLinesAndCollapse()
    })

    editor.onDidContentSizeChange(updateHeight)
    updateHeight()

    updateLinesAndCollapse()

    watch(codeActiveKey, () => {
      if (!editor) return
      nextTick(() => {
        editor!.layout()
      })
    })

    // Set new timer to wait for content stability
    contentStableTimeout.value = setTimeout(() => {
      if (editor) {
        const model = editor.getModel()
        if (model && model.getLineCount() > 10) {
          codeActiveKey.value = []
        }
      }
    }, 2000)
  } catch (error) {
    logger.error('Error in initEditor', { error: error })
  }
}

const updateEditor = (content: string) => {
  if (!editor) {
    initEditor(content)
    return
  }

  const model = editor.getModel()
  if (model) {
    const language = detectLanguage(content)
    monaco.editor.setModelLanguage(model, language)
    editor.setValue(content)
  }
}

const extractCodeBlocks = (content: string) => {
  const blocks: Array<{
    content: string
    activeKey: string[]
    lines: number
    index: number
  }> = []

  const codeBlockRegex = /```(?:\w+)?\n([\s\S]*?)```/g
  let match

  while ((match = codeBlockRegex.exec(content)) !== null) {
    const code = match[1].trim()
    blocks.push({
      content: code,
      activeKey: ['1'],
      lines: code.split('\n').length,
      index: match.index
    })
  }

  return blocks.sort((a, b) => a.index - b.index)
}

const processContent = async (content: string) => {
  if (!content) {
    thinkingContent.value = ''
    showThinkingMeasurement.value = false
    thinkingMeasurementToken++
    normalContent.value = ''
    codeBlocks.value = []
    codeEditors.value = []
    thinkingLoading.value = false
    return
  }

  if (props.say === 'kb_search_progress') {
    thinkingContent.value = ''
    normalContent.value = ''
    codeBlocks.value = []
    return
  }

  // Apply sensitive data de-identification
  let processedContent = applySecretRedactionToMarkdown(content, secretRedactionEnabled.value)

  if (props.say === 'reasoning') {
    processReasoningContent(processedContent)
    return
  }
  if (props.say === 'command_output') {
    return
  }

  let startTag = ''
  let endTag = ''

  if (processedContent.startsWith('<think>')) {
    startTag = '<think>'
    endTag = '</think>'
  } else if (processedContent.startsWith('<thinking>')) {
    startTag = '<thinking>'
    endTag = '</thinking>'
  }

  if (startTag) {
    processedContent = processedContent.substring(startTag.length)

    const endIndex = processedContent.indexOf(endTag)
    if (endIndex !== -1) {
      thinkingContent.value = processedContent.substring(0, endIndex).trim()
      showThinkingMeasurement.value = true
      processedContent = processedContent.substring(endIndex + endTag.length).trim()
      thinkingLoading.value = false
      if (activeKey.value.length !== 0) {
        checkContentHeight()
      }
    } else {
      thinkingContent.value = processedContent.trim()
      showThinkingMeasurement.value = true
      processedContent = ''
      if (!isCancelled.value) {
        thinkingLoading.value = true
      }
    }
  } else {
    thinkingContent.value = ''
    showThinkingMeasurement.value = false
    thinkingMeasurementToken++
  }

  if (processedContent) {
    if (props.partial) {
      normalContent.value = processedContent.trim()
      codeBlocks.value = []
      codeEditors.value = []
      return
    }

    const blocks = extractCodeBlocks(processedContent)
    codeBlocks.value = blocks

    let finalContent = processedContent
    blocks.forEach((_, index) => {
      finalContent = finalContent.replace(/```(?:\w+)?\n[\s\S]*?```/, `[CODE_BLOCK_${index}]`)
    })

    normalContent.value = finalContent.trim()
  } else {
    normalContent.value = ''
    codeBlocks.value = []
  }

  nextTick(() => {
    initCodeBlockEditors()
  })
}

const initCodeBlockEditors = () => {
  nextTick(() => {
    codeBlocks.value.forEach((block, index) => {
      const container = codeEditors.value[index]
      if (!container || !monaco.editor) return

      const existingEditor = monaco.editor.getEditors().find((e) => e.getContainerDomNode() === container)
      if (existingEditor) {
        existingEditor.dispose()
      }

      const editor = monaco.editor.create(container, {
        value: block.content,
        language: detectLanguage(block.content),
        theme: getCustomTheme(),
        readOnly: true,
        minimap: { enabled: false },
        lineNumbers: block.lines > 1 ? 'on' : 'off',
        lineNumbersMinChars: 3,
        lineDecorationsWidth: 2,
        scrollBeyondLastLine: false,
        automaticLayout: true,
        fontSize: 13,
        lineHeight: 20,
        wordWrap: 'on',
        scrollbar: {
          vertical: 'auto',
          horizontal: 'hidden',
          verticalScrollbarSize: 10,
          horizontalScrollbarSize: 0,
          alwaysConsumeMouseWheel: false
        },
        glyphMargin: false,
        folding: false,
        padding: {
          top: 8,
          bottom: 8
        },
        renderValidationDecorations: 'off',
        hideCursorInOverviewRuler: true,
        overviewRulerBorder: false,
        overviewRulerLanes: 0,
        occurrencesHighlight: 'off' as const,
        renderFinalNewline: 'off' as const,
        cursorWidth: 0,
        renderLineHighlight: 'none',
        fixedOverflowWidgets: true,
        roundedSelection: false,
        renderWhitespace: 'none',
        contextmenu: false,
        links: false
      })

      editor.setSelection(new monaco.Selection(0, 0, 0, 0))

      editor.onDidChangeModelContent(() => {
        const model = editor.getModel()
        if (model) {
          const currentLines = model.getLineCount()
          editor.updateOptions({
            lineNumbers: currentLines > 1 ? 'on' : 'off'
          })
        }
      })

      const updateHeight = () => {
        if (!editor) return
        const contentHeight = editor.getContentHeight()
        if (container) {
          container.style.height = `${contentHeight + 10}px`
          editor.layout()
        }
      }

      editor.onDidContentSizeChange(updateHeight)
      updateHeight()
    })
  })
}

const processReasoningContent = (content: string) => {
  if (!content) {
    thinkingContent.value = ''
    normalContent.value = ''
    codeBlocks.value = []
    thinkingLoading.value = false
    showThinkingMeasurement.value = false
    thinkingMeasurementToken++
    return
  }
  thinkingContent.value = content.trim()
  showThinkingMeasurement.value = true
  if (props.partial && !isCancelled.value) {
    thinkingLoading.value = true
  } else {
    thinkingLoading.value = false
    if (activeKey.value.length !== 0) {
      checkContentHeight()
    }
  }
}

const onToggleExpand = (keys: string[]) => {
  activeKey.value = keys
}

const checkContentHeight = async () => {
  await nextTick()
  if (contentRef.value) {
    const lineHeight = 19.2
    const maxHeight = lineHeight
    const shouldCollapse = contentRef.value.scrollHeight > maxHeight
    const currentToken = ++thinkingMeasurementToken
    setTimeout(() => {
      if (currentToken !== thinkingMeasurementToken) {
        return
      }
      activeKey.value = shouldCollapse ? [] : ['1']
      thinkingLoading.value = false
      showThinkingMeasurement.value = false
    }, 1000)
  }
}

watch(
  () => thinkingContent.value,
  async (newVal) => {
    if (newVal && !isCancelled.value) {
      thinkingLoading.value = true
    } else {
      activeKey.value = ['1']
    }
  },
  { immediate: true }
)

const themeObserver = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    if (mutation.target === document.documentElement && mutation.attributeName === 'class') {
      const isDark = isDarkTheme()
      if (editor) {
        monaco.editor.setTheme(isDark ? 'custom-dark' : 'custom-light')
      }
      monaco.editor.getEditors().forEach((ed) => {
        if (ed !== editor) {
          monaco.editor.setTheme(isDark ? 'custom-dark' : 'custom-light')
        }
      })
    }
  })
})

onMounted(async () => {
  marked.setOptions({
    breaks: true,
    gfm: true
  })

  // Make sure that the strikethrough renderer is functioning properly
  marked.use({
    renderer: {
      del(token) {
        return `<del>${this.parser.parseInline(token.tokens)}</del>`
      }
    }
  })

  themeObserver.observe(document.documentElement, { attributes: true })
  document.addEventListener('keydown', handleSelectedTextCopy, true)
  secretRedactionEnabled.value = await isMarkdownSecretRedactionEnabled()

  if (props.content) {
    if (props.ask === 'command' || props.ask === 'db_sql_approval' || props.say === 'command') {
      initEditor(props.content)
    } else if (props.say === 'command_output') {
      // command_output is handled by TerminalOutputRenderer component, no additional processing needed
    } else if (props.say === 'search_result') {
      await processContentLines(props.content)
    } else {
      await processContent(props.content)
      initCodeBlockEditors()
    }
  }
})

watch(
  () => props.content,
  (newContent) => {
    if (!newContent) {
      thinkingContent.value = ''
      showThinkingMeasurement.value = false
      thinkingMeasurementToken++
      normalContent.value = ''
      codeBlocks.value = []
      if (editor) {
        editor.setValue('')
      }
      return
    }

    if (props.ask === 'command' || props.ask === 'db_sql_approval' || props.say === 'command') {
      if (contentStableTimeout.value) {
        clearTimeout(contentStableTimeout.value)
      }

      updateEditor(newContent)
      codeActiveKey.value = ['1']

      contentStableTimeout.value = setTimeout(() => {
        if (editor) {
          const model = editor.getModel()
          if (model && model.getLineCount() > 10) {
            codeActiveKey.value = []
          }
        }
      }, 2000)
    } else if (props.say === 'command_output') {
      // command_output is handled by TerminalOutputRenderer component, no additional processing needed
    } else if (props.say === 'search_result') {
      nextTick(async () => {
        await processContentLines(newContent)
      })
    } else {
      nextTick(async () => {
        await processContent(newContent)
      })
    }
  }
)

watch(
  () => props.ask,
  (newAsk) => {
    if (newAsk === 'command' || newAsk === 'db_sql_approval') {
      if (props.content) {
        if (!editor) {
          initEditor(props.content)
        } else {
          updateEditor(props.content)
        }
      }
    } else {
      if (editor) {
        editor.dispose()
        editor = null
      }
      if (props.content) {
        if (props.say === 'command_output') {
          // command_output is handled by TerminalOutputRenderer component, no additional processing needed
        } else if (props.say === 'search_result') {
          nextTick(async () => {
            await processContentLines(props.content)
          })
        } else {
          nextTick(async () => {
            await processContent(props.content)
          })
        }
      }
    }
  }
)

watch(
  () => props.say,
  (newSay) => {
    if (props.content) {
      if (newSay === 'command_output') {
        // command_output is handled by TerminalOutputRenderer component, no additional processing needed
      } else if (newSay === 'search_result') {
        nextTick(async () => {
          await processContentLines(props.content)
        })
      } else if (newSay === 'command') {
        if (!editor) {
          initEditor(props.content)
        } else {
          updateEditor(props.content)
        }
      } else {
        if (editor) {
          editor.dispose()
          editor = null
        }
        nextTick(async () => {
          await processContent(props.content)
        })
      }
    }
  }
)

watch(
  () => props.partial,
  (newPartial) => {
    if (props.say === 'reasoning' && !newPartial) {
      nextTick(async () => {
        await processContent(props.content)
      })
    }
  }
)

onBeforeUnmount(() => {
  themeObserver.disconnect()
  document.removeEventListener('keydown', handleSelectedTextCopy, true)

  if (progressClockTimer) {
    clearInterval(progressClockTimer)
  }

  if (contentStableTimeout.value) {
    clearTimeout(contentStableTimeout.value)
  }
  if (editor) {
    editor.dispose()
    editor = null
  }
})

const getThinkingTitle = (content: string) => {
  const firstLineEnd = content.indexOf('\n')
  return firstLineEnd > -1 ? content.substring(0, firstLineEnd).trim() : content
}

const getThinkingContent = (content: string) => {
  const firstLineEnd = content.indexOf('\n')
  return firstLineEnd > -1 ? content.substring(firstLineEnd + 1).trim() : ''
}

const thinkingBody = computed(() => getThinkingContent(thinkingContent.value))

const thinkingBodyHtml = computed(() => {
  return renderMarkdownToHtml(thinkingBody.value, shouldUseLightweightStreamingRender.value)
})

const renderedExplanationHtml = computed(() => {
  return renderMarkdownToHtml(props.explanation || '')
})

const renderedCodeOutputHtml = computed(() => {
  if (!codeDetection.value.isCode || !props.content) {
    return ''
  }

  return renderMarkdownToHtml(`\`\`\`${codeDetection.value.language || ''}\n${props.content}\n\`\`\``)
})

const contentParts = computed(() => {
  if (!normalContent.value && codeBlocks.value.length === 0) return []

  const parts: Array<{
    type: 'text' | 'code'
    content?: string
    block?: any
    blockIndex?: number
    html?: string
  }> = []
  const segments = normalContent.value.split(/\[CODE_BLOCK_(\d+)\]/)

  segments.forEach((segment, index) => {
    if (index % 2 === 0) {
      if (segment.trim()) {
        parts.push({ type: 'text', content: segment.trim() })
      }
    } else {
      const blockIndex = parseInt(segment)
      if (!isNaN(blockIndex) && blockIndex < codeBlocks.value.length) {
        parts.push({
          type: 'code',
          block: codeBlocks.value[blockIndex],
          blockIndex
        })
      }
    }
  })

  return parts
})

const renderedContentParts = computed(() => {
  return contentParts.value.map((part) => {
    if (part.type !== 'text') {
      return part
    }

    return {
      ...part,
      html: renderMarkdownToHtml(part.content || '', shouldUseLightweightStreamingRender.value)
    }
  })
})

const stripAnsiCodes = (str: string): string => {
  return cleanAnsiEscapeSequences(str)
}

const processAnsiCodes = (str: string): string => {
  if (!str.includes('\u001b[')) return str

  let result = str
    .replace(/\u001b\[[\d;]*[HfABCDEFGJKSTijklmnpqrsu]/g, '')
    .replace(/\u001b\[\?[0-9;]*[hl]/g, '')
    .replace(/\u001b\([AB01]/g, '')
    .replace(/\u001b[=>]/g, '')
    .replace(/\u001b[NO]/g, '')
    .replace(/\u001b\]0;[^\x07]*\x07/g, '')
    .replace(/\u001b\[K/g, '')
    .replace(/\u001b\[J/g, '')
    .replace(/\u001b\[2J/g, '')
    .replace(/\u001b\[H/g, '')
    .replace(/\x00/g, '')
    .replace(/\r/g, '')
    .replace(/\x07/g, '')
    .replace(/\x08/g, '')
    .replace(/\x0B/g, '')
    .replace(/\x0C/g, '')
    .replace(/\u001b\[0m/g, '</span>') // Reset
    .replace(/\u001b\[1m/g, '<span class="ansi-bold">') // Bold
    .replace(/\u001b\[3m/g, '<span class="ansi-italic">') // Italic
    .replace(/\u001b\[4m/g, '<span class="ansi-underline">') // Underline
    .replace(/\u001b\[30m/g, '<span class="ansi-black">') // Black
    .replace(/\u001b\[31m/g, '<span class="ansi-red">') // Red
    .replace(/\u001b\[32m/g, '<span class="ansi-green">') // Green
    .replace(/\u001b\[33m/g, '<span class="ansi-yellow">') // Yellow
    .replace(/\u001b\[34m/g, '<span class="ansi-blue">') // Blue
    .replace(/\u001b\[35m/g, '<span class="ansi-magenta">') // Magenta
    .replace(/\u001b\[36m/g, '<span class="ansi-cyan">') // Cyan
    .replace(/\u001b\[37m/g, '<span class="ansi-white">') // White
    .replace(/\u001b\[90m/g, '<span class="ansi-bright-black">') // Bright Black
    .replace(/\u001b\[91m/g, '<span class="ansi-bright-red">') // Bright Red
    .replace(/\u001b\[92m/g, '<span class="ansi-bright-green">') // Bright Green
    .replace(/\u001b\[93m/g, '<span class="ansi-bright-yellow">') // Bright Yellow
    .replace(/\u001b\[94m/g, '<span class="ansi-bright-blue">') // Bright Blue
    .replace(/\u001b\[95m/g, '<span class="ansi-bright-magenta">') // Bright Magenta
    .replace(/\u001b\[96m/g, '<span class="ansi-bright-cyan">') // Bright Cyan
    .replace(/\u001b\[97m/g, '<span class="ansi-bright-white">') // Bright White
    .replace(/\u001b\[40m/g, '<span class="ansi-bg-black">') // Black background
    .replace(/\u001b\[41m/g, '<span class="ansi-bg-red">') // Red background
    .replace(/\u001b\[42m/g, '<span class="ansi-bg-green">') // Green background
    .replace(/\u001b\[43m/g, '<span class="ansi-bg-yellow">') // Yellow background
    .replace(/\u001b\[44m/g, '<span class="ansi-bg-blue">') // Blue background
    .replace(/\u001b\[45m/g, '<span class="ansi-bg-magenta">') // Magenta background
    .replace(/\u001b\[46m/g, '<span class="ansi-bg-cyan">') // Cyan background
    .replace(/\u001b\[47m/g, '<span class="ansi-bg-white">') // White background
    .replace(/\u001b\[100m/g, '<span class="ansi-bg-bright-black">') // Bright Black background
    .replace(/\u001b\[101m/g, '<span class="ansi-bg-bright-red">') // Bright Red background
    .replace(/\u001b\[102m/g, '<span class="ansi-bg-bright-green">') // Bright Green background
    .replace(/\u001b\[103m/g, '<span class="ansi-bg-bright-yellow">') // Bright Yellow background
    .replace(/\u001b\[104m/g, '<span class="ansi-bg-bright-blue">') // Bright Blue background
    .replace(/\u001b\[105m/g, '<span class="ansi-bg-bright-magenta">') // Bright Magenta background
    .replace(/\u001b\[106m/g, '<span class="ansi-bg-bright-cyan">') // Bright Cyan background
    .replace(/\u001b\[107m/g, '<span class="ansi-bg-bright-white">') // Bright White background

  result = result.replace(/\u001b\[(\d+);(\d+)m/g, (_, p1, p2) => {
    let replacement = ''

    if (p1 === '0') replacement += '</span><span>'
    else if (p1 === '1') replacement += '<span class="ansi-bold">'
    else if (p1 === '3') replacement += '<span class="ansi-italic">'
    else if (p1 === '4') replacement += '<span class="ansi-underline">'
    else if (p1 >= '30' && p1 <= '37') replacement += `<span class="ansi-${getColorName(parseInt(p1, 10) - 30)}">`
    else if (p1 >= '40' && p1 <= '47') replacement += `<span class="ansi-bg-${getColorName(parseInt(p1, 10) - 40)}">`
    else if (p1 >= '90' && p1 <= '97') replacement += `<span class="ansi-bright-${getColorName(parseInt(p1, 10) - 90)}">`
    else if (p1 >= '100' && p1 <= '107') replacement += `<span class="ansi-bg-bright-${getColorName(parseInt(p1, 10) - 100)}">`

    if (p2 === '0') replacement += '</span><span>'
    else if (p2 === '1') replacement += '<span class="ansi-bold">'
    else if (p2 === '3') replacement += '<span class="ansi-italic">'
    else if (p2 === '4') replacement += '<span class="ansi-underline">'
    else if (p2 >= '30' && p2 <= '37') replacement += `<span class="ansi-${getColorName(parseInt(p2, 10) - 30)}">`
    else if (p2 >= '40' && p2 <= '47') replacement += `<span class="ansi-bg-${getColorName(parseInt(p2, 10) - 40)}">`
    else if (p2 >= '90' && p2 <= '97') replacement += `<span class="ansi-bright-${getColorName(parseInt(p2, 10) - 90)}">`
    else if (p2 >= '100' && p2 <= '107') replacement += `<span class="ansi-bg-bright-${getColorName(parseInt(p2, 10) - 100)}">`

    return replacement
  })

  result = result.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
  result = result.replace(/\u001b\[\??\d+[hl]/g, '')
  result = result.replace(/\u001b\[K/g, '')

  const openTags = (result.match(/<span/g) || []).length
  const closeTags = (result.match(/<\/span>/g) || []).length

  if (openTags > closeTags) {
    result += '</span>'.repeat(openTags - closeTags)
  }

  return result
}

const getColorName = (index: number): string => {
  const colors = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
  return colors[index] || 'white'
}

// Reactive ref to store processed content lines with redaction applied
const processedContentLines = ref<Array<any>>([])

// Function to process content lines with secret redaction
const processContentLines = async (content: string) => {
  if (!content) {
    processedContentLines.value = []
    return
  }

  const formattedOutput = extractFinalOutput(content)

  // Apply secret redaction to the entire output if redaction is enabled
  const processedOutput = secretRedactionEnabled.value ? applySecretRedactionToMarkdown(formattedOutput, true) : formattedOutput

  const lines = processedOutput.split('\n')

  processedContentLines.value = lines.map((line) => {
    const processedLine = stripAnsiCodes(line)

    if (processedLine.startsWith('$ ') || processedLine.startsWith('# ')) {
      return {
        type: 'prompt',
        prompt: processedLine.charAt(0),
        command: processedLine.substring(2)
      }
    }

    const lsMatch = processedLine.match(/^([drwx-]+)\s+(\d+)\s+(\w+)\s+(\w+)\s+(\d+)\s+([A-Za-z]+\s+\d+\s+(?:\d{2}:\d{2}|\d{4}))\s+(.+)$/)
    if (lsMatch) {
      const [, permissions, links, user, group, size, date, name] = lsMatch
      return {
        type: 'ls',
        permissions,
        links,
        user,
        group,
        size,
        date,
        name,
        fileType: permissions.startsWith('d') ? 'directory' : permissions.includes('x') ? 'executable' : 'file'
      }
    }

    // Convert markdown strikethrough to HTML for command output
    let htmlContent = processAnsiCodes(line)
    if (secretRedactionEnabled.value && htmlContent.includes('~~')) {
      htmlContent = htmlContent.replace(/~~([^~]+)~~/g, '<del>$1</del>')
    }

    return {
      type: 'content',
      content: processedLine,
      html: htmlContent
    }
  })
}

// Computed property that returns the processed content lines
const contentLines = computed(() => {
  return processedContentLines.value
})

const isSelectionWithinContainer = (selection: Selection): boolean => {
  const container = containerRef.value
  if (!container || selection.rangeCount === 0) return false

  for (let index = 0; index < selection.rangeCount; index++) {
    const range = selection.getRangeAt(index)
    if (container.contains(range.commonAncestorContainer)) {
      return true
    }
  }

  return false
}

const handleSelectedTextCopy = (event: KeyboardEvent) => {
  const isCopyShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c'
  if (!isCopyShortcut) return

  const selection = window.getSelection()
  if (!selection || selection.isCollapsed) return
  if (!isSelectionWithinContainer(selection)) return

  const text = selection.toString()
  if (!text.trim()) return

  event.preventDefault()
  event.stopPropagation()
  navigator.clipboard.writeText(text).catch((error) => {
    logger.error('Failed to copy selected markdown text', { error })
  })
}

const copyEditorContent = () => {
  if (editor) {
    const content = editor.getValue()
    navigator.clipboard.writeText(content).then(() => {
      message.success(t('ai.copyToClipboard'))
    })
  }
}

// Get current command text for explain-command emit (editor value or props.content)
const getCommandText = (): string => (editor ? editor.getValue() : props.content) ?? ''

// Emit explain-command; loading state is shown via icon (no inline "正在解读" block). Skip if already loading to avoid double trigger (button is not disabled so hover does not show disabled cursor).
const handleExplainClick = () => {
  if (props.explanationLoading) return
  emit('explain-command', getCommandText())
}

const copyCodeContent = () => {
  if (props.content) {
    navigator.clipboard.writeText(props.content).then(() => {
      message.success(t('ai.copyToClipboard'))
    })
  }
}

const toggleCodeOutput = () => {
  isCodeExpanded.value = !isCodeExpanded.value
}

const copyBlockContent = (blockIndex: number) => {
  const container = codeEditors.value[blockIndex]
  if (container) {
    const editorInstance = monaco.editor.getEditors().find((e) => e.getContainerDomNode() === container)
    if (editorInstance) {
      const content = editorInstance.getValue()
      navigator.clipboard.writeText(content).then(() => {
        message.success(t('ai.copyToClipboard'))
      })
    }
  }
}

const copyCommandOutput = () => {
  const outputText = contentLines.value
    .map((line) => {
      if (line.type === 'prompt') {
        return `${line.prompt} ${line.command}`
      } else if (line.type === 'ls') {
        return `${line.permissions} ${line.links} ${line.user} ${line.group} ${line.size} ${line.date} ${line.name}`
      } else {
        return line.content || ''
      }
    })
    .join('\n')

  navigator.clipboard.writeText(outputText).then(() => {
    message.success(t('ai.copyToClipboard'))
  })
}

const toggleCommandOutput = () => {
  if (commandOutputActiveKey.value.includes('1')) {
    commandOutputActiveKey.value = []
  } else {
    commandOutputActiveKey.value = ['1']
  }
}

const openKbSearchResult = (item: KbSearchResultItem) => {
  eventBus.emit('openUserTab', {
    key: 'KnowledgeCenterEditor',
    title: item.name,
    props: {
      relPath: item.relPath,
      startLine: item.startLine,
      endLine: item.endLine,
      jumpToken: `${Date.now()}-${Math.random()}`
    }
  })
}

// Expose method to parent component
const setThinkingLoading = (loading: boolean) => {
  thinkingLoading.value = loading
  if (!loading) {
    isCancelled.value = true
  }
}

// Expose method to parent component
defineExpose({
  setThinkingLoading
})
</script>

<style>
pre {
  background-color: var(--bg-color-secondary);
  border-radius: var(--radius-lg);
  padding: 8px;
  overflow-x: auto;
  margin: 1em 0;
}

code {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 0.9em;
}

.command-editor-container {
  margin: 10px 0;
  border-radius: var(--radius-md);
  overflow: hidden;
  background-color: var(--command-output-bg);
  border: 1px solid var(--border-color);
  min-height: 40px;
  height: auto;
}

.thinking-measurement {
  position: absolute;
  visibility: hidden;
  pointer-events: none;
  height: auto;
  left: -9999px;
  top: -9999px;
  width: calc(100% - 10px);
  overflow: visible;
}

.thinking-collapse {
  background-color: var(--bg-color-quaternary) !important;
  border: none !important;
}

.thinking-collapse .ant-collapse-item {
  background-color: var(--bg-color-quaternary) !important;
  border: none !important;
}

.thinking-collapse .ant-collapse-header {
  background-color: var(--bg-color-quaternary) !important;
  color: var(--text-color) !important;
}

.thinking-collapse .ant-collapse-content {
  background-color: var(--bg-color-quaternary) !important;
  color: var(--text-color) !important;
  border: none !important;
}

.thinking-collapse .ant-typography {
  color: var(--text-color) !important;
}

.thinking-collapse .thinking-content {
  color: var(--text-color) !important;
}

.thinking-collapse .ant-collapse-arrow {
  color: var(--text-color) !important;
}

.thinking-collapse .anticon {
  color: var(--text-color) !important;
}

.thinking-collapse.ant-collapse {
  background: var(--bg-color-quaternary);
  border: none;
  margin-bottom: 10px;
  border-radius: var(--radius-sm) !important;
  font-size: var(--font-size-xs);
}

.thinking-collapse.ant-collapse .ant-collapse-item {
  border: none;
  background: var(--bg-color-quaternary);
  border-radius: var(--radius-sm) !important;
  overflow: hidden;
  font-size: var(--font-size-xs);
}

.thinking-collapse.ant-collapse .ant-collapse-header {
  padding: 8px 12px !important;
  border-radius: var(--radius-sm) !important;
  transition:
    color var(--motion-duration-slow) var(--motion-ease),
    background-color var(--motion-duration-slow) var(--motion-ease),
    border-color var(--motion-duration-slow) var(--motion-ease);
  color: var(--text-color) !important;
  background-color: var(--bg-color-secondary) !important;
  font-size: var(--font-size-xs) !important;
}

.thinking-collapse.ant-collapse .ant-collapse-content {
  background-color: var(--bg-color-secondary) !important;
  border-top: none;
  border-radius: 0 0 4px 4px !important;
}

.thinking-collapse.ant-collapse .ant-collapse-content-box {
  padding: 2px;
}

.thinking-collapse.ant-collapse .ant-collapse-item-active .ant-collapse-header {
  border-radius: 4px 4px 0 0 !important;
}

.thinking-collapse.ant-collapse .ant-typography {
  color: var(--text-color) !important;
  margin-bottom: 0;
  font-size: var(--font-size-xs) !important;
}

.thinking-collapse.ant-collapse .ant-collapse-header:hover {
  background-color: var(--bg-color-secondary) !important;
}

.thinking-collapse.ant-collapse .thinking-content {
  padding: 0px 5px 5px 5px;
  margin: 0;
  background-color: var(--bg-color-secondary) !important;
  border-radius: 0 0 4px 4px;
  font-size: var(--font-size-xs);
  line-height: 1.5715;
  color: var(--text-color);
}

.thinking-collapse.ant-collapse .ant-collapse-arrow {
  font-size: var(--font-size-xs);
  right: 12px;
  color: var(--text-color);
}

.thinking-collapse.ant-collapse .ant-space {
  display: flex;
  align-items: center;
  font-size: var(--font-size-xs);
}

.thinking-collapse.ant-collapse .anticon {
  display: inline-flex;
  align-items: center;
  color: var(--text-color);
  font-size: var(--font-size-xs);
}

.hljs-keyword,
.hljs-selector-tag,
.hljs-title,
.hljs-section,
.hljs-doctag,
.hljs-name,
.hljs-strong {
  font-weight: bold;
}

.hljs-comment {
  color: #7f848e;
}

.hljs-string,
.hljs-attr {
  color: #98c379;
}

.hljs-keyword,
.hljs-type {
  color: #c678dd;
}

.hljs-literal,
.hljs-number {
  color: #d19a66;
}

.hljs-tag,
.hljs-name,
.hljs-attribute {
  color: #e06c75;
}

.hljs-function,
.hljs-subst {
  color: #61afef;
}

.markdown-content {
  font-size: var(--font-size-sm);
  line-height: 1.65;
  color: var(--text-color);
  word-wrap: break-word;
  word-break: break-word;
  overflow-wrap: break-word;
  user-select: text;
  -webkit-user-select: text;
  /* Keeps figures such as sizes and percentages aligned from line to line. */
  font-variant-numeric: tabular-nums;
}

/* base.css resets every element to normal weight and lists to no marker, so
   emphasis, headings and list markers are restored here. */
.markdown-content strong,
.markdown-content b {
  font-weight: 600;
}

.markdown-content h1,
.markdown-content h2,
.markdown-content h3,
.markdown-content h4,
.markdown-content h5,
.markdown-content h6 {
  margin: 16px 0 6px;
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: 1.4;
}

.markdown-content h1 {
  font-size: var(--font-size-lg);
}

.markdown-content h2 {
  font-size: var(--font-size-md);
}

.markdown-content h1 *,
.markdown-content h2 *,
.markdown-content h3 *,
.markdown-content h4 *,
.markdown-content h5 *,
.markdown-content h6 * {
  font-weight: inherit;
}

.markdown-content > :first-child {
  margin-top: 0;
}

.markdown-content ul,
.markdown-content ol {
  padding-left: 20px;
  margin: 8px 0;
}

.markdown-content ul {
  list-style: disc;
}

.markdown-content ul ul {
  list-style: circle;
}

.markdown-content ol {
  list-style: decimal;
}

.markdown-content li {
  margin: 4px 0;
}

.markdown-content li::marker {
  color: var(--text-color-tertiary);
}

.markdown-content code {
  background-color: var(--bg-color-secondary);
  padding: 2px 4px;
  border-radius: var(--radius-sm);
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: var(--font-size-xs);
}

.markdown-content p {
  margin: 8px 0;
}

.code-collapse {
  border: none !important;
  margin-bottom: 2px;
  border-radius: var(--radius-sm) !important;
  background: transparent !important;
}

.code-collapse .ant-collapse-item {
  border: none !important;
  background: transparent !important;
}

.code-collapse .ant-collapse-header {
  color: #7e8ba3 !important;
  padding: 0 8px !important;
  background: var(--bg-color-secondary) !important;
  border-bottom: none !important;
  transition:
    color var(--motion-duration-slow) var(--motion-ease),
    background-color var(--motion-duration-slow) var(--motion-ease),
    border-color var(--motion-duration-slow) var(--motion-ease);
  min-height: 18px !important;
  height: 18px !important;
  line-height: 18px !important;
  display: flex !important;
  align-items: center !important;
  position: relative;
}
/* Match OUTPUT: no header bar hover background */
.code-collapse .ant-collapse-header:hover {
  background: var(--bg-color-secondary) !important;
}
.code-collapse .ant-collapse-header::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--bg-color-quaternary);
  border-radius: 0;
}

.code-collapse .ant-collapse-content {
  color: var(--text-color) !important;
  border: none !important;
  background: transparent !important;
}

.code-collapse .ant-collapse-content-box {
  padding: 2px 5px 2px 5px !important;
  background-color: var(--command-output-bg) !important;
}

.code-collapse .ant-typography {
  color: #7e8ba3 !important;
  margin-bottom: 0;
  font-size: var(--font-size-3xs) !important;
  line-height: 15px !important;
}
.code-collapse .ant-collapse-header .ant-typography,
.code-collapse .ant-collapse-header .ant-typography.ant-typography-secondary {
  line-height: 15px !important;
  height: 15px !important;
  display: inline-block !important;
}

.code-collapse .ant-space {
  gap: 4px !important;
  height: 100%;
  align-items: center;
}

.code-collapse .ant-collapse-header-text {
  margin-right: 0;
  margin-left: 20px;
  display: flex;
  align-items: center;
  height: 100%;
  flex: 1;
  min-width: 0;
}
.code-collapse.collapse-expand-icon-hidden .ant-collapse-header-text {
  margin-left: 0;
}

/* Command header layout and typography: same as OUTPUT header (size and spacing) */
.code-collapse .command-header-inner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: 18px;
  font-size: var(--font-size-3xs);
  line-height: 18px;
  color: #7e8ba3;
}
.code-collapse .command-header-inner .output-title-section {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
.code-collapse .command-header-inner .output-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.code-collapse .command-header-inner .output-title {
  font-size: var(--font-size-3xs) !important;
  font-weight: 500;
  color: #7e8ba3 !important;
  line-height: 18px;
  margin: 0;
}
.code-collapse .command-header-inner .output-lines {
  font-size: var(--font-size-3xs) !important;
  color: #7e8ba3 !important;
  line-height: 18px;
  margin: 0;
}
.code-collapse .command-header-inner .copy-button-header,
.code-collapse .command-header-inner .explain-button {
  height: 16px !important;
  width: 16px !important;
  min-width: 16px !important;
  padding: 0 !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
}

.code-collapse .ant-collapse-expand-icon {
  position: absolute !important;
  left: 8px !important;
  right: auto !important;
  top: 50% !important;
  transform: translateY(-50%) !important;
  margin-left: 0 !important;
  height: 18px !important;
  line-height: 18px !important;
  display: flex !important;
  align-items: center !important;
}

/* Command collapse icon: match OUTPUT (opacity transition only, no hover bg) */
.code-collapse .code-collapse-expand-icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #7e8ba3;
  opacity: 0.6;
  padding: 0;
  height: 14px;
  width: 14px;
  font-size: var(--font-size-md);
  transition: opacity var(--motion-duration-slow) var(--motion-ease);
  border-radius: 2px;
  cursor: pointer;
}
.code-collapse .code-collapse-expand-icon-wrap:hover {
  opacity: 1;
}
.code-collapse .code-collapse-expand-icon-wrap .chat-icon {
  font-size: var(--font-size-md);
}

/* When lines < 10, hide only the expand/collapse icon and prevent header click from toggling */
.code-collapse.collapse-expand-icon-hidden .ant-collapse-expand-icon {
  display: none !important;
}
.code-collapse.collapse-expand-icon-hidden .ant-collapse-header {
  pointer-events: none;
}
.code-collapse.collapse-expand-icon-hidden .ant-collapse-header .ant-collapse-header-text {
  pointer-events: auto;
}

/* Wrapper for <10 lines: provides positioning context for overlay buttons */
.monaco-wrapper {
  position: relative;
  margin: 4px 0;
}

.monaco-wrapper .monaco-container {
  margin: 0;
}

/* For <10 lines, reserve space on the right for overlay icons to avoid covering text */

/* Overlay container for buttons (outside monacoContainer to avoid DOM conflicts with Monaco) */
.monaco-overlay {
  position: absolute;
  top: -1px;
  right: -4px;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 4px;
}

.monaco-container {
  margin: 4px 0;
  border-radius: var(--radius-md);
  overflow: hidden;
  min-height: 30px;
  position: relative;
  padding: 2px 0 4px 0;
}

/* Override Monaco editor background when custom background is set */
body.has-custom-bg .monaco-editor,
body.has-custom-bg .monaco-editor .overflow-guard,
body.has-custom-bg .monaco-editor .monaco-scrollable-element,
body.has-custom-bg .monaco-editor .lines-content,
body.has-custom-bg .monaco-editor-background,
body.has-custom-bg .monaco-editor .margin {
  background-color: transparent !important;
  background: transparent !important;
}

.monaco-container.collapsed .copy-button {
  top: -30px;
  right: 30px;
}

.copy-button {
  color: var(--text-color);
  opacity: 0.6;
  transition:
    opacity var(--motion-duration-slow) var(--motion-ease),
    top var(--motion-duration-slow) var(--motion-ease),
    right var(--motion-duration-slow) var(--motion-ease);
}

.monaco-container .copy-button {
  position: absolute;
  top: -1px;
  right: -4px;
  z-index: 2;
}

.monaco-container .explain-button {
  right: 20px;
}

/* Buttons in overlay (for <10 lines case) */
.monaco-overlay .copy-button {
  position: static;
}

.monaco-overlay .explain-button {
  position: static;
}

.explain-icon,
.explain-icon-loading {
  width: 11px !important;
  height: 11px !important;
  font-size: var(--font-size-2xs) !important;
  vertical-align: middle;
  opacity: 0.6;
  color: var(--text-color);
}
.explain-icon svg,
.explain-icon-loading svg {
  width: 11px !important;
  height: 11px !important;
}

/* Spinning icon when explain is loading (replaces question mark) */
.explain-icon-loading {
  animation: explain-spin 1s linear infinite;
  opacity: 0.8;
  color: var(--text-color);
}

@keyframes explain-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.command-explain-block {
  padding: 0 10px 6px 10px;
  border-radius: var(--radius-md);
  background-color: var(--command-output-bg);
}

/* When code preview is <10 lines, reduce the gap to visually connect blocks */

/* Also reduce monaco-wrapper bottom margin when <10 lines to eliminate gap */

/* When <10 lines: align AI explain block with code area (content-box has 5px padding) */

/* Top padding for command area when <10 lines for visual breathing room */

/* Theme-aware styles for AI explain collapse (light/dark) */
.command-explain-collapse.ant-collapse {
  background: var(--command-output-bg) !important;
  border: none !important;
}

.command-explain-collapse .ant-collapse-item {
  border: none !important;
  background: var(--command-output-bg) !important;
}

.command-explain-collapse .ant-collapse-header {
  padding: 2px 0 !important;
  background: var(--command-output-bg) !important;
  color: var(--text-color) !important;
  border: none !important;
}

.command-explain-collapse .ant-collapse-content {
  background: var(--command-output-bg) !important;
  border: none !important;
}

.command-explain-collapse .ant-collapse-content-box {
  background: var(--command-output-bg) !important;
  color: var(--text-color) !important;
  padding: 3px 0 2px 0 !important;
}

.command-explain-collapse .ant-collapse-arrow {
  color: var(--text-color) !important;
}

.command-explain-title {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--text-color);
}

.command-explain-content {
  font-size: var(--font-size-sm);
  line-height: 1.5;
  color: var(--text-color) !important;
}

/* Override paragraph margin in AI explain block to avoid wide vertical spacing */
.command-explain-content.markdown-content p {
  margin: 0;
}

.command-explain-content.markdown-content p,
.command-explain-content.markdown-content span,
.command-explain-content.markdown-content div,
.command-explain-content.markdown-content strong,
.command-explain-content.markdown-content em {
  color: var(--text-color) !important;
}

.copy-button:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}

.thinking-icon {
  font-size: var(--font-size-md);
  vertical-align: middle;
}

.copy-icon {
  color: var(--text-color-secondary);
  font-size: var(--font-size-xs);
  vertical-align: middle;
}

.markdown-content pre {
  background-color: var(--bg-color-secondary);
  border-radius: var(--radius-lg);
  padding: 8px;
  overflow-x: hidden;
  margin: 1em 0;
  white-space: pre-wrap;
  word-wrap: break-word;
}

.markdown-content pre code {
  white-space: pre-wrap;
  word-wrap: break-word;
}

.markdown-content del,
.markdown-content s,
.command-output del,
.command-output s {
  color: #999;
  text-decoration-color: #ff6b6b;
  text-decoration-thickness: 2px;
  opacity: 0.7;
}

.command-output-container {
  margin: 4px 0;
  border-radius: var(--radius-md);
  overflow: hidden;
  background-color: var(--command-output-bg);
  border: 1px solid var(--border-color);
  min-height: 30px;
  height: auto;
}

.command-output-header {
  position: relative;
  height: 18px;
  background: var(--bg-color-secondary);
  border-bottom: 1px solid var(--bg-color-quaternary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px;
  font-size: var(--font-size-3xs);
  color: #7e8ba3;
}

.terminal-output-container {
  margin: 10px 0;
  border-radius: var(--radius-md);
  overflow-x: auto;
  overflow-y: visible;
  background-color: var(--command-output-bg);
  border: 1px solid var(--border-color);
  min-height: 40px;
  height: auto;
  width: 100%;
  max-width: 100%;
}

.terminal-output-header {
  position: relative;
  height: 18px;
  background: var(--bg-color-secondary);
  border-bottom: 1px solid var(--bg-color-quaternary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px;
  font-size: var(--font-size-3xs);
  color: #7e8ba3;
  border-radius: 6px 6px 0 0;
}

.output-title-section {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  flex: 1;
}

.output-title {
  font-weight: 500;
  color: #7e8ba3;
}

.output-title .output-icon {
  margin-right: 6px;
  font-size: var(--font-size-xs);
  vertical-align: -1px;
}

.output-duration {
  margin-left: 4px;
  font-size: var(--font-size-3xs);
  color: #7e8ba3;
  font-variant-numeric: tabular-nums;
}

.output-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.output-lines {
  font-size: var(--font-size-3xs);
  color: #7e8ba3;
}

.copy-button-header {
  color: var(--text-color);
  opacity: 0.6;
  transition: opacity var(--motion-duration-slow) var(--motion-ease);
  padding: 0;
  height: 16px;
  width: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.copy-button-header:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}

.toggle-button {
  color: #7e8ba3 !important;
  opacity: 0.6;
  transition: opacity var(--motion-duration-slow) var(--motion-ease);
  padding: 0;
  height: 16px;
  width: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-3xs);
  font-weight: bold;
}
.toggle-button .chat-icon {
  color: #7e8ba3 !important;
}
.toggle-button:hover {
  color: #7e8ba3 !important;
  opacity: 1;
}
.toggle-button:hover .chat-icon {
  color: #7e8ba3 !important;
}

.command-output {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  background-color: var(--command-output-bg);
  color: var(--text-color);
  padding: 12px;
  border-radius: 0 0 8px 8px;
  white-space: pre-wrap;
  word-wrap: break-word;
  font-size: var(--font-size-xs);
  box-shadow: var(--shadow-md);
  border: 1px solid var(--border-color);
  border-top: none;
  overflow: hidden;
  overflow-x: auto;
  position: relative;
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* Constrain search_result block height and enable vertical scrolling */
.search-result .command-output {
  max-height: 220px;
  overflow-y: auto;
  font-size: var(--font-size-2xs);
}

.search-result .command-output-header {
  cursor: pointer;
}

.kb-search-result-link {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--primary-color);
  text-align: left;
  cursor: pointer;
  font: inherit;
  line-height: inherit;
  white-space: normal;
  word-break: break-all;
}

.kb-search-result-link:hover {
  color: var(--primary-color-hover);
  text-decoration: underline;
}

.command-output .error {
  color: #e06c75;
  font-weight: 500;
}

.command-output .success {
  color: #98c379;
}

.command-output .warning {
  color: #e5c07b;
}

.command-output .info {
  color: #61afef;
}

.command-output .directory {
  color: #61afef;
  font-weight: 500;
}

.command-output .file {
  color: var(--text-color);
}

.command-output .executable {
  color: #98c379;
  font-weight: 500;
}

.command-output .link {
  color: #c678dd;
  text-decoration: underline;
}

.command-output .line-number {
  color: #636d83;
  margin-right: 8px;
  user-select: none;
}

.command-output .highlight {
  background-color: rgba(255, 255, 255, 0.1);
  border-radius: 2px;
  padding: 0 2px;
}

.command-output .cursor {
  display: inline-block;
  width: 8px;
  height: 16px;
  background-color: var(--text-color);
  animation: blink 1s step-end infinite;
  margin-left: 2px;
  vertical-align: middle;
}

@keyframes blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0;
  }
}

.command-output pre {
  margin: 8px 0;
  padding: 8px;
  background-color: rgba(0, 0, 0, 0.2);
  border-radius: var(--radius-sm);
  overflow-x: auto;
  white-space: pre;
  width: 100%;
}

.command-output code {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: var(--font-size-sm);
  padding: 2px 4px;
  background-color: rgba(0, 0, 0, 0.2);
  border-radius: var(--radius-sm);
  white-space: pre;
}

.command-output .table {
  border-collapse: collapse;
  width: 100%;
  margin: 8px 0;
  table-layout: fixed;
}

.command-output .table th,
.command-output .table td {
  padding: 4px 8px;
  text-align: left;
  border-bottom: 1px solid #2a2a2a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-output .table th:last-child,
.command-output .table td:last-child {
  width: 100%;
}

.command-output .table th:not(:last-child),
.command-output .table td:not(:last-child) {
  width: auto;
  white-space: nowrap;
}

.command-output .progress-bar {
  height: 4px;
  background-color: var(--bg-color-secondary);
  border-radius: 2px;
  margin: 8px 0;
  overflow: hidden;
}

.command-output .progress-bar-fill {
  height: 100%;
  background-color: #61afef;
  border-radius: 2px;
  transition: width var(--motion-duration-slow) var(--motion-ease);
}

.command-output .output-line {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  min-width: max-content;
  width: 100%;
}

.command-output .output-line > * {
  flex-shrink: 0;
}

.command-output .output-line .content {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: normal;
  word-break: break-all;
}

.command-output .permissions {
  color: #e5c07b;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  width: 80px;
  flex-shrink: 0;
}

.command-output .links {
  color: #98c379;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  width: 20px;
  flex-shrink: 0;
}

.command-output .user {
  color: #e06c75;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  width: 80px;
  flex-shrink: 0;
}

.command-output .group {
  color: #c678dd;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  width: 80px;
  flex-shrink: 0;
}

.command-output .size {
  color: #56b6c2;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  width: 60px;
  flex-shrink: 0;
}

.command-output .date {
  color: #d19a66;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  width: 120px;
  flex-shrink: 0;
}

.command-output .filename {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-output .prompt {
  color: #98c379;
  font-weight: 500;
  margin-right: 4px;
  flex-shrink: 0;
}

.command-output .command {
  color: #61afef;
  font-weight: 500;
  flex-shrink: 0;
}

.command-output .output {
  color: #d4d4d4;
  margin: 4px 0;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: normal;
  word-break: break-all;
}

/* ANSI Color Styles */
.ansi-black {
  color: #000000;
}

.ansi-red {
  color: #e06c75;
}

.ansi-green {
  color: #98c379;
}

.ansi-yellow {
  color: #e5c07b;
}

.ansi-blue {
  color: #61afef;
}

.ansi-magenta {
  color: #c678dd;
}

.ansi-cyan {
  color: #4a9ba8;
}

.ansi-white {
  color: #abb2bf;
}

.ansi-bright-black {
  color: #5c6370;
}

.ansi-bright-red {
  color: #ff7b86;
}

.ansi-bright-green {
  color: #b5e890;
}

.ansi-bright-yellow {
  color: #ffd68a;
}

.ansi-bright-blue {
  color: #79c0ff;
}

.ansi-bright-magenta {
  color: #d8a6ff;
}

.ansi-bright-cyan {
  color: #6bb6c7;
}

.ansi-bright-white {
  color: #ffffff;
}

/* ANSI Background Colors */
.ansi-bg-black {
  background-color: #000000;
}

.ansi-bg-red {
  background-color: #e06c75;
}

.ansi-bg-green {
  background-color: #98c379;
}

.ansi-bg-yellow {
  background-color: #e5c07b;
}

.ansi-bg-blue {
  background-color: #61afef;
}

.ansi-bg-magenta {
  background-color: #c678dd;
}

.ansi-bg-cyan {
  background-color: #56b6c2;
}

.ansi-bg-white {
  background-color: #abb2bf;
}

.ansi-bg-bright-black {
  background-color: #5c6370;
}

.ansi-bg-bright-red {
  background-color: #ff7b86;
}

.ansi-bg-bright-green {
  background-color: #b5e890;
}

.ansi-bg-bright-yellow {
  background-color: #ffd68a;
}

.ansi-bg-bright-blue {
  background-color: #79c0ff;
}

.ansi-bg-bright-magenta {
  background-color: #d8a6ff;
}

.ansi-bg-bright-cyan {
  background-color: #7ce8ff;
}

.ansi-bg-bright-white {
  background-color: #ffffff;
}

/* ANSI Text Formatting */
.ansi-bold {
  font-weight: bold;
}

.ansi-italic {
  font-style: italic;
}

.ansi-underline {
  text-decoration: underline;
}

.code-content-body {
  padding: 12px;
  background: var(--command-output-bg);
  color: var(--text-color);
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
  font-size: var(--font-size-sm);
  line-height: 1.5;
  overflow-x: auto;
  border-radius: 0 0 8px 8px;
  box-shadow: var(--shadow-md);
  border: 1px solid var(--border-color);
  border-top: none;
}

.code-content-body pre {
  margin: 0;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 0;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}

.code-content-body code {
  background: transparent;
  padding: 0;
  border: none;
  border-radius: 0;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}

.command-output::-webkit-scrollbar {
  height: var(--scrollbar-size-thin);
}

.command-output::-webkit-scrollbar-track {
  background: transparent;
}

/* Info message styling */
.info-message {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--primary-color) 10%, transparent),
    color-mix(in srgb, var(--primary-color) 5%, transparent)
  );
  border-left: 3px solid var(--primary-color);
  border-radius: var(--radius-md);
  padding: 12px 16px;
  margin: 8px 0;
  font-size: var(--font-size-md);
  line-height: 1.5;
  color: var(--text-color);
  position: relative;
  overflow: hidden;
}

.info-message::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--primary-color) 30%, transparent), transparent);
}

.info-message p {
  margin: 0;
  font-weight: 500;
}

.info-message p:first-child {
  margin-top: 0;
}

.info-message p:last-child {
  margin-bottom: 0;
}

/* Dark theme adjustments for info messages */
.theme-dark .info-message {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--primary-color) 15%, transparent),
    color-mix(in srgb, var(--primary-color) 8%, transparent)
  );
  border-left-color: var(--primary-color-hover);
}

/* SSH Info message styling - Agent-like appearance */
.ssh-info-message {
  background-color: transparent;
  color: var(--text-color-secondary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
  padding: 4px 0;
  margin: 2px 0;
  border-radius: 0;
  border: none;
  font-style: italic;
  opacity: 0.8;
}

.ssh-info-message p {
  margin: 0;
  font-weight: 400;
}

.ssh-info-message p:first-child {
  margin-top: 0;
}

.ssh-info-message p:last-child {
  margin-bottom: 0;
}

/* Dark theme adjustments for SSH info messages */
.theme-dark .ssh-info-message {
  color: var(--text-color-tertiary);
}

.skill-activated-notice {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 4px 8px;
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  background-color: color-mix(in srgb, var(--warning-color) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--warning-color) 25%, transparent);
  font-size: var(--font-size-xs);
  line-height: 1.5;
  color: var(--warning-color);
}

.skill-activated-icon {
  font-size: var(--font-size-md);
}

.skill-activated-text {
  font-weight: 500;
}

.kb-search-progress {
  margin: 6px 8px 10px;
  color: var(--text-color);
}

.kb-search-progress-header {
  display: flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  gap: 8px;
  color: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  text-align: left;
}

.kb-search-progress-header.toggleable {
  cursor: pointer;
}

.kb-search-progress-toggle {
  margin-left: auto;
  color: var(--text-color-tertiary);
  font-size: var(--font-size-2xs);
}

.kb-search-progress-status,
.kb-search-progress-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  border: 1px solid var(--text-color-tertiary);
  border-radius: 50%;
  color: var(--ant-primary-color, var(--primary-color));
  font-size: 9px;
  line-height: 1;
}

.kb-search-progress-status.loading,
.kb-search-progress-step.active .kb-search-progress-dot {
  border-color: var(--ant-primary-color, var(--primary-color));
  border-right-color: transparent;
  animation: kb-search-progress-spin 0.8s linear infinite;
}

.kb-search-progress-status.failed,
.kb-search-progress-step.failed .kb-search-progress-dot {
  border-color: var(--error-color);
  color: var(--error-color);
}

.kb-search-progress-steps {
  margin-top: 10px;
  margin-left: 7px;
}

.kb-search-progress-step {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 25px;
  gap: 8px;
  color: var(--text-color-tertiary);
  font-size: var(--font-size-2xs);
}

.kb-search-progress-step:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 22px;
  bottom: -6px;
  left: 7px;
  width: 1px;
  background: var(--border-color);
}

.kb-search-progress-step.completed,
.kb-search-progress-step.active {
  color: var(--text-color);
}

.kb-search-progress-step.completed .kb-search-progress-dot {
  border-color: var(--ant-primary-color, var(--primary-color));
}

.kb-search-progress-label {
  min-width: 0;
}

.kb-search-progress-detail {
  margin-left: auto;
  color: var(--text-color-tertiary);
  white-space: nowrap;
}

@keyframes kb-search-progress-spin {
  to {
    transform: rotate(360deg);
  }
}

.kb-search-result-list {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  margin: 6px 0 0 29px;
  font-size: var(--font-size-2xs);
}

.command-output::-webkit-scrollbar-thumb {
  background: var(--bg-color-quaternary);
  border-radius: 1px;
}
</style>
