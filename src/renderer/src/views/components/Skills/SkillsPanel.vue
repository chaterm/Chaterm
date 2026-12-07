<template>
  <div class="item-panel-root">
    <div class="panel_header">
      <span class="panel_title">{{ $t('skills.title') }}</span>
    </div>
    <div class="item-toolbar">
      <a-input
        v-model:value="search"
        class="item-search"
        :placeholder="$t('common.search')"
      >
        <template #suffix>
          <SearchOutlined />
        </template>
      </a-input>
      <a-dropdown :trigger="['hover']">
        <a-button
          size="small"
          class="item-add-button"
        >
          <template #icon><PlusOutlined /></template>
        </a-button>
        <template #overlay>
          <a-menu @click="handleMenuClick">
            <a-menu-item key="create">
              <PlusOutlined />
              <span class="menu-text">{{ $t('skills.create') }}</span>
            </a-menu-item>
            <a-menu-item key="import">
              <ImportOutlined />
              <span class="menu-text">{{ $t('skills.import') }}</span>
            </a-menu-item>
            <a-menu-divider />
            <a-menu-item key="reload">
              <ReloadOutlined />
              <span class="menu-text">{{ $t('skills.reload') }}</span>
            </a-menu-item>
            <a-menu-item key="openFolder">
              <FolderOpenOutlined />
              <span class="menu-text">{{ $t('skills.openFolder') }}</span>
            </a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>
    </div>

    <div class="item-list">
      <div
        v-for="skill in filteredSkills"
        :key="skill.name"
        class="item-row"
        :class="{ active: selectedName === skill.name, disabled: !skill.enabled }"
        @click="openSkill(skill.name)"
      >
        <ThunderboltOutlined class="item-row-icon" />
        <div class="item-row-main">
          <div class="item-row-title">{{ skill.name }}</div>
          <div class="item-row-sub">{{ skill.description }}</div>
        </div>
        <!-- The wrapper keeps a click on the switch from also opening the skill -->
        <span @click.stop>
          <a-switch
            :checked="skill.enabled"
            size="small"
            class="skill-enabled-switch"
            @change="(checked: boolean) => toggleSkill(skill, checked)"
          />
        </span>
      </div>
      <EmptyState
        v-if="filteredSkills.length === 0"
        compact
        :title="$t('skills.noSkillsYet')"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message, Modal } from 'ant-design-vue'
import { FolderOpenOutlined, ImportOutlined, PlusOutlined, ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons-vue'
import eventBus from '@/utils/eventBus'
import EmptyState from '@/components/global/empty-state/EmptyState.vue'

const logger = createRendererLogger('skills.panel')
const { t } = useI18n()

interface Skill {
  name: string
  description: string
  enabled: boolean
  path?: string
}

const skills = ref<Skill[]>([])
const search = ref('')
const selectedName = ref('')
let unsubscribeSkillsUpdate: (() => void) | null = null

const filteredSkills = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return skills.value
  return skills.value.filter((skill) => skill.name.toLowerCase().includes(keyword) || skill.description?.toLowerCase().includes(keyword))
})

const loadSkills = async () => {
  try {
    skills.value = (await window.api.getSkills()) || []
  } catch (error) {
    logger.error('Failed to load skills', { error: error })
    message.error(t('skills.loadError'))
  }
}

// An empty name opens the form for a new skill.
const openSkill = (name: string) => {
  selectedName.value = name
  eventBus.emit('openUserTab', { key: 'skillDetail', title: name || t('skills.createSkill'), props: { itemId: name } })
}

const toggleSkill = async (skill: Skill, enabled: boolean) => {
  skill.enabled = enabled
  try {
    await window.api.setSkillEnabled(skill.name, enabled)
  } catch (error) {
    logger.error('Failed to toggle skill', { error: error })
    skill.enabled = !enabled
    message.error(t('skills.toggleError'))
  }
}

const reloadSkills = async () => {
  try {
    await window.api.reloadSkills()
    await loadSkills()
    message.success(t('skills.reloadSuccess'))
  } catch (error) {
    logger.error('Failed to reload skills', { error: error })
    message.error(t('skills.reloadError'))
  }
}

const openSkillsFolder = async () => {
  try {
    await window.api.openSkillsFolder()
  } catch (error) {
    logger.error('Failed to open skills folder', { error: error })
    message.error(t('skills.openFolderError'))
  }
}

const showImportError = (errorCode?: string) => {
  const keys: Record<string, string> = {
    INVALID_ZIP: 'skills.importInvalidZip',
    NO_SKILL_MD: 'skills.importNoSkillMd',
    INVALID_METADATA: 'skills.importInvalidMetadata'
  }
  message.error(t(keys[errorCode ?? ''] ?? 'skills.importError'))
}

const importZip = async (zipPath: string, overwrite: boolean) => {
  try {
    const result = await window.api.importSkillZip(zipPath, overwrite)
    if (result.success) {
      message.success(t('skills.importSuccess', { name: result.skillName || result.skillId }))
      await loadSkills()
    } else if (result.errorCode === 'DIR_EXISTS' && !overwrite) {
      // The skill already exists: ask before replacing it.
      Modal.confirm({
        title: t('skills.importOverwriteTitle'),
        content: t('skills.importOverwriteContent'),
        okText: t('skills.importOverwrite'),
        cancelText: t('common.cancel'),
        onOk: () => importZip(zipPath, true)
      })
    } else {
      showImportError(result.errorCode)
    }
  } catch (error) {
    logger.error('Failed to import skill', { error: error })
    message.error(t('skills.importError'))
  }
}

const importSkillZip = async () => {
  const result = await window.api.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'ZIP Files', extensions: ['zip'] }]
  })
  if (!result || result.canceled || result.filePaths.length === 0) return
  await importZip(result.filePaths[0], false)
}

const handleMenuClick = ({ key }: { key: string | number }) => {
  if (key === 'create') openSkill('')
  else if (key === 'import') void importSkillZip()
  else if (key === 'reload') void reloadSkills()
  else if (key === 'openFolder') void openSkillsFolder()
}

onMounted(() => {
  void loadSkills()
  unsubscribeSkillsUpdate = window.api.onSkillsUpdate((updatedSkills) => {
    skills.value = updatedSkills
  })
  eventBus.on('skillsChanged', loadSkills)
})

onBeforeUnmount(() => {
  unsubscribeSkillsUpdate?.()
  eventBus.off('skillsChanged', loadSkills)
})
</script>

<style scoped lang="less">
@import '../../../assets/item-panel.less';

.item-row-icon {
  color: var(--text-color-secondary-light);
}

.menu-text {
  margin-left: 8px;
}
</style>
