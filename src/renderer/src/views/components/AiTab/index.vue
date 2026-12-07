<template>
  <a-tabs
    v-model:active-key="currentChatId"
    type="line"
    class="ai-chat-custom-tabs ai-chat-flex-container"
  >
    <a-tab-pane
      v-for="tab in chatTabs"
      :key="tab.id"
    >
      <template #tab>
        <div
          class="tab-title-container"
          @contextmenu.prevent="showTabContextMenu($event, tab)"
        >
          <a-input
            v-if="editingTabId === tab.id"
            :ref="(el) => (renameInputRef = el as any)"
            v-model:value="editingTitle"
            size="small"
            class="tab-title-input"
            @keydown="(event) => handleRenameKeydown(event, tab.id)"
            @blur="cancelTabRename"
            @click.stop
          />
          <span
            v-else
            class="tab-title"
            draggable="true"
            @dragstart="handleTabDragStart($event, tab)"
          >
            {{ tab.title === 'New chat' ? $t('ai.newChat') : tab.title }}
          </span>
          <ChatIcon
            name="close"
            class="tab-close-icon"
            @click.stop="handleTabRemove(tab.id)"
          />
        </div>
      </template>
      <!-- Use v-show instead of v-if to keep tab content in DOM and avoid re-rendering on tab switch -->
      <div
        v-show="tab.id === currentChatId"
        class="tab-content-wrapper"
      >
        <div
          v-if="isEmptyTab(tab.id)"
          class="ai-welcome-container"
        >
          <div class="ai-welcome-icon">
            <img
              src="@/assets/menu/ai.svg"
              alt="AI"
            />
          </div>
          <template v-if="!hasAvailableModels">
            <div class="ai-login-prompt">
              <p>{{ $t('user.noAvailableModelMessage') }}</p>
              <p class="ai-prompt-description">
                {{ isSkippedLogin ? $t('user.noAvailableModelDescription') : $t('user.noAvailableModelDescriptionLoggedIn') }}
              </p>
              <div class="ai-prompt-buttons">
                <a-button
                  v-if="isSkippedLogin"
                  type="primary"
                  class="login-button"
                  @click="goToLogin"
                >
                  {{ $t('common.login') }}
                </a-button>
                <a-button
                  :type="isSkippedLogin ? 'default' : 'primary'"
                  class="configure-model-button"
                  data-onboarding-id="ai-model-settings-button"
                  @click="goToModelSettings"
                >
                  {{ $t('user.configureModel') }}
                </a-button>
              </div>
            </div>
          </template>
          <template v-else>
            <div class="ai-welcome-text">{{ tab.welcomeTip }}</div>
          </template>
        </div>
        <div
          v-else
          class="chat-area-wrapper"
        >
          <Transition name="motion-pop">
            <AiChatSearchBar
              v-if="isAiChatSearchOpen && tab.id === currentChatId"
              :search-term="aiChatSearchTerm"
              :match-count="aiChatMatchCount"
              :current-match-index="aiChatCurrentMatchIndex"
              :focus-token="aiChatSearchFocusToken"
              @update:search-term="aiChatSearchTerm = $event"
              @find-next="findNextAiChatMatch"
              @find-previous="findPreviousAiChatMatch"
              @close="closeAiChatSearch"
            />
          </Transition>
          <ChatNavRail
            v-if="isNavRailVisible && tab.id === currentChatId"
            :markers="navRailMarkers"
            :active-pair-index="navRailActivePairIndex"
            @jump="jumpToNavMarker"
          />
          <div
            :ref="
              (el) => {
                if (tab.id === currentChatId) {
                  chatContainer = el as HTMLElement
                }
              }
            "
            class="chat-response-container"
          >
            <div
              :ref="
                (el) => {
                  if (tab.id === currentChatId) {
                    historyTopSentinel = el as HTMLElement
                  }
                }
              "
              class="history-top-sentinel"
              aria-hidden="true"
            />
            <div
              v-if="getTabHasOlderHistory(tab.id)"
              class="history-load-hint"
            >
              {{ $t('ai.historyLoadHint') }}
            </div>
            <div
              :ref="
                (el) => {
                  if (tab.id === currentChatId) {
                    chatResponse = el as HTMLElement
                  }
                }
              "
              class="chat-response"
            >
              <template
                v-for="(pair, pairIndex) in getTabUserAssistantPairs(tab.id)"
                :key="pair.user?.message.id"
              >
                <div
                  class="user-assistant-pair-message"
                  :data-nav-ts="pair.user?.message.ts"
                  :style="getMessagePairStyle(pairIndex, getTabUserAssistantPairs(tab.id).length)"
                >
                  <UserMessage
                    v-if="pair.user"
                    :message="pair.user.message"
                    :handle-interrupt="handleCancel"
                    @truncate-and-send="handleTruncateAndSend"
                  />

                  <!-- A finished run folds its process into one line; click to unfold -->
                  <button
                    v-if="getRunSummary(tab, pair, pairIndex)"
                    type="button"
                    class="run-summary-toggle"
                    :class="{ 'is-expanded': isRunExpanded(pair) }"
                    @click="toggleRun(pair)"
                  >
                    <ChatIcon
                      name="chevronRight"
                      class="run-summary-arrow"
                    />
                    <span>{{ formatRunSummary(getRunSummary(tab, pair, pairIndex)!) }}</span>
                  </button>
                  <template
                    v-for="{ message, historyIndex } in visibleAssistants(pair, isRunFolded(tab, pair, pairIndex))"
                    :key="message.id"
                  >
                    <!-- Context truncation notice - standalone system message -->
                    <div
                      v-if="message.say === 'context_truncated'"
                      class="context-truncated-notice"
                      :class="{ 'is-compressing': isContextTruncationInProgress(message) }"
                    >
                      <span class="context-truncated-line" />
                      <span class="context-truncated-content">
                        <ChatIcon
                          name="compress"
                          class="context-truncated-icon"
                        />
                        <span>{{ getContextTruncationNotice(message) }}</span>
                      </span>
                      <span class="context-truncated-line" />
                    </div>
                    <!-- File written by the agent - shows the path, line counts and an expandable diff -->
                    <FileChangeCard
                      v-else-if="message.say === 'file_changed' && parseFileChange(message.content)"
                      :change="parseFileChange(message.content)!"
                      :revertible="message.ts !== undefined"
                      :disabled="tab.session.responseLoading"
                      @revert="revertFileChange(tab.id, message.ts!)"
                    />
                    <!-- Subagents started by the agent - one expandable row per host -->
                    <SubagentsCard
                      v-else-if="message.say === 'subagents' && parseSubagents(message.content)"
                      :agents="parseSubagents(message.content)!"
                      @open="openSubagentConversation"
                    />
                    <div
                      v-else
                      class="assistant-message-container"
                      data-testid="ai-message"
                      :class="{
                        'has-history-copy-btn':
                          getTabChatTypeValue(tab.id) === 'cmd' &&
                          (message.ask === 'command' || message.ask === 'db_sql_approval') &&
                          message.actioned,
                        'last-message': message.say === 'completion_result'
                      }"
                    >
                      <div
                        v-if="message.say === 'completion_result'"
                        class="message-header"
                      >
                        <div class="message-title">
                          <CheckCircleFilled class="message-title-icon" />
                          {{ $t('ai.taskCompleted') }}
                        </div>
                      </div>
                      <div
                        v-if="typeof message.content === 'object' && (message.content as MessageContent).title"
                        class="followup-title"
                      >
                        {{ (message.content as MessageContent).title }}
                      </div>
                      <MarkdownRenderer
                        v-if="typeof message.content === 'object' && 'question' in message.content"
                        :ref="(el) => tab.id === currentChatId && setMarkdownRendererRef(el, historyIndex)"
                        :content="(message.content as MessageContent).question"
                        :class="`message ${message.role} ${message.say === 'completion_result' ? 'completion-result' : ''}`"
                        :ask="message.ask"
                        :say="message.say"
                        :partial="message.partial"
                        :message-content-parts="message.contentParts"
                        :executed-command="message.executedCommand"
                        :host-id="message.hostId"
                        :host-name="message.hostName"
                        :color-tag="message.colorTag"
                        :explanation="message.explanation"
                        :explanation-loading="explainLoadingMessageId === message.id"
                        @explain-command="(cmd: string) => handleExplainCommand(message.id, cmd, tab.id)"
                      />
                      <MarkdownRenderer
                        v-else-if="!parseDbQueryResult(message)"
                        :ref="(el) => tab.id === currentChatId && setMarkdownRendererRef(el, historyIndex)"
                        :content="typeof message.content === 'string' ? message.content : ''"
                        :class="`message ${message.role} ${message.say === 'completion_result' ? 'completion-result' : ''}`"
                        :ask="message.ask"
                        :say="message.say"
                        :partial="message.partial"
                        :message-content-parts="message.contentParts"
                        :executed-command="message.executedCommand"
                        :host-id="message.hostId"
                        :host-name="message.hostName"
                        :color-tag="message.colorTag"
                        :command-started-at="message.ts"
                        :command-duration-ms="message.commandDurationMs"
                        :command-running="tab.session.responseLoading"
                        :explanation="message.explanation"
                        :explanation-loading="explainLoadingMessageId === message.id"
                        @explain-command="(cmd: string) => handleExplainCommand(message.id, cmd, tab.id)"
                      />
                      <DbQueryResultCard
                        v-else-if="shouldRenderDbQueryResultCard(parseDbQueryResult(message))"
                        :result="parseDbQueryResult(message)!"
                      />
                      <ToolResultImages
                        v-if="message.say === 'command_output'"
                        :parts="message.contentParts"
                      />

                      <div
                        v-if="message.ask === 'mcp_tool_call' && message.mcpToolCall"
                        class="mcp-tool-call-info"
                      >
                        <div class="mcp-info-section">
                          <div class="mcp-info-label">MCP Server:</div>
                          <div class="mcp-info-value">{{ message.mcpToolCall.serverName }}</div>
                        </div>
                        <div class="mcp-info-section">
                          <div class="mcp-info-label">Tool:</div>
                          <div class="mcp-info-value">{{ message.mcpToolCall.toolName }}</div>
                        </div>
                        <div
                          v-if="message.mcpToolCall.arguments && Object.keys(message.mcpToolCall.arguments).length > 0"
                          class="mcp-info-section"
                        >
                          <div class="mcp-info-label">Parameters:</div>
                          <div class="mcp-info-params">
                            <div
                              v-for="(value, key) in message.mcpToolCall.arguments"
                              :key="`mcp-param-${key}-${value}`"
                              class="mcp-param-item"
                            >
                              <span class="mcp-param-key">{{ key }}:</span>
                              <span class="mcp-param-value">{{ formatParamValue(value) }}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div
                        v-if="message.say === 'completion_result'"
                        class="message-feedback"
                      >
                        <a-button
                          type="text"
                          class="feedback-btn completion-action-btn"
                          size="small"
                          @click="handleCopyCompletion(message)"
                        >
                          <template #icon>
                            <ChatIcon name="copy" />
                          </template>
                        </a-button>
                        <a-button
                          type="text"
                          class="feedback-btn like-btn"
                          :class="{ active: message.ts && getMessageFeedback(message.ts) === 'like' }"
                          size="small"
                          @click="handleFeedback(message, 'like')"
                        >
                          <template #icon>
                            <ChatIcon name="like" />
                          </template>
                        </a-button>
                        <a-button
                          type="text"
                          class="feedback-btn dislike-btn"
                          :class="{ active: message.ts && getMessageFeedback(message.ts) === 'dislike' }"
                          size="small"
                          @click="handleFeedback(message, 'dislike')"
                        >
                          <template #icon>
                            <ChatIcon name="dislike" />
                          </template>
                        </a-button>
                        <a-tooltip :title="$t('ai.summarizeToKnowledge')">
                          <a-button
                            type="text"
                            class="feedback-btn summarize-btn"
                            size="small"
                            @click="handleSummarizeToKnowledge(message)"
                          >
                            <template #icon>
                              <ChatIcon name="knowledge" />
                            </template>
                          </a-button>
                        </a-tooltip>
                        <a-tooltip :title="$t('ai.summarizeToSkill')">
                          <a-button
                            type="text"
                            class="feedback-btn summarize-btn"
                            size="small"
                            @click="handleSummarizeToSkill(message)"
                          >
                            <template #icon>
                              <ChatIcon name="skill" />
                            </template>
                          </a-button>
                        </a-tooltip>
                        <a-tooltip :title="$t('ai.forkConversation')">
                          <a-button
                            type="text"
                            class="feedback-btn completion-action-btn"
                            size="small"
                            :loading="forkingMessageId === message.id"
                            @click="handleForkConversation(tab, message)"
                          >
                            <template #icon>
                              <ChatIcon name="fork" />
                            </template>
                          </a-button>
                        </a-tooltip>
                      </div>
                      <div class="message-actions">
                        <div
                          v-if="message.ask === 'followup' && isOptionAnswered(message)"
                          class="followup-answer"
                          :class="{ 'is-skipped': message.skipped }"
                        >
                          {{ message.skipped ? $t('ai.skip') : message.selectedOption }}
                        </div>
                        <!-- Inline approval buttons for Agent mode: attach to the pending command message -->
                        <template
                          v-if="
                            getTabChatTypeValue(tab.id) === 'agent' &&
                            isLastMessage(tab.id, message.id) &&
                            getTabLastChatMessageId(tab.id) === message.id &&
                            (message.ask === 'command' || message.ask === 'db_sql_approval' || message.ask === 'mcp_tool_call') &&
                            !getTabResponseLoading(tab.id)
                          "
                        >
                          <div class="bottom-buttons">
                            <a-button
                              size="small"
                              class="reject-btn"
                              :disabled="buttonsDisabled"
                              @click="handleRejectContent"
                            >
                              <template #icon>
                                <ChatIcon name="close" />
                              </template>
                              {{ $t('ai.reject') }}
                            </a-button>
                            <a-button
                              v-if="message.ask === 'mcp_tool_call'"
                              size="small"
                              class="approve-auto-btn"
                              :disabled="buttonsDisabled"
                              @click="handleApproveAndAutoApprove"
                            >
                              <template #icon>
                                <ChatIcon name="checkCircle" />
                              </template>
                              {{ $t('ai.addAutoApprove') }}
                            </a-button>
                            <a-tooltip
                              v-if="message.ask === 'command' || message.ask === 'db_sql_approval'"
                              :title="$t('ai.autoApproveReadOnlyTip')"
                              placement="top"
                            >
                              <a-button
                                size="small"
                                class="approve-auto-btn"
                                :disabled="buttonsDisabled"
                                @click="handleApproveAndAutoApproveReadOnly"
                              >
                                <template #icon>
                                  <ChatIcon name="bolt" />
                                </template>
                                {{ $t('ai.autoApproveReadOnly') }}
                              </a-button>
                            </a-tooltip>
                            <a-button
                              size="small"
                              class="approve-btn"
                              data-testid="execute-button"
                              :disabled="buttonsDisabled"
                              @click="handleApproveCommand"
                            >
                              <template #icon>
                                <ChatIcon name="play" />
                              </template>
                              {{ message.ask === 'mcp_tool_call' ? $t('ai.approve') : $t('ai.run') }}
                            </a-button>
                          </div>
                        </template>
                        <!-- Inline copy/run buttons for Command mode - command type -->
                        <template
                          v-if="
                            getTabChatTypeValue(tab.id) === 'cmd' &&
                            isLastMessage(tab.id, message.id) &&
                            getTabLastChatMessageId(tab.id) === message.id &&
                            (message.ask === 'command' || message.ask === 'db_sql_approval') &&
                            !getTabResponseLoading(tab.id)
                          "
                        >
                          <div class="bottom-buttons">
                            <a-button
                              size="small"
                              class="reject-btn"
                              @click="handleCopyContent"
                            >
                              <template #icon>
                                <ChatIcon name="copy" />
                              </template>
                              {{ $t('ai.copy') }}
                            </a-button>
                            <a-button
                              size="small"
                              class="approve-btn"
                              data-testid="execute-button"
                              @click="handleApplyCommand"
                            >
                              <template #icon>
                                <ChatIcon name="play" />
                              </template>
                              {{ $t('ai.run') }}
                            </a-button>
                          </div>
                        </template>
                        <!-- Inline approval buttons for Command mode - mcp_tool_call type -->
                        <template
                          v-if="
                            getTabChatTypeValue(tab.id) === 'cmd' &&
                            isLastMessage(tab.id, message.id) &&
                            getTabLastChatMessageId(tab.id) === message.id &&
                            message.ask === 'mcp_tool_call' &&
                            !getTabResponseLoading(tab.id)
                          "
                        >
                          <div class="bottom-buttons">
                            <a-button
                              size="small"
                              class="reject-btn"
                              :disabled="buttonsDisabled"
                              @click="handleRejectContent"
                            >
                              <template #icon>
                                <ChatIcon name="close" />
                              </template>
                              {{ $t('ai.reject') }}
                            </a-button>
                            <a-button
                              size="small"
                              class="approve-auto-btn"
                              :disabled="buttonsDisabled"
                              @click="handleApproveAndAutoApprove"
                            >
                              <template #icon>
                                <ChatIcon name="checkCircle" />
                              </template>
                              {{ $t('ai.addAutoApprove') }}
                            </a-button>
                            <a-button
                              size="small"
                              class="approve-btn"
                              data-testid="execute-button"
                              :disabled="buttonsDisabled"
                              @click="handleApproveCommand"
                            >
                              <template #icon>
                                <ChatIcon name="play" />
                              </template>
                              {{ $t('ai.approve') }}
                            </a-button>
                          </div>
                        </template>
                      </div>
                    </div>

                    <!-- Dynamically insert Todo display -->
                    <TodoInlineDisplay
                      v-if="shouldShowTodoAfterMessage(message)"
                      :todos="getTodosForMessage(message)"
                      :show-trigger="message.role === 'assistant' && message.hasTodoUpdate"
                      class="todo-inline"
                    />
                  </template>
                </div>
              </template>
            </div>
          </div>
        </div>
        <div class="bottom-container">
          <FileChangesSummary :changes="collectFileChanges(tab.session.chatHistory)" />
          <div
            v-if="currentTab?.session.showRetryButton"
            class="bottom-buttons"
          >
            <a-button
              size="small"
              type="primary"
              class="retry-btn"
              @click="handleRetry"
            >
              <template #icon>
                <ChatIcon name="reload" />
              </template>
              {{ $t('ai.retry') }}
            </a-button>
          </div>
          <!-- Interactive command input component (typed prompts; free text goes to CommandInputBar) -->
          <CommandInteractionInput
            v-if="getInteractionStateForTab(tab.id)"
            :visible="isTypedInteractionVisible(tab.id)"
            :command-id="getInteractionStateForTab(tab.id)?.commandId || ''"
            :interaction-type="getInteractionStateForTab(tab.id)?.interactionType || 'freeform'"
            :prompt-hint="getInteractionStateForTab(tab.id)?.promptHint || ''"
            :options="getInteractionStateForTab(tab.id)?.options || []"
            :option-values="getInteractionStateForTab(tab.id)?.optionValues || []"
            :confirm-values="getInteractionStateForTab(tab.id)?.confirmValues"
            :exit-key="getInteractionStateForTab(tab.id)?.exitKey"
            :exit-append-newline="getInteractionStateForTab(tab.id)?.exitAppendNewline"
            :is-suppressed="getInteractionStateForTab(tab.id)?.isSuppressed ?? false"
            :tui-detected="getInteractionStateForTab(tab.id)?.tuiDetected ?? false"
            :tui-message="getInteractionStateForTab(tab.id)?.tuiMessage || ''"
            :error-message="getInteractionStateForTab(tab.id)?.errorMessage || ''"
            :is-submitting="getInteractionStateForTab(tab.id)?.isSubmitting ?? false"
            @submit="submitInteraction"
            @cancel="cancelInteraction"
            @dismiss="dismissInteraction"
            @suppress="suppressInteraction"
            @unsuppress="unsuppressInteraction"
            @focus-terminal="handleFocusTerminal"
            @clear-error="clearError"
          />
          <div
            v-if="props.workspace === 'database' && props.dbTree && props.dbConnectionStatuses"
            class="db-context-bar"
          >
            <ConnectionPicker
              :model-value="props.dbPickerContext?.assetId"
              :tree="props.dbTree"
              :connection-statuses="props.dbConnectionStatuses"
              @update:model-value="(v: string) => emit('db-asset-change', v)"
              @auto-connect="(assetId: string) => emit('db-auto-connect', assetId)"
            />
            <DatabasePicker
              :model-value="props.dbPickerContext?.databaseName"
              :tree="props.dbTree"
              :asset-id="props.dbPickerContext?.assetId"
              @update:model-value="(v: string) => emit('db-database-change', v)"
            />
            <SchemaPicker
              v-if="props.dbPickerContext?.dbType === 'postgresql'"
              :model-value="props.dbPickerContext?.schemaName"
              :tree="props.dbTree"
              :asset-id="props.dbPickerContext?.assetId"
              :database-name="props.dbPickerContext?.databaseName"
              @update:model-value="(v: string) => emit('db-schema-change', v)"
            />
          </div>
          <CommandInputBar
            v-if="getCommandInputBarProps(tab.id)"
            :key="getCommandInputBarProps(tab.id)?.commandId"
            :command-id="getCommandInputBarProps(tab.id)?.commandId ?? ''"
            :started-at="getCommandInputBarProps(tab.id)?.startedAt ?? 0"
            :last-output-at="getCommandInputBarProps(tab.id)?.lastOutputAt ?? null"
            :force-visible="getCommandInputBarProps(tab.id)?.forceVisible ?? false"
            :submit-input="(commandId: string, input: string) => submitInteraction(commandId, input, true, 'freeform')"
            :can-background="getCommandInputBarProps(tab.id)?.canBackground ?? false"
            :background="backgroundCommand"
            @cancel="cancelInteraction"
          />
          <FollowupOptions
            v-if="getPendingFollowup(tab.id)"
            :key="getPendingFollowup(tab.id)?.id"
            :message="getPendingFollowup(tab.id)!"
          />
          <BackgroundCommandsPanel
            :commands="tab.session.backgroundCommands"
            @stop="(id: string) => stopBackgroundCommand(tab.id, id)"
          />
          <MessageQueuePanel
            :items="tab.session.messageQueue"
            @send-now="messageQueue.sendNow"
            @remove="messageQueue.remove"
            @edit="messageQueue.edit"
            @move="messageQueue.move"
          />
          <InputSendContainer
            :is-active-tab="tab.id === currentChatId"
            :send-message="sendMessage"
            :handle-interrupt="handleCancel"
            :interrupt-and-send-if-busy="interruptAndSendIfBusy"
            :interaction-active="!!(getInteractionStateForTab(tab.id)?.visible || getInteractionStateForTab(tab.id)?.tuiDetected)"
            :open-history-tab="restoreHistoryTab"
            :workspace="props.workspace"
          />
        </div>
      </div>
    </a-tab-pane>
    <template #rightExtra>
      <div class="right-extra-buttons">
        <a-button
          type="text"
          class="action-icon-btn"
          data-testid="new-tab-button"
          @click="createNewEmptyTab"
        >
          <ChatIcon name="plus" />
        </a-button>
        <a-dropdown
          :trigger="['click']"
          transition-name="history-dropdown-motion"
        >
          <a-button
            type="text"
            class="action-icon-btn"
            @click="refreshHistoryList"
          >
            <ChatIcon name="history" />
          </a-button>
          <template #overlay>
            <a-menu class="history-dropdown-menu">
              <div class="history-search-container">
                <a-input
                  v-model:value="historySearchValue"
                  :placeholder="$t('ai.searchHistoryPH')"
                  size="small"
                  class="history-search-input"
                  allow-clear
                >
                  <template #prefix>
                    <ChatIcon
                      name="search"
                      style="color: #666"
                    />
                  </template>
                </a-input>
                <a-tooltip :title="$t('ai.favorites')">
                  <a-button
                    size="small"
                    class="favorites-button"
                    type="text"
                    @click="showOnlyFavorites = !showOnlyFavorites"
                  >
                    <template #icon>
                      <ChatIcon
                        v-if="showOnlyFavorites"
                        name="star"
                        filled
                        style="color: #faad14"
                      />
                      <ChatIcon
                        v-else
                        name="star"
                        class="star-outline-icon"
                      />
                    </template>
                  </a-button>
                </a-tooltip>
              </div>
              <div
                v-if="hasScheduledHistory"
                class="history-source-filter"
              >
                <button
                  v-for="source in historySourceOptions"
                  :key="source"
                  type="button"
                  class="history-source-option"
                  :class="{ active: historySourceFilter === source }"
                  :data-testid="`history-source-${source}`"
                  @click.stop="historySourceFilter = source"
                >
                  {{ $t(`ai.historySource.${source}`) }}
                </button>
              </div>
              <div class="history-virtual-list-container">
                <template
                  v-for="group in groupedPaginatedHistory"
                  :key="group.dateLabel"
                >
                  <div
                    class="history-date-header"
                    :class="{ 'favorite-header': group.dateLabel === favoriteLabel }"
                  >
                    <template v-if="group.dateLabel === favoriteLabel">
                      <ChatIcon
                        name="star"
                        filled
                        style="color: #faad14; font-size: var(--font-size-xs)"
                      />
                      <span>{{ $t('ai.favorite') }}</span>
                    </template>
                    <template v-else>
                      {{ group.dateLabel }}
                    </template>
                  </div>
                  <a-menu-item
                    v-for="history in group.items"
                    :key="history.id"
                    class="history-menu-item"
                    :class="{ 'favorite-item': history.isFavorite }"
                    @click="!history.isEditing && restoreHistoryTab(history)"
                  >
                    <div class="history-item-content">
                      <div
                        v-if="!history.isEditing"
                        class="history-title"
                      >
                        <span
                          v-if="(foldedRunCounts.get(history.id) ?? 0) > 1"
                          class="history-run-count"
                          data-testid="history-run-count"
                          @click.stop="toggleScheduledRuns(history)"
                        >
                          {{ $t('ai.historyRunCount', { count: foldedRunCounts.get(history.id) }) }}
                        </span>
                        {{ history.chatTitle }}
                        <div
                          v-if="contentMatches.get(history.id)"
                          class="history-snippet"
                        >
                          {{ contentMatches.get(history.id) }}
                        </div>
                      </div>
                      <a-input
                        v-else
                        v-model:value="history.editingTitle"
                        size="small"
                        class="history-title-input"
                        @press-enter="saveHistoryTitle(history)"
                        @blur.stop="() => {}"
                        @click.stop
                      />
                      <div class="menu-action-buttons">
                        <template v-if="!history.isEditing">
                          <a-button
                            size="small"
                            class="menu-action-btn favorite-btn"
                            @click.stop="toggleFavorite(history)"
                          >
                            <template #icon>
                              <template v-if="history.isFavorite">
                                <ChatIcon
                                  name="star"
                                  filled
                                  style="color: #faad14"
                                />
                              </template>
                              <template v-else>
                                <ChatIcon
                                  name="star"
                                  style="color: #999999"
                                />
                              </template>
                            </template>
                          </a-button>
                          <a-button
                            size="small"
                            class="menu-action-btn"
                            @click.stop="editHistory(history)"
                          >
                            <template #icon>
                              <ChatIcon
                                name="edit"
                                style="color: #999999"
                              />
                            </template>
                          </a-button>
                          <a-button
                            size="small"
                            class="menu-action-btn"
                            @click.stop="deleteHistory(history)"
                          >
                            <template #icon>
                              <ChatIcon
                                name="trash"
                                style="color: #999999"
                              />
                            </template>
                          </a-button>
                        </template>
                        <template v-else>
                          <a-button
                            size="small"
                            class="menu-action-btn save-btn"
                            @click.stop="saveHistoryTitle(history)"
                          >
                            <template #icon>
                              <ChatIcon
                                name="check"
                                style="color: #999999"
                              />
                            </template>
                          </a-button>
                          <a-button
                            size="small"
                            class="menu-action-btn cancel-btn"
                            @click.stop.prevent="cancelEdit(history)"
                          >
                            <template #icon>
                              <ChatIcon
                                name="close"
                                style="color: #999999"
                              />
                            </template>
                          </a-button>
                        </template>
                      </div>
                    </div>
                  </a-menu-item>
                </template>
                <div
                  v-if="hasMoreHistory"
                  class="history-load-more"
                  @click="loadMoreHistory"
                  @intersection="handleIntersection"
                >
                  {{ isLoadingMore ? $t('ai.loading') : $t('ai.loadMore') }}
                </div>
              </div>
            </a-menu>
          </template>
        </a-dropdown>
        <a-dropdown trigger="click">
          <a-button
            type="text"
            class="action-icon-btn"
          >
            <ChatIcon name="more" />
          </a-button>
          <template #overlay>
            <a-menu>
              <a-menu-item
                key="export"
                @click="exportChat"
              >
                <ChatIcon
                  name="export"
                  style="font-size: var(--font-size-xs)"
                />
                <span style="margin-left: 8px; font-size: var(--font-size-xs)">{{ $t('ai.exportChat') }}</span>
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
      </div>
      <!-- Single shared tab context menu. v-contextmenu teleports to body, so it
           matches the terminal's menu latency instead of a-dropdown's delayed hide. -->
      <v-contextmenu ref="tabContextMenu">
        <v-contextmenu-item @click="onTabMenuAction('rename')">
          {{ $t('ai.renameTab') }}
        </v-contextmenu-item>
        <v-contextmenu-item @click="onTabMenuAction('close')">
          {{ $t('ai.closeTab') }}
        </v-contextmenu-item>
        <v-contextmenu-item @click="onTabMenuAction('closeOthers')">
          {{ $t('ai.closeOtherTabs') }}
        </v-contextmenu-item>
        <v-contextmenu-item @click="onTabMenuAction('closeAll')">
          {{ $t('ai.closeAllTabs') }}
        </v-contextmenu-item>
      </v-contextmenu>
    </template>
  </a-tabs>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { message as antMessage, notification } from 'ant-design-vue'
