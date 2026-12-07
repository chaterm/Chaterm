<template>
  <div
    class="mcp-container"
    :class="{ 'transparent-bg': isTransparent }"
  >
    <a-card
      :bordered="false"
      class="mcp-toolbar-card"
      :style="transparentCardStyle"
      :body-style="transparentCardBodyStyle"
    >
      <div class="mcp-toolbar">
        <div class="toolbar-info">
          <div class="toolbar-title">MCP Servers</div>
          <div class="toolbar-description">{{ $t('mcp.description') }}</div>
        </div>
        <a-button
          type="primary"
          data-testid="add-server-btn"
          @click="openConfigInEditor"
        >
          <PlusOutlined />
          {{ $t('mcp.addServer') }}
        </a-button>
      </div>
    </a-card>

    <a-card
      class="mcp-toolbar-card external-mcp-card"
      :bordered="false"
      :style="transparentCardStyle"
      :body-style="transparentCardBodyStyle"
    >
      <div class="external-mcp-header">
        <div class="external-mcp-brand">
          <div class="external-mcp-icon">
            <ApiOutlined />
          </div>
          <div class="toolbar-info">
            <div class="toolbar-title">{{ $t('mcp.externalTitle') }}</div>
            <div class="toolbar-description">{{ $t('mcp.externalDescription') }}</div>
          </div>
        </div>
        <div class="external-mcp-status-control">
          <span
            class="external-mcp-status"
            :class="{ enabled: externalMcpEnabled }"
          >
            {{ $t(externalMcpEnabled ? 'mcp.externalEnabled' : 'mcp.externalDisabled') }}
          </span>
          <a-switch
            v-model:checked="externalMcpEnabled"
            :loading="externalMcpLoading"
            @change="toggleExternalMcp"
          />
        </div>
      </div>

      <div
        v-if="externalMcpStatus.endpoint"
        class="external-mcp-body"
      >
        <div class="external-mcp-field-label">{{ $t('mcp.endpoint') }}</div>
        <div class="external-mcp-endpoint-row">
          <LinkOutlined class="external-mcp-endpoint-icon" />
          <span class="external-mcp-endpoint">{{ externalMcpStatus.endpoint }}</span>
          <a-button
            type="text"
            size="small"
            class="external-mcp-copy"
            @click="copyExternalConfig"
          >
            <CopyOutlined />
            {{ $t('mcp.copyExternalConfig') }}
          </a-button>
        </div>
        <a-collapse
          :bordered="false"
          class="external-mcp-install"
        >
          <a-collapse-panel key="install">
            <template #header>
              <div class="external-mcp-install-header">
                <span>{{ $t('mcp.installInstructions') }}</span>
                <a-button
                  type="text"
                  size="small"
                  class="external-mcp-install-copy"
                  :title="$t('mcp.copyInstallInstructions')"
                  :aria-label="$t('mcp.copyInstallInstructions')"
                  @click.stop="copyInstallInstructions"
                >
                  <CopyOutlined />
                </a-button>
              </div>
            </template>
            <pre class="external-mcp-install-text">{{ installInstructions }}</pre>
          </a-collapse-panel>
        </a-collapse>
      </div>
    </a-card>

    <div class="server-list">
      <EmptyState
        v-if="displayServers.length === 0"
        :title="$t('mcp.noServers')"
      />

      <a-card
        v-for="server in displayServers"
        :key="server.name"
        class="server-card"
        :class="{ 'server-card-loading': loadingServers.has(server.name) }"
        :bordered="false"
        :style="transparentCardStyle"
        :body-style="transparentCardBodyStyle"
      >
        <a-collapse
          :bordered="false"
          class="server-collapse"
        >
          <a-collapse-panel
            :key="server.name"
            class="server-panel"
          >
            <template #header>
              <div class="server-header">
                <div class="server-title">
                  <span class="server-name">{{ server.name }}</span>
                </div>
                <div
                  class="server-actions"
                  @click.stop
                >
                  <a-badge
                    :status="getStatusBadge(server.status)"
                    class="status-badge"
                  />
                  <a-button
                    size="small"
                    type="text"
                    data-testid="server-edit-btn"
                    :disabled="loadingServers.has(server.name)"
                    @click="openConfigInEditor"
                  >
                    <EditOutlined />
                  </a-button>
                  <a-popconfirm
                    :title="$t('mcp.deleteServerConfirm', { name: server.name })"
                    :ok-text="$t('common.delete')"
                    :cancel-text="$t('common.cancel')"
                    ok-type="danger"
                    :disabled="loadingServers.has(server.name)"
                    @confirm="deleteServer(server.name)"
                  >
                    <a-button
                      size="small"
                      type="text"
                      danger
                      :disabled="loadingServers.has(server.name)"
                    >
                      <DeleteOutlined />
                    </a-button>
                  </a-popconfirm>
                  <a-switch
                    :checked="!server.disabled"
                    :loading="loadingServers.has(server.name)"
                    :disabled="loadingServers.has(server.name)"
                    size="small"
                    @change="(checked) => toggleServerDisabled(server.name, !checked)"
                  />
                </div>
              </div>
            </template>

            <div class="server-content">
              <div
                v-if="server.error"
                class="server-error"
              >
                <ExclamationCircleOutlined />
                <span>{{ server.error }}</span>
              </div>

              <a-tabs
                class="server-tabs"
                default-active-key="tools"
              >
                <a-tab-pane
                  key="tools"
                  :tab="`Tools (${server.tools?.length || 0})`"
                >
                  <div
                    v-if="server.tools && server.tools.length > 0"
                    class="section-content"
                  >
                    <div
                      v-for="tool in server.tools"
                      :key="tool.name"
                      class="tool-item"
                      :class="{ 'tool-item-disabled': !isToolEnabled(server.name, tool.name) }"
                    >
                      <div class="tool-header">
                        <span class="tool-icon">🔧</span>
                        <span
                          class="tool-name"
                          @click="toggleToolState(server.name, tool.name)"
                          >{{ tool.name }}</span
                        >
                        <a-badge
                          :status="isToolEnabled(server.name, tool.name) ? 'success' : 'default'"
                          class="tool-state-badge"
                        />
                        <span
                          v-if="tool.readOnly"
                          class="tool-readonly-badge"
                          >{{ $t('mcp.readOnly') }}</span
                        >
                      </div>
                      <div
                        v-if="tool.description"
                        class="tool-description"
                      >
                        {{ tool.description }}
                      </div>
                      <a-collapse
                        v-if="tool.inputSchema && tool.inputSchema.properties"
                        :bordered="false"
                        class="tool-parameters-collapse"
                      >
                        <a-collapse-panel
                          key="parameters"
                          class="parameters-panel"
                        >
                          <template #header>
                            <div class="parameters-header">PARAMETERS ({{ Object.keys(tool.inputSchema.properties).length }})</div>
                          </template>
                          <div class="tool-parameters">
                            <div
                              v-for="(prop, key) in tool.inputSchema.properties"
                              :key="key"
                              class="parameter-item"
                            >
                              <div class="parameter-name">
                                {{ key
                                }}<span
                                  v-if="tool.inputSchema.required && tool.inputSchema.required.includes(key)"
                                  class="required-marker"
                                  >*</span
                                >
                              </div>
                              <div class="parameter-description">{{ prop.description || 'No description' }}</div>
                            </div>
                          </div>
                        </a-collapse-panel>
                      </a-collapse>
                    </div>
                  </div>
                  <EmptyState
                    v-else
                    compact
                    :title="$t('mcp.noTools')"
                  />
                </a-tab-pane>

                <a-tab-pane
                  key="resources"
                  :tab="`Resources (${server.resources?.length || 0})`"
                >
                  <div
                    v-if="server.resources && server.resources.length > 0"
                    class="section-content"
                  >
                    <div
                      v-for="resource in server.resources"
                      :key="resource.uri"
                      class="resource-item"
                    >
                      <div class="resource-header">
                        <span class="resource-icon">📄</span>
                        <span class="resource-name">{{ resource.name }}</span>
                      </div>
                      <div
                        v-if="resource.description"
                        class="resource-description"
                      >
                        {{ resource.description }}
                      </div>
                      <div
                        v-if="resource.uri"
                        class="resource-uri"
                      >
                        <span class="uri-label">URI:</span>
                        <span class="uri-value">{{ resource.uri }}</span>
                      </div>
                    </div>
                  </div>
                  <EmptyState
                    v-else
                    compact
                    :title="$t('mcp.noResources')"
                  />
                </a-tab-pane>
              </a-tabs>
            </div>
          </a-collapse-panel>
        </a-collapse>
      </a-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { message, notification } from 'ant-design-vue'
