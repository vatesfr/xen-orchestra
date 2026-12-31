<template>
  <VtsDeleteButton
    :hint="deleteBackupArchivesErrorMessage"
    :disabled="!canDeleteBackupArchives"
    :busy="isDeletingBackupArchives"
    :restricted="isDeleteBackupArchivesRestricted"
    @click="deleteBackupArchives()"
  />
</template>

<script lang="ts" setup>
import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import VtsDeleteButton from '@core/components/delete-button/VtsDeleteButton.vue'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoBackupArchive
}>()

const {
  deleteBackupArchives,
  canDeleteBackupArchives,
  isDeletingBackupArchives,
  deleteBackupArchivesErrorMessage,
  isDeleteBackupArchivesRestricted,
} = useBackupArchiveDelete(() => [backupArchive])
</script>