import { useAutoScroll } from './composables/useAutoScroll'
import { useAiChatSearch } from './composables/useAiChatSearch'
import { useChatNavRail } from './composables/useChatNavRail'
import { useChatHistory, type HistorySourceFilter } from './composables/useChatHistory'
import { useChatMessages } from './composables/useChatMessages'
import { useCommandInteraction } from './composables/useCommandInteraction'
import { useEventBusListeners } from './composables/useEventBusListeners'
import { useHostState } from './composables/useHostState'
import { useMessageOptions } from './composables/useMessageOptions'
import { useModelConfiguration } from './composables/useModelConfiguration'
import { useSessionState, type ChatTab, type UserAssistantPair } from './composables/useSessionState'
import { splitDuration, summarizeRun, visibleAssistants, type RunSummary } from './runSummary'
import { useStateSnapshot } from './composables/useStateSnapshot'
import { useTabManagement } from './composables/useTabManagement'
import { useTodo } from './composables/useTodo'
import { useWatchers } from './composables/useWatchers'
import { useExportChat } from './composables/useExportChat'
import { AI_TAB_DEFAULT_WORKSPACE, type AiTabWorkspace } from './workspace'
import type { AiTabDbContext } from './composables/useChatMessages'
import type { DatabaseTreeNode } from '@views/components/Database/types'
import ConnectionPicker from '@views/components/Database/components/ConnectionPicker.vue'
import DatabasePicker from '@views/components/Database/components/DatabasePicker.vue'
import SchemaPicker from '@views/components/Database/components/SchemaPicker.vue'
import InputSendContainer from './components/InputSendContainer.vue'
import MessageQueuePanel from './components/MessageQueuePanel.vue'
import BackgroundCommandsPanel from './components/BackgroundCommandsPanel.vue'
import AiChatSearchBar from './components/AiChatSearchBar.vue'
import ChatNavRail from './components/ChatNavRail.vue'
import MarkdownRenderer from './components/format/markdownRenderer.vue'
import DbQueryResultCard from './components/DbQueryResultCard.vue'
import ToolResultImages from './components/ToolResultImages.vue'
import FileChangeCard from './components/FileChangeCard.vue'
import SubagentsCard from './components/SubagentsCard.vue'
import ChatIcon from './components/ChatIcon.vue'
import { parseSubagents } from './subagents'
import type { SubagentInfo } from '@shared/ExtensionMessage'
import FileChangesSummary from './components/FileChangesSummary.vue'
import { collectFileChanges, parseFileChange } from './fileChanges'
import TodoInlineDisplay from './components/todo/TodoInlineDisplay.vue'
import UserMessage from './components/message/UserMessage.vue'
import FollowupOptions from './components/FollowupOptions.vue'
import CommandInteractionInput from '@/components/agent/CommandInteractionInput.vue'
import CommandInputBar from '@/components/agent/CommandInputBar.vue'
import { useInteractiveInput } from '@/composables/useInteractiveInput'
import { CheckCircleFilled } from '@ant-design/icons-vue'
import { isFocusInAiTab } from '@/utils/domUtils'
import { getGlobalState } from '@renderer/agent/storage/state'
import type { ChatMessage, MessageContent } from './types'
import i18n from '@/locales'
import eventBus from '@/utils/eventBus'
import { mark } from '@/utils/perf'

