<template>
  <div class="tabs-panel">
    <!-- dockview-vue mounts each panel outside the app's provide chain, so the Ant Design
         config from App.vue does not reach it. Repeat it here. -->
    <a-config-provider
      :theme="antdTheme"
      :auto-insert-space-in-button="false"
    >
      <template v-if="localTab && localTab.id !== ''">
        <div
          class="tabs-content"
          :class="{ 'transparent-bg': isTransparent }"
        >
          <template v-if="localTab.organizationId && localTab.organizationId !== ''">
            <sshConnect
              :key="`main-terminal-${localTab.id}`"
              :ref="(el) => setSshConnectRef(el, localTab.id)"
              :server-info="localTab"
              :connect-data="localTab.data"
              :active-tab-id="localTab.id"
              :current-connection-id="localTab.id"
              :is-active="isActive"
              @close-tab-in-term="closeTab"
              @create-new-term="createNewTerm"
              @terminal-activity="handleTerminalActivity"
            />
          </template>
          <template v-else-if="localTab.type === 'k8s'">
            <K8sConnect
              :key="`k8s-terminal-${localTab.id}`"
              :ref="(el) => setK8sConnectRef(el, localTab.id)"
              :server-info="localTab"
              :active-tab-id="localTab.id"
              :is-active="isActive"
              @close-tab-in-term="closeTab"
            />
          </template>
          <template v-else>
            <UserInfo v-if="localTab.content === 'userInfo'" />
            <UserConfig v-if="localTab.content === 'userConfig'" />
            <NotificationConfig v-if="localTab.content === 'notificationConfig'" />
            <Files v-if="localTab.content === 'files'" />
            <KnowledgeCenterEditor
              v-if="localTab.content === 'KnowledgeCenterEditor' && localTab.props"
              :rel-path="localTab.props.relPath || ''"
              :start-line="localTab.props.startLine"
              :end-line="localTab.props.endLine"
              :jump-token="localTab.props.jumpToken"
              :mode="localTab.mode"
            />
            <SkillDetail
              v-if="localTab.content === 'skillDetail' && localTab.props"
              :skill-name="localTab.props.itemId || ''"
            />
            <ScheduledTaskDetail
              v-if="localTab.content === 'scheduledTaskDetail' && localTab.props"
              :task-id="localTab.props.itemId || ''"
            />
            <Kubernetes v-if="localTab.content === 'kubernetes'" />
            <K8sClusterConfig v-if="localTab.content === 'k8sClusterConfig'" />
            <AliasConfig v-if="localTab.content === 'aliasConfig'" />
            <jumpserverSupport v-if="localTab.content === 'jumpserverSupport'" />
            <AssetConfig v-if="localTab.content === 'assetConfig'" />
            <OnboardingGuide v-if="localTab.content === 'onboardingGuide'" />
            <KeyManagement v-if="localTab.content === 'keyManagement'" />
            <McpConfigEditor v-if="localTab.content === 'mcpConfigEditor'" />
            <CommonConfigEditor
              v-if="localTab.content === 'CommonConfigEditor' && localTab.props"
              :file-path="localTab.props.filePath || ''"
              :plugin-id="localTab.props.pluginId || ''"
              :initial-content="localTab.props.initialContent || ''"
            />
            <AssetManagement
              v-if="localTab.content === 'assetManagement' && localTab.props"
              :organization-uuid="localTab.props.organizationUuid || ''"
            />
            <SecurityConfigEditor v-if="localTab.content === 'securityConfigEditor'" />
            <KeywordHighlightEditor v-if="localTab.content === 'keywordHighlightEditor'" />
            <!-- prettier-ignore -->
            <PluginDetail
              v-if="localTab.content.startsWith('plugins:') && localTab.props"
              :plugin-info="(localTab as any)"
              @uninstall-plugin="uninstallPlugin"
            />
          </template>
        </div>
      </template>
    </a-config-provider>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, ComponentPublicInstance, onBeforeUnmount, onMounted, watch, nextTick } from 'vue'
