<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    icon="fa:satellite"
    :hint="restorePoolBackupArchiveErrorMessage"
    :disabled="!canRestorePoolBackupArchive"
    :busy="isRestoringPoolBackupArchive"
    :restricted="isRestorePoolBackupArchiveRestricted"
    @click="restorePoolBackupArchive()"
  >
    {{ t('action:restore') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useRestorePoolBackupArchive } from '@/modules/backup-archive/composables/use-restore-pool-backup-archive.composable.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoPoolBackupArchive
}>()

const { t } = useI18n()

const {
  restorePoolBackupArchive,
  canRestorePoolBackupArchive,
  isRestoringPoolBackupArchive,
  restorePoolBackupArchiveErrorMessage,
  isRestorePoolBackupArchiveRestricted,
} = useRestorePoolBackupArchive(() => backupArchive)
</script>