interface TabInfo {
  id: string
  ip: string
  organizationId?: string
  title?: string
}

declare module '@/utils/eventBus' {
  interface AppEvents {
    tabChanged: TabInfo
  }
}

interface Props {
  toggleSidebar: () => void
  savedState?: Record<string, any> | null
  isAgentMode?: boolean
  /**
   * AiTab workspace identifier. Defaults to `'terminal'` (existing
   * TerminalLayout mounts). Set to `'database'` when mounting inside the
   * Database workspace — short-circuits terminal-only event bus paths,
   * locks chat mode to `agent` (see useHostState / useEventBusListeners),
   * and stamps outgoing Task messages with `workspace='database'` +
   * optional `dbContext`. See docs/db-ai-aitab-mount-decision.md.
   */
  workspace?: AiTabWorkspace
  /**
   * Getter for the current DB context (assetId / dbType / database /
   * schema). Called at send-time so late switching of the Database
   * workspace's active tab is reflected in the next message without the
   * parent having to re-prop every render. Only read when
   * `workspace === 'database'`.
   */
  dbContext?: () => AiTabDbContext | null
  /**
   * Current db picker state (assetId / dbType / databaseName / schemaName).
   * Passed from Database/index.vue when workspace='database' so the
   * InputSendContainer can render inline connection chips.
   */
  dbPickerContext?: {
    assetId?: string
    databaseName?: string
    schemaName?: string
    dbType?: 'mysql' | 'postgresql' | 'sqlite' | 'oracle'
  }
  /** Database tree for ConnectionPicker / DatabasePicker / SchemaPicker options. */
  dbTree?: DatabaseTreeNode[]
  /** Connection statuses for ConnectionPicker options. */
  dbConnectionStatuses?: Record<string, 'idle' | 'testing' | 'connected' | 'failed'>
}