import { mcpConfigService } from '@/services/mcpService'
import { useI18n } from 'vue-i18n'
import eventBus from '@/utils/eventBus'
import { ApiOutlined, CopyOutlined, DeleteOutlined, EditOutlined, ExclamationCircleOutlined, LinkOutlined, PlusOutlined } from '@ant-design/icons-vue'
import type { McpServer } from '@shared/mcp'
import type { ExternalMcpStatus } from '@common/external-mcp'

const logger = createRendererLogger('settings.mcp')
const { t } = useI18n()

const servers = ref<McpServer[]>([])
const hasCustomBackground = ref(false)
const isTransparent = computed(() => hasCustomBackground.value)
const transparentCardStyle = computed(() => {
  if (!isTransparent.value) {
    return undefined
  }

  return {
    background: 'transparent',
    backgroundColor: 'transparent'
  }
})
const transparentCardBodyStyle = computed(() => {
  if (!isTransparent.value) {
    return undefined
  }

  return {
    background: 'transparent',
    backgroundColor: 'transparent',
    borderColor: 'rgba(255, 255, 255, 0.12)'
  }
})

// Track optimistic updates for immediate UI feedback
const optimisticUpdates = ref<Map<string, Partial<McpServer>>>(new Map())

// Track loading states per server
const loadingServers = ref<Set<string>>(new Set())

