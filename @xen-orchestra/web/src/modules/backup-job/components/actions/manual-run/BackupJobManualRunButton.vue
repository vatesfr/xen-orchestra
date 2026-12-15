<template>
  <VtsActionButton
    :hint="manualRunAction.hint"
    variant="tertiary"
    accent="brand"
    :icon="manualRunAction.icon"
    :disabled="manualRunAction.disabled"
    :busy="manualRunAction.busy"
    :restricted="manualRunAction.restricted"
    @click="manualRunAction.onClick()"
  >
    {{ manualRunAction.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoBackupJobActions } from '@/modules/backup-job/composables/use-xo-backup-job-actions.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const { backupJob } = defineProps<{
  backupJob: FrontAnyXoBackupJob
}>()

const { manualRunAction } = useXoBackupJobActions(() => backupJob)
</script>