const props = withDefaults(defineProps<Props>(), {
  savedState: null,
  workspace: AI_TAB_DEFAULT_WORKSPACE,
  dbContext: undefined,
  dbPickerContext: undefined,
  dbTree: undefined,
  dbConnectionStatuses: undefined
})

const emit = defineEmits<{
  (e: 'state-changed', state: Record<string, unknown>): void
  (e: 'db-asset-change', assetId: string): void
  (e: 'db-database-change', databaseName: string): void
  (e: 'db-schema-change', schemaName: string): void
  (e: 'db-auto-connect', assetId: string): void
}>()

const router = useRouter()

const isSkippedLogin = ref(localStorage.getItem('login-skipped') === 'true')

const {
  currentChatId,
  chatTabs,
  currentTab,
  currentSession,
  isEmptyTab,
  isLastMessage,
  messageFeedbacks,
  buttonsDisabled,
  shouldStickToBottom,
  getTabUserAssistantPairs,
  getTabHasOlderHistory,
  getTabChatTypeValue,
  getTabLastChatMessageId,
  getTabResponseLoading
} = useSessionState()

// Model configuration management
const { hasAvailableModels, initModel, checkModelConfig, initModelOptions, refreshModelOptions } = useModelConfiguration()

// State snapshot
const { getCurrentState, restoreState, emitStateChange } = useStateSnapshot(emit)