// Track tool enabled/disabled states
// Key format: "serverName:toolName", Value: true (enabled) / false (disabled)
const toolStates = ref<Record<string, boolean>>({})
const externalMcpStatus = ref<ExternalMcpStatus>({ enabled: false, endpoint: null })
const externalMcpEnabled = ref(false)
const externalMcpLoading = ref(false)

// Computed property that merges optimistic updates with server state
const displayServers = computed(() => {
  return servers.value.map((server) => {
    const optimisticUpdate = optimisticUpdates.value.get(server.name)
    if (optimisticUpdate) {
      return { ...server, ...optimisticUpdate }
    }
    return server
  })
})

// Open configuration file in editor
const openConfigInEditor = () => {
  // Emit event to open MCP config editor tab
  eventBus.emit('open-user-tab', 'mcpConfigEditor')
}

const loadExternalMcp = async () => {
  if (!window.api.getExternalMcpStatus) return
  externalMcpStatus.value = await window.api.getExternalMcpStatus()
  externalMcpEnabled.value = externalMcpStatus.value.enabled
}

const toggleExternalMcp = async (enabled: boolean) => {
  externalMcpLoading.value = true
  try {
    externalMcpStatus.value = await window.api.setExternalMcpEnabled(enabled)
    externalMcpEnabled.value = externalMcpStatus.value.enabled
  } catch (error) {
    externalMcpEnabled.value = !enabled
    logger.error('Failed to toggle external MCP', { error })
  } finally {
    externalMcpLoading.value = false
  }
}

