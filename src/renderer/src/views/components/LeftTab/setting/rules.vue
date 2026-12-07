<template>
  <div>
    <div class="section-header">
      <h3>{{ $t('user.rules') }}</h3>
    </div>
    <!-- User Rules -->
    <a-card
      class="settings-section user-rules-card"
      :bordered="false"
    >
      <div class="setting-item">
        <a-form-item
          :label-col="{ span: 24 }"
          :wrapper-col="{ span: 24 }"
        >
          <template #label>
            <div class="label-header-container">
              <span class="label-text">{{ $t('user.userRules') }}</span>
              <a-button
                class="header-add-btn"
                size="small"
                @click="addUserRule"
              >
                <PlusOutlined />
                {{ $t('user.addRule') }}
              </a-button>
            </div>
          </template>
          <p class="setting-description-no-padding">
            {{ $t('user.userRulesDescription') }}
          </p>
          <div class="rules-list">
            <!-- Empty state display -->
            <EmptyState
              v-if="userRules.length === 0"
              :title="$t('user.noRulesYet')"
              :description="$t('user.noRulesDescription')"
            >
              <a-button
                type="primary"
                size="small"
                @click="addUserRule"
              >
                {{ $t('user.addRule') }}
              </a-button>
            </EmptyState>

            <!-- Rules list -->
            <div
              v-for="(rule, index) in userRules"
              :key="rule.id"
              class="rule-item"
            >
              <!-- Edit state -->
              <template v-if="rule.isEditing">
                <a-textarea
                  v-model:value="rule.content"
                  :placeholder="$t('user.rulePlaceholder')"
                  :auto-size="{ minRows: 3, maxRows: 8 }"
                  class="rule-textarea"
                />
                <div class="rule-actions">
                  <a-button
                    type="text"
                    size="small"
                    class="cancel-btn"
                    @click="cancelUserRuleEdit(index)"
                  >
                    {{ $t('common.cancel') }}
                  </a-button>
                  <a-button
                    type="primary"
                    size="small"
                    class="save-btn"
                    @click="saveUserRule(index)"
                  >
                    {{ $t('common.done') }}
                  </a-button>
                </div>
              </template>

              <!-- Display state -->
              <template v-else>
                <div class="rule-display">
                  <div
                    class="rule-content"
                    @click="editUserRule(index)"
                    >{{ rule.content }}
                  </div>
                  <div class="rule-actions">
                    <a-switch
                      v-model:checked="rule.enabled"
                      size="small"
                      @change="toggleUserRule(index)"
                    />
                    <a-button
                      type="text"
                      size="small"
                      class="edit-btn"
                      :title="$t('common.edit')"
                      @click="editUserRule(index)"
                    >
                      <EditOutlined />
                    </a-button>
                    <a-button
                      type="text"
                      size="small"
                      class="delete-btn"
                      :title="$t('common.delete')"
                      @click="removeUserRule(index)"
                    >
                      <DeleteOutlined />
                    </a-button>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </a-form-item>
      </div>
    </a-card>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/global/empty-state/EmptyState.vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { updateGlobalState, getGlobalState } from '@renderer/agent/storage/state'
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons-vue'
import eventBus from '@/utils/eventBus'

const logger = createRendererLogger('settings.rules')

interface Rule {
  id: string
  content: string
  isEditing?: boolean
  enabled?: boolean
}

// Load saved configuration when component is mounted
onMounted(async () => {
  await loadUserRules()
  // Listen for user_rules specific sync events
  eventBus.on('userRulesSyncApplied', onRulesSyncApplied)
})

// Clean up event listener before component unmounts
onBeforeUnmount(async () => {
  eventBus.off('userRulesSyncApplied', onRulesSyncApplied)
})

const onRulesSyncApplied = () => {
  // userRulesSyncService already applied remote data to local storage, just reload UI
  loadUserRules()
}

// Rules
const userRules = ref<Rule[]>([])

