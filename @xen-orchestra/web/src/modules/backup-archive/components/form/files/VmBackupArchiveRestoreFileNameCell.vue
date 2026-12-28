<template>
  <div class="vm-backup-archive-restore-file-name-cell">
    <UiButton
      v-if="row.isDirectory"
      variant="tertiary"
      accent="brand"
      size="small"
      left-icon="fa:folder-closed"
      @click="emit('open')"
    >
      {{ row.name }}
    </UiButton>
    <template v-else>
      <VtsIcon name="fa:file" size="medium" />
      <span>{{ row.name }}</span>
    </template>
    <UiTag v-if="state.inherited" accent="muted" variant="secondary">{{ t('with-folder') }}</UiTag>
    <UiTag v-else-if="state.partial" accent="muted" variant="secondary">
      {{ t('n-selected-inside', { n: state.insideCount }) }}
    </UiTag>
  </div>
</template>

<script lang="ts" setup>
import type {
  BackupArchiveFileRow,
  BackupArchiveFileRowState,
} from '@/modules/backup-archive/composables/use-backup-archive-files-selection.composable.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  row: BackupArchiveFileRow
  state: BackupArchiveFileRowState
}>()

const emit = defineEmits<{
  open: []
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-file-name-cell {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
</style>