const copyExternalConfig = async () => {
  if (!externalMcpStatus.value.endpoint) return
  await navigator.clipboard.writeText(
    JSON.stringify(
      {
        mcpServers: {
          chaterm: { type: 'http', url: externalMcpStatus.value.endpoint }
        }
      },
      null,
      2
    )
  )
  message.success(t('mcp.copied'))
}

// Prompt for coding agents; kept in English on purpose so every agent parses it the same way
const installInstructions = computed(() =>
  [
    'Install the Chaterm MCP server into your own MCP configuration.',
    '',
    'Server',
    '- Name: chaterm',
    '- Transport: Streamable HTTP',
    `- URL: ${externalMcpStatus.value.endpoint}`,
    '- Local loopback only, no authentication.',
    '',
    'Steps',
    "1. Determine which client you are, then register the server with that client's native mechanism. Prefer its official CLI when one exists.",
    '2. Install at user (global) scope. Merge into the existing configuration; do not remove or modify other servers.',
    '3. Tell me whether I need to restart or reload you for the server to load.',
    '4. Once it is loaded, call the chaterm_list_targets tool and report the result to confirm the installation.'
  ].join('\n')
)

const copyInstallInstructions = async () => {
  await navigator.clipboard.writeText(installInstructions.value)
  message.success(t('mcp.copied'))
}

// Get status badge color
const getStatusBadge = (status: string) => {
  switch (status) {
    case 'connected':
      return 'success'
    case 'connecting':
      return 'processing'
    case 'disconnected':
      return 'error'
    default:
      return 'default'
  }
}

// Get tool state key
const getToolStateKey = (serverName: string, toolName: string): string => {
  return `${serverName}:${toolName}`
}

// Check if tool is enabled (default to true if not in state)
const isToolEnabled = (serverName: string, toolName: string): boolean => {
  const key = getToolStateKey(serverName, toolName)
  return toolStates.value[key] !== false // Default to enabled
}

// Toggle tool enabled/disabled state
const toggleToolState = async (serverName: string, toolName: string) => {
  const key = getToolStateKey(serverName, toolName)
  const currentState = isToolEnabled(serverName, toolName)
  const newState = !currentState

  // Optimistic update
  toolStates.value[key] = newState

  try {
    await window.api.setMcpToolState(serverName, toolName, newState)
  } catch (error) {
    // Rollback on error
    toolStates.value[key] = currentState
    logger.error('Failed to toggle tool state', { error: error })
  }
}

const toggleServerDisabled = async (name: string, disabled: boolean) => {
  optimisticUpdates.value.set(name, { disabled })

  loadingServers.value.add(name)

  try {
    await mcpConfigService.toggleServerDisabled(name, disabled)

    optimisticUpdates.value.delete(name)
  } catch (error) {
    logger.error('Failed to toggle server', { error: error })

    optimisticUpdates.value.delete(name)

    notification.error({
      message: t('mcp.error'),
      description: error instanceof Error ? error.message : String(error)
    })
  } finally {
    // Remove from loading state
    loadingServers.value.delete(name)
  }
}

// Delete server
const deleteServer = async (name: string) => {
  try {
    await mcpConfigService.deleteServer(name)
    message.success(t('mcp.deleteSuccess'))
  } catch (error) {
    logger.error('Failed to delete server', { error: error })
    const errorMessage = error instanceof Error ? error.message : String(error)
    notification.error({
      message: t('mcp.error'),
      description: errorMessage
    })
  }
}

// Listen for MCP status updates
let removeStatusListener: (() => void) | undefined
let removeServerListener: (() => void) | undefined
let backgroundClassObserver: MutationObserver | null = null

const syncBackgroundState = () => {
  hasCustomBackground.value = typeof document !== 'undefined' && document.body?.classList.contains('has-custom-bg') === true
}

