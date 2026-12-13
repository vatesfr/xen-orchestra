<template>
  <VtsActionItems :actions />
</template>

<script lang="ts" setup>
import { useXoBackupJobActions } from '@/modules/backup-job/composables/use-xo-backup-job-actions.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import { computed } from 'vue'

export type BackupJobQuickAction = 'change-state' | 'edit' | 'manual-run'

const { backupJob, exclude = { 'change-state': true, edit: true } } = defineProps<{
  backupJob: FrontAnyXoBackupJob
  exclude?: Partial<Record<BackupJobQuickAction, boolean>>
}>()

const { changeStateAction, editAction, manualRunAction, duplicateAction, deleteAction } = useXoBackupJobActions(
  () => backupJob
)

const actions = computed(() => [
  ...(exclude['change-state'] ? [] : [changeStateAction.value]),
  ...(exclude.edit ? [] : [editAction.value]),
  ...(exclude['manual-run'] ? [] : [manualRunAction.value]),
  duplicateAction.value,
  deleteAction.value,
])
</script>
