<template>
  <div class="item-detail-root">
    <div class="item-detail-header">
      <h3>{{ isNew ? $t('skills.createSkill') : skillName }}</h3>
      <template v-if="!isNew">
        <a-switch
          :checked="enabled"
          size="small"
          class="skill-enabled-switch"
          @change="toggleEnabled"
        />
        <a-button
          size="small"
          class="export-btn"
          :loading="exporting"
          @click="exportSkill"
        >
          {{ $t('skills.exportSkill') }}
        </a-button>
        <a-button
          v-if="editable"
          size="small"
          danger
          class="delete-btn"
          @click="confirmDelete"
        >
          {{ $t('common.delete') }}
        </a-button>
      </template>
      <a-button
        v-if="editable"
        size="small"
        type="primary"
        class="save-btn"
        :loading="saving"
        @click="save"
      >
        {{ $t('common.save') }}
      </a-button>
    </div>

    <div class="item-detail-section">
      <a-form layout="vertical">
        <a-form-item :label="$t('skills.skillName')">
          <a-input
            v-model:value="form.name"
            class="skill-name-input"
            :disabled="!isNew"
            :placeholder="$t('skills.skillNamePlaceholder')"
          />
        </a-form-item>
        <a-form-item :label="$t('skills.skillDescription')">
          <a-textarea
            v-model:value="form.description"
            class="skill-description-input"
            :disabled="!editable"
            :placeholder="$t('skills.skillDescriptionPlaceholder')"
            :auto-size="{ minRows: 2, maxRows: 4 }"
          />
        </a-form-item>
        <a-form-item :label="$t('skills.skillContent')">
          <a-textarea
            v-model:value="form.content"
            class="skill-content-input"
            :disabled="!editable"
            :placeholder="$t('skills.skillContentPlaceholder')"
            :auto-size="{ minRows: 14, maxRows: 40 }"
          />
        </a-form-item>
      </a-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message, Modal } from 'ant-design-vue'
import eventBus from '@/utils/eventBus'

// An empty skillName is the form for a new skill.
const props = defineProps<{ skillName: string }>()

const logger = createRendererLogger('skills.detail')
const { t } = useI18n()

const isNew = computed(() => !props.skillName)
const form = ref({ name: props.skillName, description: '', content: '' })
const enabled = ref(false)
// Only skills stored in the user's skills folder can be changed or deleted.
const editable = ref(!props.skillName)
const saving = ref(false)
const exporting = ref(false)

const closeTab = () => eventBus.emit('itemTabClosed', { content: 'skillDetail', itemId: props.skillName })

const load = async () => {
  if (isNew.value) return
  try {
    const [skills, userPath, detail] = await Promise.all([
      window.api.getSkills(),
      window.api.getSkillsUserPath(),
      window.api.readSkillContent(props.skillName)
    ])
    const skill = (skills || []).find((item) => item.name === props.skillName)
    enabled.value = !!skill?.enabled
    editable.value = !!skill?.path && !!userPath && skill.path.startsWith(userPath)
    form.value = { name: props.skillName, description: detail.metadata?.description || '', content: detail.content || '' }
  } catch (error) {
    logger.error('Failed to read skill content', { error: error })
    message.error(t('skills.readContentError'))
  }
}

const save = async () => {
  const { name, description, content } = form.value
  if (isNew.value && !name) return message.warning(t('skills.skillNameRequired'))
  if (isNew.value && !/^[a-z-]+$/.test(name)) return message.warning(t('skills.skillNameInvalidFormat'))
  if (!description || !content) return message.warning(t('skills.fillRequired'))

  saving.value = true
  try {
    if (isNew.value) {
      await window.api.createSkill({ name, description }, content)
      message.success(t('skills.createSuccess'))
      eventBus.emit('skillsChanged')
      // Replace the "new skill" tab with the tab of the skill that now exists.
      closeTab()
      eventBus.emit('openUserTab', { key: 'skillDetail', title: name, props: { itemId: name } })
    } else {
      await window.api.updateSkill(name, { name, description }, content)
      message.success(t('skills.updateSuccess'))
      eventBus.emit('skillsChanged')
    }
  } catch (error) {
    logger.error('Failed to save skill', { error: error })
    message.error(t(isNew.value ? 'skills.createError' : 'skills.updateError'))
  } finally {
    saving.value = false
  }
  return undefined
}

const toggleEnabled = async (checked: boolean) => {
  enabled.value = checked
  try {
    await window.api.setSkillEnabled(props.skillName, checked)
    eventBus.emit('skillsChanged')
  } catch (error) {
    logger.error('Failed to toggle skill', { error: error })
    enabled.value = !checked
    message.error(t('skills.toggleError'))
  }
}

const exportSkill = async () => {
  exporting.value = true
  try {
    const result = await window.api.exportSkillZip(props.skillName)
    if (result.success) message.success(t('skills.exportSuccess', { name: props.skillName }))
    else if (result.error !== 'cancelled') message.error(t('skills.exportError'))
  } catch (error) {
    logger.error('Failed to export skill', { error: error })
    message.error(t('skills.exportError'))
  } finally {
    exporting.value = false
  }
}

const confirmDelete = () => {
  Modal.confirm({
    title: t('skills.deleteConfirmTitle'),
    content: t('skills.deleteConfirmContent', { name: props.skillName }),
    okText: t('common.delete'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    onOk: async () => {
      try {
        await window.api.deleteSkill(props.skillName)
        message.success(t('skills.deleteSuccess'))
        eventBus.emit('skillsChanged')
        closeTab()
      } catch (error) {
        logger.error('Failed to delete skill', { error: error })
        message.error(t('skills.deleteError'))
      }
    }
  })
}

onMounted(load)
</script>

<style scoped lang="less">
@import '../../../assets/item-panel.less';

.skill-content-input {
  font-family: Menlo, Monaco, Consolas, monospace;
  font-size: var(--font-size-sm);
}
</style>