onMounted(async () => {
  logger.info('Mounting MCP component')
  void loadExternalMcp().catch((error) => logger.error('Failed to load external MCP status', { error }))
  syncBackgroundState()
  if (typeof MutationObserver !== 'undefined' && document.body) {
    backgroundClassObserver = new MutationObserver(syncBackgroundState)
    backgroundClassObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    })
  }

  // Set up listener for full status updates (all servers)
  if (window.api && window.api.onMcpStatusUpdate) {
    removeStatusListener = window.api.onMcpStatusUpdate((updatedServers: McpServer[]) => {
      servers.value = updatedServers
    })
  }

  // Set up listener for single server updates
  if (window.api && window.api.onMcpServerUpdate) {
    removeServerListener = window.api.onMcpServerUpdate((updatedServer: McpServer) => {
      const index = servers.value.findIndex((s) => s.name === updatedServer.name)
      if (index !== -1) {
        servers.value[index] = updatedServer
      } else {
        servers.value.push(updatedServer)
      }

      optimisticUpdates.value.delete(updatedServer.name)
    })
  }

  // Request initial server list
  if (window.api && window.api.getMcpServers) {
    try {
      const initialServers = await window.api.getMcpServers()
      servers.value = initialServers
    } catch (error) {
      logger.error('Failed to get initial MCP servers', { error: error })
    }
  }

  // Load tool states from database
  if (window.api && window.api.getAllMcpToolStates) {
    try {
      const states = await window.api.getAllMcpToolStates()
      toolStates.value = states
    } catch (error) {
      logger.error('Failed to load MCP tool states', { error: error })
    }
  }
})

onBeforeUnmount(() => {
  if (removeStatusListener) {
    removeStatusListener()
  }
  if (removeServerListener) {
    removeServerListener()
  }
  if (backgroundClassObserver) {
    backgroundClassObserver.disconnect()
    backgroundClassObserver = null
  }
})
</script>

<style scoped lang="less">
@keyframes shimmer {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.mcp-container {
  padding: 16px;
  height: 100%;
  overflow-y: auto;
  background-color: var(--bg-color);
  color: var(--text-color);

  &.transparent-bg {
    background-color: transparent;

    .mcp-toolbar-card,
    .server-card {
      background: transparent !important;
      background-color: transparent !important;
    }

    :deep(.ant-card),
    :deep(.ant-card-body),
    :deep(.ant-collapse),
    :deep(.ant-collapse-item),
    :deep(.ant-collapse-header),
    :deep(.ant-collapse-content),
    :deep(.ant-collapse-content-box) {
      background: transparent !important;
      background-color: transparent !important;
    }
  }
}

.mcp-toolbar-card {
  margin-bottom: 20px;
  background-color: var(--bg-color);
  border-radius: var(--radius-lg);
  overflow: hidden;

  :deep(.ant-card-body) {
    background-color: var(--card-bg);
    transition: background-color var(--motion-duration-slow) var(--motion-ease);
    padding: 20px;
    border: 1px solid rgba(128, 128, 128, 0.1);
    border-radius: var(--radius-lg);
  }

  .mcp-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    .toolbar-info {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;

      .toolbar-title {
        font-size: var(--font-size-lg);
        font-weight: 600;
        color: var(--text-color);
        line-height: 1.4;
      }

      .toolbar-description {
        font-size: var(--font-size-xs);
        color: var(--text-color-secondary);
        line-height: 1.5;
        opacity: 0.8;
      }
    }

    .ant-btn {
      height: 36px;
      padding: 0 20px;
      font-weight: 500;
      border-radius: var(--radius-md);
      display: flex;
      align-items: center;
      gap: 8px;
      box-shadow: 0 2px 4px color-mix(in srgb, var(--primary-color) 15%, transparent);
      transition:
        color var(--motion-duration-slow) var(--motion-ease),
        background-color var(--motion-duration-slow) var(--motion-ease),
        box-shadow var(--motion-duration-slow) var(--motion-ease),
        opacity var(--motion-duration-slow) var(--motion-ease),
        transform var(--motion-duration-slow) var(--motion-ease);
      flex-shrink: 0;

      &:hover {
        transform: translateY(-1px);
        box-shadow: 0 4px 8px color-mix(in srgb, var(--primary-color) 25%, transparent);
      }

      &:active {
        transform: translateY(0);
      }
    }
  }
}

