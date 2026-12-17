<template>
  <VtsActionButton
    :hint="changeStateAction.hint"
    variant="tertiary"
    accent="brand"
    :icon="changeStateAction.icon"
    :disabled="changeStateAction.disabled"
    :busy="changeStateAction.busy"
    :restricted="changeStateAction.restricted"
    :reserved-labels="[t('action:enable'), t('action:disable')]"
    @click="changeStateAction.onClick()"
  >
    {{ changeStateAction.label }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoBackupJobActions } from '@/modules/backup-job/composables/use-xo-backup-job-actions.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{
  backupJob: FrontAnyXoBackupJob
}>()

const { t } = useI18n()

const { changeStateAction } = useXoBackupJobActions(() => backupJob)
</script>
