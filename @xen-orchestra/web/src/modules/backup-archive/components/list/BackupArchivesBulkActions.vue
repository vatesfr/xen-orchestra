<template>
  <VtsTableBulkActions :actions="bulkActions" />
</template>

<script lang="ts" setup>
import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsTableBulkActions from '@core/components/table/VtsTableBulkActions.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchives } = defineProps<{
  backupArchives: FrontXoBackupArchive[]
}>()

const { t } = useI18n()

const {
  deleteBackupArchives,
  canDeleteBackupArchives,
  isDeletingBackupArchives,
  deleteBackupArchivesErrorMessage,
  isDeleteBackupArchivesRestricted,
} = useBackupArchiveDelete(() => backupArchives)

const isSelectionEmpty = computed(() => backupArchives.length === 0)

const bulkActions = computed<ActionItem[]>(() => [
  {
    label: t('action:delete'),
    icon: 'action:delete',
    onClick: () => deleteBackupArchives(),
    disabled: !canDeleteBackupArchives.value,
    busy: isDeletingBackupArchives.value,
    hint: isSelectionEmpty.value ? t('no-backup-archive-selected') : deleteBackupArchivesErrorMessage.value,
    restricted: isDeleteBackupArchivesRestricted.value,
    accent: 'danger',
  },
])
</script>