// Todo functionality
const { currentTodos, shouldShowTodoAfterMessage, getTodosForMessage, markLatestMessageWithTodoUpdate, clearTodoState } = useTodo()

// Host state management
const { updateHosts, updateHostsForCommandMode, getCurentTabAssetInfo } = useHostState(props.workspace)
// Auto scroll
const {
  chatContainer,
  chatResponse,
  historyTopSentinel,
  scrollToBottom,
  scrollToBottomWithRetry,
  initializeAutoScroll,
  handleTabSwitch,
  getMessagePairStyle
} = useAutoScroll({
  onReachHistoryTop: (container) => {
    const tabId = currentChatId.value
    if (!tabId) return
    void loadOlderHistoryForTab(tabId, { container })
  }
})

// AI chat search
const {
  isSearchOpen: isAiChatSearchOpen,
  searchTerm: aiChatSearchTerm,
  matchCount: aiChatMatchCount,
  currentMatchIndex: aiChatCurrentMatchIndex,
  searchFocusToken: aiChatSearchFocusToken,
  openSearch: openAiChatSearch,
  closeSearch: closeAiChatSearch,
  findNext: findNextAiChatMatch,
  findPrevious: findPreviousAiChatMatch
} = useAiChatSearch(chatResponse)

// Read-only navigation rail for the current conversation
const {
  markers: navRailMarkers,
  isVisible: isNavRailVisible,
  activePairIndex: navRailActivePairIndex,
  jumpTo: jumpToNavMarker
} = useChatNavRail(chatContainer, () => (currentChatId.value ? getTabUserAssistantPairs(currentChatId.value) : []), {
  getTaskId: () => currentChatId.value || null,
  loadOlder: async (container) => {
    const tabId = currentChatId.value
    if (!tabId) return
    await loadOlderHistoryForTab(tabId, { container })
  },
  hasOlder: () => (currentChatId.value ? getTabHasOlderHistory(currentChatId.value) : false)
})