.external-mcp-card {
  .external-mcp-header,
  .external-mcp-brand,
  .external-mcp-status-control,
  .external-mcp-endpoint-row {
    display: flex;
    align-items: center;
  }

  .external-mcp-header {
    justify-content: space-between;
    gap: 16px;
  }

  .external-mcp-brand {
    flex: 1;
    min-width: 0;
    gap: 12px;
  }

  .external-mcp-icon {
    display: grid;
    flex: 0 0 36px;
    height: 36px;
    place-items: center;
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--primary-color) 12%, transparent);
    color: var(--primary-color);
    font-size: 18px;
  }

  .toolbar-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;

    .toolbar-title {
      font-size: var(--font-size-lg);
      font-weight: 600;
      color: var(--text-color);
      line-height: 1.4;
    }

    .toolbar-description {
      font-size: var(--font-size-xs);
      color: var(--text-color-secondary);
      line-height: 1.5;
      opacity: 0.8;
    }
  }

  .external-mcp-status-control {
    flex: 0 0 auto;
    gap: 10px;
  }

  .external-mcp-status {
    color: var(--text-color-secondary);
    font-size: var(--font-size-xs);
    white-space: nowrap;

    &.enabled {
      color: var(--success-color);
    }
  }

  .external-mcp-body {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid rgba(128, 128, 128, 0.15);
  }

  .external-mcp-field-label {
    margin-bottom: 8px;
    color: var(--text-color-secondary);
    font-size: var(--font-size-xs);
  }

  .external-mcp-endpoint-row {
    min-width: 0;
    height: 36px;
    padding: 0 4px 0 12px;
    gap: 8px;
    border: 1px solid rgba(128, 128, 128, 0.2);
    border-radius: var(--radius-md);
    background: var(--bg-color-secondary);
  }

  .external-mcp-endpoint-icon {
    flex: 0 0 auto;
    color: var(--text-color-secondary);
    font-size: var(--font-size-sm);
  }

  .external-mcp-endpoint {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--text-color);
    font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: var(--font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
    user-select: all;
  }

  .external-mcp-copy {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 4px;
    color: var(--text-color);
    font-size: var(--font-size-xs);

    &:hover {
      background-color: var(--hover-bg-color);
    }
  }

  .external-mcp-install {
    margin-top: 12px;
    border: 1px solid rgba(128, 128, 128, 0.2);
    border-radius: var(--radius-md);
    background: var(--bg-color-secondary);

    :deep(.ant-collapse-item) {
      border-bottom: none;
    }

    :deep(.ant-collapse-header) {
      align-items: center;
      padding: 4px 4px 4px 12px;
      color: var(--text-color);
      font-size: var(--font-size-xs);
    }

    :deep(.ant-collapse-header-text) {
      flex: 1;
    }

    :deep(.ant-collapse-content) {
      border-top: 1px solid rgba(128, 128, 128, 0.15);
      background: transparent;
    }

    :deep(.ant-collapse-content-box) {
      padding: 0;
    }
  }

  .external-mcp-install-header {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: space-between;
  }

  .external-mcp-install-copy {
    color: var(--text-color-secondary);

    &:hover {
      color: var(--text-color);
      background-color: var(--hover-bg-color);
    }
  }

  .external-mcp-install-text {
    margin: 0;
    padding: 12px;
    overflow-x: auto;
    color: var(--text-color);
    font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: var(--font-size-xs);
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
    user-select: text;
  }
}

@media (max-width: 600px) {
  .external-mcp-card {
    .external-mcp-header {
      align-items: flex-start;
      flex-direction: column;
      gap: 12px;
    }

    .external-mcp-status-control {
      align-self: flex-end;
    }
  }
}