import { userConfigStore } from '@/store/userConfigStore'
import 'splitpanes/dist/splitpanes.css'
import UserInfo from '@views/components/LeftTab/config/userInfo.vue'
import UserConfig from '@views/components/LeftTab/config/userConfig.vue'
import NotificationConfig from '@views/components/Notification/NotificationConfig.vue'
import AssetConfig from '@views/components/LeftTab/config/assetConfig.vue'
import AliasConfig from '@views/components/Extensions/aliasConfig.vue'
import jumpserverSupport from '@views/components/Extensions/jumpserverSupport.vue'
import KeyManagement from '@views/components/LeftTab/config/keyManagement.vue'
import SshConnect from '@views/components/Ssh/sshConnect.vue'
import K8sConnect from '@views/components/K8s/K8sConnect.vue'
import Files from '@views/components/Files/index.vue'
import KnowledgeCenterEditor from '@views/components/Editors/KnowledgeCenterEditor.vue'
import SkillDetail from '@views/components/Skills/SkillDetail.vue'
import ScheduledTaskDetail from '@views/components/ScheduledTasks/ScheduledTaskDetail.vue'
import Kubernetes from '@views/components/Kubernetes/index.vue'
import K8sClusterConfig from '@views/components/K8s/K8sClusterConfig.vue'
import McpConfigEditor from '@views/components/Editors/McpConfigEditor.vue'
import CommonConfigEditor from '@views/components/Editors/CommonConfigEditor.vue'
import SecurityConfigEditor from '@views/components/Editors/SecurityConfigEditor.vue'
import KeywordHighlightEditor from '@views/components/Editors/KeywordHighlightEditor.vue'
import PluginDetail from '@views/components/Extensions/pluginDetail.vue'
import AssetManagement from '@views/components/LeftTab/config/assetManagement.vue'
import OnboardingGuide from '@/components/global/onboarding/OnboardingGuide.vue'
import type { IDockviewPanelProps } from 'dockview-vue'
import { useI18n } from 'vue-i18n'
import { activeThemePreset } from '@/themes/applyTheme'
import { buildAntdTheme } from '@/themes/antdTheme'
import { createTabActivityIndicator, formatDuration, type TerminalActivity } from '@views/components/Ssh/utils/terminalActivity'

interface TabItem {
  id: string
  title: string
  content: string
  type?: string
  organizationId?: string
  ip?: string
  data?: any
  props?: {
    pluginId: string
    fromLocal?: boolean
    filePath?: string
    initialContent?: string
    relPath?: string
    startLine?: number
    endLine?: number
    jumpToken?: number | string
    organizationUuid?: string
    // Skill name or scheduled task id shown by a detail tab; empty for a new item
    itemId?: string
  }
  mode?: 'editor' | 'preview'
  closeCurrentPanel?: (panelId?: string) => void
  createNewPanel?: (isClone: boolean, direction: string, panelId?: string) => void
}

const antdTheme = computed(() => buildAntdTheme(activeThemePreset.value))

const props = defineProps<{
  params: IDockviewPanelProps
}>()

const localTab = computed(() => props.params.params as TabItem)
const configStore = userConfigStore()
const isTransparent = computed(() => !!configStore.getUserConfig.background.image)

const closeTab = () => {
  if (localTab.value?.closeCurrentPanel) {
    // The bound callback owns the Dockview ID, which differs from the tab ID for clones.
    localTab.value.closeCurrentPanel()
  }
}

const uninstallPlugin = (value) => {
  if (localTab.value?.closeCurrentPanel) {
    localTab.value.closeCurrentPanel('panel_' + value)
  }
}

const createNewTerm = () => {
  if (localTab.value?.createNewPanel) {
    localTab.value.createNewPanel(true, 'within')
  }
}

const termRefMap = ref<Record<string, any>>({})
const sshConnectRefMap = ref<Record<string, any>>({})
const k8sConnectRefMap = ref<Record<string, any>>({})

const setSshConnectRef = (el: Element | ComponentPublicInstance | null, tabId: string) => {
  if (el && '$props' in el) {
    sshConnectRefMap.value[tabId] = el as ComponentPublicInstance & {
      getTerminalBufferContent: () => string | null
      focus: () => void
    }
  } else {
    delete sshConnectRefMap.value[tabId]
  }
}

const setK8sConnectRef = (el: Element | ComponentPublicInstance | null, tabId: string) => {
  if (el && '$props' in el) {
    k8sConnectRefMap.value[tabId] = el as ComponentPublicInstance & {
      getTerminalBufferContent: () => string | null
      focus: () => void
      handleResize: () => void
    }
  } else {
    delete k8sConnectRefMap.value[tabId]
  }
}