// Message options management
const { isOptionAnswered } = useMessageOptions()

// The newest message of a tab, when it is a follow-up question with options still waiting for an answer
// Runs the user unfolded again, keyed by the first message of the run
const expandedRuns = ref(new Set<string>())

const getRunKey = (pair: UserAssistantPair): string => pair.user?.message.id ?? pair.assistants[0].message.id

const getRunSummary = (tab: ChatTab, pair: UserAssistantPair, pairIndex: number): RunSummary | null => {
  const isLastPair = pairIndex === getTabUserAssistantPairs(tab.id).length - 1
  // The latest run counts as finished only once the agent reported completion
  const finished = !isLastPair || (!tab.session.responseLoading && pair.assistants.at(-1)?.message.say === 'completion_result')
  return finished ? summarizeRun(pair) : null
}

const isRunExpanded = (pair: UserAssistantPair): boolean => expandedRuns.value.has(getRunKey(pair))

// Search only sees rendered messages, so nothing stays folded while the search bar is open
const isRunFolded = (tab: ChatTab, pair: UserAssistantPair, pairIndex: number): boolean => {
  return !isAiChatSearchOpen.value && !isRunExpanded(pair) && !!getRunSummary(tab, pair, pairIndex)
}

const toggleRun = (pair: UserAssistantPair) => {
  const key = getRunKey(pair)
  if (!expandedRuns.value.delete(key)) expandedRuns.value.add(key)
}

const formatRunSummary = (summary: RunSummary): string => {
  const { minutes, seconds } = splitDuration(summary.durationMs)
  const duration = minutes > 0 ? t('ai.runDurationMinutes', { minutes, seconds }) : t('ai.runDurationSeconds', { seconds })
  return t('ai.runSummary', { duration, count: summary.toolCalls })
}

const getPendingFollowup = (tabId: string): ChatMessage | undefined => {
  const message = chatTabs.value.find((t) => t.id === tabId)?.session.chatHistory.at(-1)
  if (message?.ask !== 'followup' || typeof message.content !== 'object' || isOptionAnswered(message)) return undefined
  return (message.content as MessageContent).options?.length ? message : undefined
}

// Message management
const {
  markdownRendererRefs,
  sendMessage,
  sendMessageWithContent,
  revertFileChange,
  stopBackgroundCommand,
  messageQueue,
  setMarkdownRendererRef,
  formatParamValue,
  handleFeedback,
  getMessageFeedback,
  handleTruncateAndSend,
  handleSummarizeToKnowledge,
  handleSummarizeToSkill
} = useChatMessages(scrollToBottom, clearTodoState, markLatestMessageWithTodoUpdate, currentTodos, checkModelConfig, {
  workspace: props.workspace,
  dbContext: props.dbContext
})

