<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    icon="fa:satellite"
    :hint="restoreConfigBackupArchiveErrorMessage"
    :disabled="!canRestoreConfigBackupArchive"
    :busy="isRestoringConfigBackupArchive"
    :restricted="isRestoreConfigBackupArchiveRestricted"
    @click="restoreConfigBackupArchive()"
  >
    {{ t('action:restore') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useRestoreConfigBackupArchive } from '@/modules/backup-archive/composables/use-restore-config-backup-archive.composable.ts'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoConfigBackupArchive
}>()

const { t } = useI18n()

const {
  restoreConfigBackupArchive,
  canRestoreConfigBackupArchive,
  isRestoringConfigBackupArchive,
  restoreConfigBackupArchiveErrorMessage,
  isRestoreConfigBackupArchiveRestricted,
} = useRestoreConfigBackupArchive(() => backupArchive)
</script>