const resizeTerm = (termid: string = '') => {
  if (termid) {
    setTimeout(() => {
      const instance = sshConnectRefMap.value[termid] || k8sConnectRefMap.value[termid] || termRefMap.value[termid]
      instance?.handleResize?.()
    })
  } else {
    const instances = new Set<any>([
      ...Object.values(sshConnectRefMap.value),
      ...Object.values(k8sConnectRefMap.value),
      ...Object.values(termRefMap.value)
    ])
    for (const instance of instances) {
      instance?.handleResize?.()
    }
  }
}

async function getTerminalOutputContent(tabId: string): Promise<string | null> {
  const sshConnectInstance = sshConnectRefMap.value[tabId]
  if (sshConnectInstance && typeof sshConnectInstance.getTerminalBufferContent === 'function') {
    try {
      const output = await sshConnectInstance.getTerminalBufferContent()
      return output
    } catch (error: any) {
      return 'Error retrieving output from sshConnect component.'
    }
  }

  const k8sConnectInstance = k8sConnectRefMap.value[tabId]
  if (k8sConnectInstance && typeof k8sConnectInstance.getTerminalBufferContent === 'function') {
    try {
      const output = await k8sConnectInstance.getTerminalBufferContent()
      return output
    } catch (error: any) {
      return 'Error retrieving output from K8sConnect component.'
    }
  }

  const termInstance = termRefMap.value[tabId]
  if (termInstance && typeof termInstance.getTerminalBufferContent === 'function') {
    try {
      const output = await termInstance.getTerminalBufferContent()
      return output
    } catch (error: any) {
      return 'Error retrieving output from Term component.'
    }
  }
  return `Instance for tab ${tabId} not found or method missing.`
}

const isActive = ref(!!props.params?.api?.isActive)

let dimensionsDisposable: { dispose: () => void } | null = null
let visibilityDisposable: { dispose: () => void } | null = null

const { t } = useI18n()

// Bell and long-command hints for a terminal the user is not looking at.
const tabActivity = createTabActivityIndicator({
  getTabElement: () => props.params?.containerApi?.getPanel(props.params.api.id)?.view?.tab?.element,
  isPanelVisible: () => props.params?.api?.isVisible !== false
})

const handleTerminalActivity = (activity: TerminalActivity) => {
  const body =
    activity.kind === 'bell'
      ? t('term.bellReceived')
      : t('term.commandFinished', { command: activity.command.slice(0, 80), duration: formatDuration(activity.durationMs) })
  tabActivity.report(localTab.value?.title || '', body)
}

const clearTabActivity = () => tabActivity.clear()

watch(
  () => [isActive.value, localTab.value?.id],
  ([newIsActive, tabId]) => {
    if (newIsActive && localTab.value?.organizationId !== '' && tabId && typeof tabId === 'string') {
      nextTick(() => {
        nextTick(() => {
          const sshConnectInstance = sshConnectRefMap.value[tabId]
          if (sshConnectInstance && typeof sshConnectInstance.focus === 'function') {
            setTimeout(() => {
              sshConnectInstance.focus()
            }, 50)
          }
        })
      })
    }
  },
  { immediate: false }
)

onMounted(() => {
  isActive.value = !!props.params?.api?.isActive
  props.params?.api?.onDidActiveChange?.((event) => {
    isActive.value = event.isActive
  })

  // Dockview panel dimensions can change after the outer split pane has
  // finished its own layout pass. Ask the embedded terminal to fit against
  // the final panel size so its xterm columns match the remote PTY.
  const disposable = props.params?.api?.onDidDimensionsChange?.(() => {
    nextTick(() => resizeTerm(localTab.value?.id))
  })
  if (disposable && typeof disposable.dispose === 'function') {
    dimensionsDisposable = disposable
  }

  visibilityDisposable = props.params?.api?.onDidVisibilityChange?.(clearTabActivity) ?? null
  window.addEventListener('focus', clearTabActivity)
})

onBeforeUnmount(() => {
  dimensionsDisposable?.dispose()
  dimensionsDisposable = null
  visibilityDisposable?.dispose()
  visibilityDisposable = null
  window.removeEventListener('focus', clearTabActivity)
})

defineExpose({
  resizeTerm,
  getTerminalOutputContent
})
</script>

<style scoped>
.tabs-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.tabs-content {
  flex: 1;
  overflow: auto;
  background-color: var(--bg-color);

  &.transparent-bg {
    background-color: transparent !important;
  }
}
</style>

<style>
/* Dot on a Dockview tab header whose terminal rang the bell or finished a long command in the background. */
.dv-default-tab.has-terminal-activity .dv-default-tab-content::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--warning-color);
  vertical-align: middle;
}
</style>