// Command interactions
const {
  handleApplyCommand,
  handleCopyContent,
  handleRejectContent,
  handleApproveCommand,
  handleApproveAndAutoApproveReadOnly,
  handleApproveAndAutoApprove,
  handleCancel,
  handleRetry
} = useCommandInteraction({
  getCurentTabAssetInfo,
  markdownRendererRefs,
  currentTodos,
  clearTodoState,
  scrollToBottom
})

// Explain command (inline, not in history)
const explainLoadingMessageId = ref<string | null>(null)
const handleExplainCommand = (messageId: string, commandText: string, tabId: string) => {
  if (!commandText?.trim()) return
  explainLoadingMessageId.value = messageId
  window.api.sendToMain({
    type: 'explainCommand',
    command: commandText.trim(),
    tabId,
    commandMessageId: messageId
  })
}
const handleExplainCommandResponse = async (payload: { explanation?: string; error?: string; tabId?: string; commandMessageId?: string }) => {
  explainLoadingMessageId.value = null
  const tabId = payload.tabId ?? currentChatId.value
  if (!tabId || !payload.commandMessageId) return
  const tab = chatTabs.value.find((t) => t.id === tabId)
  const msg = tab?.session?.chatHistory?.find((m) => m.id === payload.commandMessageId)
  if (msg) {
    msg.explanation = payload.explanation ?? ''
  }
  if (payload.error) {
    const { message } = await import('ant-design-vue')
    message.error(payload.error)
  }
}
let unsubscribeExplainResponse: (() => void) | null = null

// Export chat functionality
const { exportChat } = useExportChat()

const forkingMessageId = ref<string | null>(null)

const getCompletionText = (message: ChatMessage): string => {
  if (typeof message.content === 'string') return message.content
  return message.content?.question || ''
}

const handleCopyCompletion = async (message: ChatMessage) => {
  const content = getCompletionText(message)
  if (!content) return
  try {
    await navigator.clipboard.writeText(content)
    antMessage.success(t('ai.copyCompletionSuccess'), 2)
  } catch (error) {
    antMessage.error(t('ai.copyCompletionFailed'), 2)
  }
}

// Open the full conversation of a subagent in a tab of its own.
const openSubagentConversation = async (agent: SubagentInfo) => {
  await restoreHistoryTab({ id: agent.taskId, chatTitle: agent.host, chatContent: [] }, { forceNewTab: true })
}

const handleForkConversation = async (tab: ChatTab, message: ChatMessage) => {
  if (typeof message.ts !== 'number' || forkingMessageId.value) return
  forkingMessageId.value = message.id
  try {
    const result = await window.api.forkTask({ sourceTaskId: tab.id, cutoffTs: message.ts })
    if (!result.success || !result.data) {
      throw new Error(result.error?.message || 'Fork failed')
    }
    const opened = await restoreHistoryTab(
      {
        id: result.data.taskId,
        chatTitle: result.data.title,
        chatContent: []
      },
      { forceNewTab: true }
    )
    if (!opened) {
      throw new Error('Forked conversation could not be opened')
    }
    antMessage.success(t('ai.forkConversationSuccess'), 2)
  } catch (error) {
    notification.error({
      message: t('ai.forkConversationFailed'),
      description: error instanceof Error ? error.message : String(error),
      duration: 4
    })
  } finally {
    forkingMessageId.value = null
  }
}

// Interactive command input
const {
  getInteractionStateForTab,
  getRunningCommandForTab,
  submitInteraction,
  cancelInteraction,
  backgroundCommand,
  dismissInteraction,
  suppressInteraction,
  unsuppressInteraction,
  clearError
} = useInteractiveInput()

// Free-text prompts are answered in CommandInputBar; the panel only handles typed prompts
const isTypedInteractionVisible = (tabId: string): boolean => {
  const state = getInteractionStateForTab(tabId)
  return !!state?.visible && state.interactionType !== 'freeform'
}

const getCommandInputBarProps = (tabId: string) => {
  const running = getRunningCommandForTab(tabId)
  const state = getInteractionStateForTab(tabId)
  const freeformVisible = !!state?.visible && state.interactionType === 'freeform'
  if (isTypedInteractionVisible(tabId) || (!running && !freeformVisible)) return undefined
  return {
    commandId: running?.commandId ?? state!.commandId,
    startedAt: running?.startedAt ?? 0,
    lastOutputAt: running?.lastOutputAt ?? null,
    forceVisible: freeformVisible,
    canBackground: running?.canBackground ?? false
  }
}

const interruptAndSendIfBusy = async (sendType: string) => {
  if (!currentSession.value) {
    await sendMessage(sendType)
    return
  }

  await handleCancel('force')
  await sendMessage(sendType)
}

// Tab management
const {
  createNewEmptyTab,
  restoreHistoryTab,
  loadOlderHistoryForTab,
  handleTabRemove,
  renameTab,
  editingTabId,
  editingTitle,
  cancelTabRename,
  handleRenameKeydown,
  handleTabMenuClick
} = useTabManagement({
  getCurentTabAssetInfo,
  emitStateChange,
  isFocusInAiTab,
  toggleSidebar: props.toggleSidebar
})

// Tab context menu. Uses v-contextmenu (the terminal's menu) because a-dropdown
// defers its outside-click hide by a hardcoded 100ms.
const tabContextMenu = ref<{ show: (e: MouseEvent) => void; hide?: () => void } | null>(null)
const contextMenuTab = ref<ChatTab | null>(null)

// v-contextmenu only wires up its own outside-click handler for elements bound via the
// directive. This menu is opened imperatively, so dismissal is registered here.
// Capture phase is required: ant's .ant-tabs-tab-btn calls stopPropagation() on click
// (tabs/src/TabNavList/TabNode.js), so a bubble-phase listener never sees a click on a tab.
const hideTabContextMenu = (event: Event) => {
  // Clicks inside the menu are dismissed by the item's own hideOnClick.
  if (event.target instanceof Element && event.target.closest('.v-contextmenu')) return
  tabContextMenu.value?.hide?.()
}

const showTabContextMenu = (event: MouseEvent, tab: ChatTab) => {
  contextMenuTab.value = tab
  tabContextMenu.value?.show(event)
}

const onTabMenuAction = (key: string) => {
  const tab = contextMenuTab.value
  if (!tab) return
  handleTabMenuClick(key, tab)
}

// Tab drag handler for context drag-and-drop
const handleTabDragStart = (e: DragEvent, tab: { id: string; title: string }) => {
  if (!e.dataTransfer) return
  const payload = {
    contextType: 'chat',
    id: tab.id,
    title: tab.title
  }
  const raw = JSON.stringify(payload)
  e.dataTransfer.setData('text/html', `<span data-chaterm-context="${encodeURIComponent(raw)}"></span>`)
  e.dataTransfer.effectAllowed = 'copy'
}

// Chat history
const {
  historySearchValue,
  showOnlyFavorites,
  historySourceFilter,
  contentMatches,
  foldedRunCounts,
  hasScheduledHistory,
  isLoadingMore,
  groupedPaginatedHistory,
  hasMoreHistory,
  loadMoreHistory,
  handleIntersection,
  editHistory,
  saveHistoryTitle,
  cancelEdit,
  deleteHistory,
  toggleFavorite,
  toggleScheduledRuns,
  loadHistoryList,
  refreshHistoryList
} = useChatHistory({ createNewEmptyTab, renameTab, workspace: props.workspace })

