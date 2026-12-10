<template>
  <VtsActionButton
    :hint="changeStateAction.hint"
    variant="tertiary"
    accent="brand"
    :icon="changeStateAction.icon"
    :disabled="changeStateAction.disabled"
    :busy="changeStateAction.busy"
    @click="changeStateAction.onClick()"
  >
    {{ changeStateAction.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoBackupJobActions } from '@/modules/backup-job/composables/use-xo-backup-job-actions.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const { backupJob } = defineProps<{
  backupJob: FrontAnyXoBackupJob
}>()

const { changeStateAction } = useXoBackupJobActions(() => backupJob)
</script>
