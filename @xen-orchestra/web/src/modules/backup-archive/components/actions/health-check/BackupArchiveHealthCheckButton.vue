<template>
  <VtsActionButton
    :hint="healthCheckBackupArchiveErrorMessage"
    variant="tertiary"
    accent="brand"
    icon="action:health-check"
    :disabled="!canHealthCheckBackupArchive"
    :busy="isHealthCheckingBackupArchive"
    :restricted="isHealthCheckBackupArchiveRestricted"
    @click="healthCheckBackupArchive()"
  >
    {{ t('health-check') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useBackupArchiveHealthCheck } from '@/modules/backup-archive/composables/use-backup-archive-health-check.composable.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoBackupArchive
}>()

const { t } = useI18n()

const {
  healthCheckBackupArchive,
  canHealthCheckBackupArchive,
  isHealthCheckingBackupArchive,
  healthCheckBackupArchiveErrorMessage,
  isHealthCheckBackupArchiveRestricted,
} = useBackupArchiveHealthCheck(() => backupArchive)
</script>