// i18n
const { t } = i18n.global
const favoriteLabel = computed(() => t('ai.favorite'))
const historySourceOptions: HistorySourceFilter[] = ['all', 'manual', 'scheduled']

type ContextTruncationStatus = 'compressing' | 'completed'

interface ContextTruncationNoticeMessage {
  text?: string
  content?: string | MessageContent
  partial?: boolean
}

interface DbQueryResultView {
  engine: 'mysql' | 'postgresql' | 'sqlite' | 'oracle'
  executedSql: string
  columns: string[]
  rows: Array<Record<string, unknown>>
  rowCount: number
  truncated: boolean
  durationMs: number
}

const parseDbQueryResult = (message: { content: string | MessageContent }): DbQueryResultView | null => {
  if ((message as { say?: string }).say !== 'db_query_result') return null
  if (typeof message.content !== 'string') return null
  const raw = message.content.trim()
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<DbQueryResultView>
    if (
      (parsed.engine === 'mysql' || parsed.engine === 'postgresql') &&
      typeof parsed.executedSql === 'string' &&
      Array.isArray(parsed.columns) &&
      Array.isArray(parsed.rows) &&
      typeof parsed.rowCount === 'number' &&
      typeof parsed.truncated === 'boolean' &&
      typeof parsed.durationMs === 'number'
    ) {
      return parsed as DbQueryResultView
    }
  } catch {
    return null
  }
  return null
}

const shouldRenderDbQueryResultCard = (result: DbQueryResultView | null): boolean => {
  if (!result) return false
  return Array.isArray(result.rows) && result.rows.length > 0
}

const parseContextTruncationStatus = (message: ContextTruncationNoticeMessage): ContextTruncationStatus => {
  const rawText = typeof message.content === 'string' ? message.content : message.text
  if (!rawText) {
    return message.partial ? 'compressing' : 'completed'
  }

  try {
    const parsed = JSON.parse(rawText) as { status?: ContextTruncationStatus }
    if (parsed.status === 'compressing' || parsed.status === 'completed') {
      return parsed.status
    }
  } catch {
    // Keep compatibility with legacy persisted plain-text messages.
  }

  return message.partial ? 'compressing' : 'completed'
}

const isContextTruncationInProgress = (message: ContextTruncationNoticeMessage): boolean => {
  return parseContextTruncationStatus(message) === 'compressing'
}

const getContextTruncationNotice = (message: ContextTruncationNoticeMessage): string => {
  return isContextTruncationInProgress(message) ? t('ai.contextTruncating') : t('ai.contextTruncated')
}

// Event bus listeners
useEventBusListeners({
  sendMessageWithContent,
  initModel,
  getCurentTabAssetInfo,
  updateHosts,
  isAgentMode: props.isAgentMode,
  workspace: props.workspace
})

const goToLogin = () => {
  router.push('/login')
}

const goToModelSettings = () => {
  eventBus.emit('openUserTab', 'userConfig')
  setTimeout(() => {
    eventBus.emit('switchToModelSettingsTab')
  }, 200)
}

/**
 * Handle focus terminal event from CommandInteractionInput
 * Emits event to switch focus back to the active terminal
 */
const handleFocusTerminal = () => {
  eventBus.emit('focusActiveTerminal', undefined)
}

// Ref for rename input focus
const renameInputRef = ref<{ focus?: () => void } | null>(null)

// Auto-focus rename input when editing starts
watch(editingTabId, (newId) => {
  if (newId) {
    nextTick(() => {
      renameInputRef.value?.focus?.()
    })
  }
})

watch(
  () => localStorage.getItem('login-skipped'),
  (newValue) => {
    isSkippedLogin.value = newValue === 'true'
  }
)

// When a streaming response finishes and the last message is awaiting user
// approval (command / mcp_tool_call), the inline approval buttons mount in
// the next tick. If the user drifted from bottom during streaming,
// shouldStickToBottom may have been cleared and the MutationObserver won't
// re-pin. Force a sticky scroll so the buttons stay visible.
watch(
  () => currentSession.value?.responseLoading,
  (loading, prevLoading) => {
    if (prevLoading && !loading) {
      const session = currentSession.value
      if (!session) return
      const history = session.chatHistory
      const last = history?.[history.length - 1]
      if (last && (last.ask === 'command' || last.ask === 'db_sql_approval' || last.ask === 'mcp_tool_call')) {
        shouldStickToBottom.value = true
        nextTick(() => scrollToBottomWithRetry())
      }
    }
  }
)

useWatchers({
  emitStateChange,
  handleTabSwitch,
  updateHostsForCommandMode
})

// Keyboard handler for Ctrl+F / Cmd+F search in AI chat. Registered in the capture
// phase so a focused Monaco editor never opens its own find widget next to this bar.
const handleAiChatSearchKeyDown = (e: KeyboardEvent) => {
  if (!isFocusInAiTab(e)) return
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
  if ((isMac ? e.metaKey : e.ctrlKey) && e.key === 'f') {
    e.preventDefault()
    e.stopPropagation()
    openAiChatSearch()
  }
}

onMounted(async () => {
  mark('chaterm/renderer/willInitAiTab')
  await initModelOptions()

  if (props.savedState && props.savedState.chatTabs && props.savedState.chatTabs.length > 0) {
    restoreState(props.savedState)
  } else if (chatTabs.value.length === 0) {
    await createNewEmptyTab()
  }

  await initModel()

  messageFeedbacks.value = ((await getGlobalState('messageFeedbacks')) || {}) as Record<string, 'like' | 'dislike'>

  initializeAutoScroll()

  window.addEventListener('keydown', handleAiChatSearchKeyDown, true)
  window.addEventListener('click', hideTabContextMenu, true)
  window.addEventListener('keydown', hideTabContextMenu, true)

  if (window.api?.onCommandExplainResponse) {
    unsubscribeExplainResponse = window.api.onCommandExplainResponse(handleExplainCommandResponse)
  }

  // Warm the history list so the first dropdown open paints its items immediately
  // instead of showing an empty menu while the IPC round trip completes.
  void loadHistoryList()

  mark('chaterm/renderer/didInitAiTab')
})

onBeforeUnmount(() => {
  unsubscribeExplainResponse?.()
  window.removeEventListener('keydown', handleAiChatSearchKeyDown, true)
  window.removeEventListener('click', hideTabContextMenu, true)
  window.removeEventListener('keydown', hideTabContextMenu, true)
})

// Expose to parent component
defineExpose({
  getCurrentState,
  restoreState,
  restoreHistoryTab,
  createNewEmptyTab,
  handleTabRemove,
  updateHostsForCommandMode,
  refreshModelOptions
})
</script>

<style lang="less" scoped>
@import './index.less';
</style>