.server-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.server-card {
  background-color: var(--bg-color);
  border-radius: var(--radius-lg);
  overflow: hidden;
  transition:
    opacity var(--motion-duration-slow) var(--motion-ease),
    transform var(--motion-duration-slow) var(--motion-ease);

  :deep(.ant-card-body) {
    background-color: var(--card-bg);
    transition: background-color var(--motion-duration-slow) var(--motion-ease);
    padding: 0;
  }

  &.server-card-loading {
    opacity: 0.7;
    pointer-events: none;

    :deep(.ant-card-body) {
      position: relative;

      &::after {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.05) 50%, transparent 100%);
        animation: shimmer 1.5s infinite;
      }
    }
  }

  .server-collapse {
    :deep(.ant-collapse-item) {
      border: none;
      background-color: transparent;
    }

    :deep(.ant-collapse-arrow) {
      color: var(--text-color);
    }

    :deep(.ant-collapse-header) {
      padding: 16px 12px !important;
      background-color: transparent !important;
      cursor: pointer;
      align-items: center !important;

      &:hover {
        background-color: var(--hover-bg-color);
      }
    }

    :deep(.ant-collapse-content) {
      border-top: 1px solid rgba(128, 128, 128, 0.15);
      background-color: transparent;
    }

    :deep(.ant-collapse-content-box) {
      padding: 0 !important;
    }

    .server-content {
      display: block;
      width: 100%;
    }

    .server-tabs {
      width: 100%;

      :deep(.ant-tabs-nav) {
        margin: 0;
        padding: 0;
        background-color: transparent;
        width: 100%;

        &::before {
          border-bottom: 1px solid rgba(128, 128, 128, 0.15);
        }
      }

      :deep(.ant-tabs-nav-wrap) {
        width: 100%;
      }

      :deep(.ant-tabs-nav-list) {
        width: 100%;
      }

      :deep(.ant-tabs-tab) {
        padding: 12px 0;
        margin: 0 20px 0 0;
        color: var(--text-color-secondary);
        font-size: var(--font-size-sm);
        font-weight: 500;

        &:hover {
          color: var(--text-color);
        }

        &.ant-tabs-tab-active {
          .ant-tabs-tab-btn {
            color: var(--text-color);
          }
        }
      }

      :deep(.ant-tabs-ink-bar) {
        background: var(--primary-color);
      }

      :deep(.ant-tabs-content) {
        padding: 16px 12px;
      }

      .section-content {
        .tool-item,
        .resource-item {
          padding: 10px 0;
          // border-bottom: 1px solid rgba(128, 128, 128, 0.2);
          transition: border-color var(--motion-duration-slow) var(--motion-ease);

          &:last-child {
            border-bottom: none;
            padding-bottom: 0;
          }

          &:first-child {
            padding-top: 0;
          }
        }

        .tool-item-disabled {
          opacity: 0.5;

          .tool-name,
          .tool-description,
          .parameter-name,
          .parameter-description {
            color: var(--text-color-secondary) !important;
          }
        }

        .tool-header,
        .resource-header {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 8px;

          .tool-icon,
          .resource-icon {
            font-size: var(--font-size-md);
          }

          .tool-name {
            font-weight: 500;
            color: var(--text-color);
            font-size: var(--font-size-md);
            cursor: pointer;
            user-select: none;
            transition: opacity var(--motion-duration-base) var(--motion-ease);

            &:hover {
              opacity: 0.7;
            }
          }

          .resource-name {
            font-weight: 500;
            color: var(--text-color);
            font-size: var(--font-size-md);
          }

          .tool-state-badge {
            margin-left: 4px;
          }

          .tool-readonly-badge {
            padding: 0 6px;
            border: 1px solid var(--border-color);
            border-radius: var(--radius-sm);
            color: var(--text-color-secondary);
            font-size: var(--font-size-xs);
            line-height: 18px;
          }
        }

        .tool-description,
        .resource-description {
          color: var(--text-color-secondary);
          font-size: var(--font-size-sm);
          line-height: 1.6;
          margin-bottom: 12px;
        }

        .tool-parameters-collapse {
          margin-top: 12px;
          background: transparent;
          border: 1px solid rgba(128, 128, 128, 0.15);
          border-radius: var(--radius-md);

          :deep(.ant-collapse-item) {
            border: none;
            background: transparent;
          }

          :deep(.ant-collapse-header) {
            padding: 8px 12px !important;
            background: transparent !important;
            align-items: center;

            &:hover {
              background: var(--hover-bg-color) !important;
            }
          }

          :deep(.ant-collapse-arrow) {
            color: var(--text-color);
          }

          :deep(.ant-collapse-content) {
            border: none;
            background: transparent;
          }

          :deep(.ant-collapse-content-box) {
            padding: 6px 12px 6px 12px !important;
          }

          .parameters-header {
            font-size: var(--font-size-2xs);
            font-weight: 600;
            color: var(--text-color-secondary);
            letter-spacing: 0.5px;
          }
        }

        .tool-parameters {
          .parameter-item {
            margin-bottom: 8px;
            display: flex;
            gap: 8px;
            align-items: baseline;

            &:last-child {
              margin-bottom: 0;
            }

            .parameter-name {
              font-size: var(--font-size-sm);
              font-weight: 500;
              color: #d97706;
              font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
              white-space: nowrap;
              flex-shrink: 0;

              .required-marker {
                color: var(--error-color);
                margin-left: 2px;
              }
            }

            .parameter-description {
              font-size: var(--font-size-xs);
              color: var(--text-color-secondary);
              line-height: 1.5;
              flex: 1;
            }
          }
        }

        .resource-uri {
          margin-top: 8px;
          display: flex;
          gap: 8px;
          align-items: baseline;
          font-size: var(--font-size-xs);

          .uri-label {
            font-weight: 500;
            color: var(--text-color-secondary);
            white-space: nowrap;
          }

          .uri-value {
            color: #0ea5e9;
            font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
            word-break: break-all;
          }
        }
      }
    }

    .server-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;

      .server-title {
        flex: 1;
        display: flex;
        align-items: center;
        gap: 12px;

        .server-loading-spinner {
          :deep(.ant-spin-dot) {
            font-size: var(--font-size-md);
          }
        }

        .server-name {
          font-size: var(--font-size-lg);
          font-weight: 600;
          color: var(--text-color);
        }
      }

      .server-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;

        .status-badge {
          :deep(.ant-badge-status-dot) {
            width: 8px;
            height: 8px;
          }
        }

        .ant-btn {
          padding: 4px 8px;
          height: 28px;
          color: var(--text-color-secondary);
          transition:
            color var(--motion-duration-base) var(--motion-ease),
            background-color var(--motion-duration-base) var(--motion-ease),
            box-shadow var(--motion-duration-base) var(--motion-ease),
            opacity var(--motion-duration-base) var(--motion-ease),
            transform var(--motion-duration-base) var(--motion-ease);

          &:hover:not(:disabled) {
            color: var(--text-color);
            background-color: var(--hover-bg-color);
          }

          &.ant-btn-dangerous {
            &:hover:not(:disabled) {
              color: var(--error-color);
            }
          }

          &:disabled {
            opacity: 0.5;
            cursor: not-allowed;
          }
        }

        .ant-switch {
          &:disabled {
            opacity: 0.6;
          }
        }
      }
    }

    .server-error {
      padding: 8px 12px;
      background-color: color-mix(in srgb, var(--error-color) 10%, transparent);
      border: 1px solid var(--error-color);
      border-radius: var(--radius-sm);
      color: var(--error-color);
      margin: 0 12px 12px 12px;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      transition: background-color var(--motion-duration-slow) var(--motion-ease);
      font-size: var(--font-size-sm);

      span {
        flex: 1;
        line-height: 1.5;
      }
    }
  }
}
</style>