// Generate unique ID for rules
const generateRuleId = () => {
  return `rule_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
}

// Load rules from global state
const loadUserRules = async () => {
  try {
    // Get both userRules and customInstructions
    const [saved, customInstructions] = await Promise.all([getGlobalState('userRules'), getGlobalState('customInstructions')])

    // Process existing userRules
    if (saved && Array.isArray(saved)) {
      userRules.value = saved.map((rule) => ({
        id: rule.id || generateRuleId(), // Generate one if no ID
        content: rule.content || '',
        enabled: rule.enabled !== undefined ? rule.enabled : true, // Default enabled
        isEditing: false // Always set to non-editing state when loading
      }))
    } else {
      userRules.value = []
    }

    // Migrate customInstructions to userRules
    if (customInstructions && typeof customInstructions === 'string' && customInstructions.trim() !== '') {
      // Add customInstructions as new rule at top of list
      const migratedRule = {
        id: generateRuleId(),
        content: customInstructions.trim(),
        enabled: true,
        isEditing: false
      }
      userRules.value.unshift(migratedRule)

      // Clear customInstructions field
      await updateGlobalState('customInstructions', '')

      // Save updated userRules
      await saveUserRules()

      logger.info('Successfully migrated customInstructions to userRules')
    }
  } catch (error) {
    logger.error('Failed to load user rules', { error: error })
    userRules.value = []
  }
}

// Save rules to global state
const saveUserRules = async () => {
  try {
    const rulesToSave = userRules.value
      .filter((rule) => rule.content.trim() !== '') // Filter out rules with empty content
      .map((rule) => ({
        id: rule.id,
        content: rule.content,
        enabled: rule.enabled !== undefined ? rule.enabled : true
      })) // Save ID, content and enabled state, do not save editing state
    await updateGlobalState('userRules', rulesToSave)
  } catch (error) {
    logger.error('Failed to save user rules', { error: error })
  }
}

// Add new rule
const addUserRule = () => {
  // Check if there is already a rule in editing state
  const hasEditingRule = userRules.value.some((rule) => rule.isEditing)
  if (hasEditingRule) {
    return // If there is already a rule in editing state, do not add new one
  }

  // Add new rule at top of list, set to editing state
  userRules.value.unshift({
    id: generateRuleId(),
    content: '',
    enabled: true, // Default enabled
    isEditing: true
  })
}

// Remove rule
const removeUserRule = async (index: number) => {
  userRules.value.splice(index, 1)
  await saveUserRules()
}

// Save individual rule
const saveUserRule = async (index: number) => {
  const rule = userRules.value[index]
  if (rule.content.trim() === '') {
    // If content is empty, delete the rule
    userRules.value.splice(index, 1)
  } else {
    // Save and set to non-editing state
    rule.isEditing = false
  }
  await saveUserRules()
}

// Cancel rule edit
const cancelUserRuleEdit = async (index: number) => {
  const rule = userRules.value[index]
  if (rule.isEditing && rule.content.trim() === '') {
    // If it's a newly added empty rule, delete directly
    userRules.value.splice(index, 1)
  } else {
    // Reload data to discard changes
    await loadUserRules()
  }
}

// Toggle rule enabled state
const toggleUserRule = async (_index: number) => {
  // a-switch component has already updated rule.enabled value, just need to save here
  await saveUserRules()
}

// Edit rule
const editUserRule = (index: number) => {
  // Cancel other rules being edited
  userRules.value.forEach((rule, i) => {
    if (i !== index) {
      rule.isEditing = false
    }
  })
  // Set current rule to editing state
  userRules.value[index].isEditing = true
}
</script>

<style lang="less" scoped>
.settings-section {
  background-color: transparent;
  margin-left: 20px;
  :deep(.ant-card-body) {
    padding: 16px;
  }
}

.theme-light .user-rules-card {
  box-shadow: none !important;
}

.section-header {
  margin: 30px 16px 16px 28px;

  h3 {
    font-size: var(--font-size-xl);
    font-weight: bold;
    line-height: 1.3;
    margin: 0;
    color: var(--text-color);
  }
}

.setting-item {
  margin-bottom: 8px;

  &:last-child {
    margin-bottom: 0;
  }
}

.setting-description {
  margin-top: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color);
  padding-left: 22px;
}

.setting-description-no-padding {
  margin-top: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color);
}

// Unified component styles
:deep(.ant-checkbox-wrapper),
:deep(.ant-form-item-label label),
:deep(.ant-select),
:deep(.ant-input),
:deep(.ant-input-password) {
  color: var(--text-color-secondary);
}

:deep(.ant-checkbox),
:deep(.ant-select-selector),
:deep(.ant-input),
:deep(.ant-input-password) {
  background-color: var(--bg-color-octonary) !important;
  border: 1px solid var(--bg-color-octonary) !important;

  &:hover,
  &:focus {
    border-color: var(--primary-color);
  }

  &::placeholder {
    color: var(--text-color-quaternary) !important;
  }
}

// Password input specific styles
:deep(.ant-input-password) {
  .ant-input {
    background-color: var(--bg-color-octonary) !important;
    color: var(--text-color-secondary);
  }

  .anticon {
    color: var(--text-color-tertiary);
  }

  &:hover .anticon {
    color: var(--text-color-secondary-light);
  }
}

// Add specific styles for select box
:deep(.ant-select) {
  .ant-select-selector {
    background-color: var(--bg-color-octonary) !important;
    border: none;

    .ant-select-selection-placeholder {
      color: var(--text-color-quaternary) !important;
    }
  }

  &.ant-select-focused {
    .ant-select-selector {
      background-color: var(--bg-color-octonary) !important;
      border-color: var(--primary-color) !important;
    }
  }
}

:deep(.ant-checkbox-checked .ant-checkbox-inner) {
  background-color: var(--primary-color) !important;
  border-color: var(--primary-color) !important;
}

// Color of selected items in select box
:deep(.ant-select-selection-item) {
  color: var(--text-color-secondary) !important;
}

.label-container {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
}

// Reduce spacing between form items
:deep(.ant-form-item) {
  margin-bottom: 8px; // Reduce bottom margin
}

// Reduce spacing between label and input box
:deep(.ant-form-item-label) {
  padding-bottom: 0; // Remove label bottom padding
  > label {
    height: 24px; // Reduce label height
    line-height: 24px; // Adjust line height to match height
  }
}

:deep(.ant-form-item .ant-form-item-label > label) {
  color: var(--text-color-secondary);
}

:deep(.ant-checkbox-wrapper) {
  color: var(--text-color-secondary);
  height: 24px;
  line-height: 24px;
  display: flex;
  align-items: center;
}

:deep(.ant-checkbox) {
  border: 0 !important;
  background-color: var(--bg-color) !important;
  top: 0;
}

:deep(.ant-checkbox-inner) {
  background-color: var(--bg-color-octonary) !important;
  border-color: var(--text-color-quinary) !important;
}

:deep(.ant-checkbox-checked .ant-checkbox-inner) {
  background-color: var(--primary-color) !important;
  border-color: var(--primary-color) !important;
}

:deep(.label-header-container) {
  display: flex !important;
  justify-content: space-between !important;
  align-items: center !important;
  width: 100% !important;
}

// Ensure parent label container also supports flex layout
:deep(.ant-form-item-label > label) {
  width: 100% !important;
  display: flex !important;
}

.header-add-btn {
  height: 24px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  font-weight: 400;
  background-color: var(--bg-color-octonary) !important;
  color: var(--text-color) !important;
  border: none !important;
  box-shadow: none !important;
  transition: background var(--motion-duration-base) var(--motion-ease);

  .anticon {
    font-size: var(--font-size-xs);
  }

  &:hover,
  &:focus {
    background-color: var(--bg-color-novenary) !important;
    color: var(--text-color) !important;
  }

  &:active {
    background-color: var(--bg-color-novenary) !important;
    color: var(--text-color) !important;
  }
}

.setting-description-no-padding {
  margin-top: 8px;
  font-size: var(--font-size-xs);
  color: var(--text-color);
}

.rules-list {
  .rule-item {
    position: relative;
    margin-bottom: 16px;

    .rule-textarea {
      width: 100%;
      background-color: var(--bg-color-secondary);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);

      :deep(.ant-input) {
        border: none;
        color: var(--text-color);
        font-size: var(--font-size-md);
        line-height: 1.5;
        padding: 8px;

        &::placeholder {
          color: var(--text-color-secondary);
        }
      }
    }

    .rule-display {
      background-color: var(--bg-color-secondary);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 8px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      transition: border-color var(--motion-duration-base) var(--motion-ease);

      &:hover {
        border-color: var(--text-color-quaternary);
      }

      .rule-content {
        flex: 1;
        color: var(--text-color);
        font-size: var(--font-size-md);
        line-height: 1.5;
        white-space: pre-wrap;
        cursor: pointer;
        min-height: 21px; // Approximately 1 line height (14px * 1.5)
        display: -webkit-box;
        -webkit-line-clamp: 2; // Display 2 lines
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0; // Allow text to shrink

        &:hover {
          color: var(--text-color-secondary);
        }
      }

      .rule-actions {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 8px;

        .edit-btn,
        .delete-btn {
          padding: 2px;
          width: auto;
          height: auto;
          display: flex;
          align-items: center;
          justify-content: center;
          border: none;
          border-radius: var(--radius-sm);
          transition:
            color var(--motion-duration-base) var(--motion-ease),
            background-color var(--motion-duration-base) var(--motion-ease);
          font-size: var(--font-size-md);
        }

        .edit-btn {
          color: var(--text-color-tertiary);
          background-color: transparent;

          &:hover,
          &:focus {
            color: var(--primary-color);
            background-color: color-mix(in srgb, var(--primary-color) 10%, transparent);
          }
        }

        .delete-btn {
          color: var(--text-color-tertiary);
          background-color: transparent;

          &:hover,
          &:focus {
            color: var(--error-color);
            background-color: color-mix(in srgb, var(--error-color) 10%, transparent);
          }
        }
      }
    }

    .rule-actions {
      display: flex;
      justify-content: flex-end;
      gap: 4px;

      .cancel-btn {
        font-size: var(--font-size-3xs);
        margin-top: 4px;
        color: var(--text-color-secondary);
        border: 1px solid var(--border-color);
        background-color: transparent;

        &:hover {
          color: var(--text-color);
          border-color: var(--text-color-secondary);
        }
      }

      .save-btn {
        font-size: var(--font-size-3xs);
        margin-top: 4px;
        background-color: var(--bg-color-secondary);
        color: var(--text-color-secondary);
        border: 1px solid var(--border-color-light);

        &:hover {
          background-color: #777777;
          border-color: #777777;
        }
      }
    }
  }
}

/* Override all possible elements inside button */
.header-add-btn *,
.header-add-btn .anticon,
.header-add-btn span {
  border-left: none !important;
  box-shadow: none !important;
  outline: none !important;
}
</style>
