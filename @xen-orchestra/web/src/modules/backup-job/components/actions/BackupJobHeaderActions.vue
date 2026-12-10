<template>
  <VtsHeadBarActions v-slot="{ isInline }" :actions="quickActions">
    <BackupJobChangeStateButton v-if="isInline['change-state']" :backup-job />
    <BackupJobEditButton v-if="isInline.edit" :backup-job />
    <BackupJobManualRunButton v-if="isInline['manual-run']" :backup-job />
    <VtsActionsMenu :label="t('more-actions')" size="medium" no-section-title>
      <BackupJobMoreActions :backup-job :exclude="isInline" />
    </VtsActionsMenu>
  </VtsHeadBarActions>
</template>

<script lang="ts" setup>
import BackupJobMoreActions, {
  type BackupJobQuickAction,
} from '@/modules/backup-job/components/actions/BackupJobMoreActions.vue'
import BackupJobChangeStateButton from '@/modules/backup-job/components/actions/change-state/BackupJobChangeStateButton.vue'
import BackupJobEditButton from '@/modules/backup-job/components/actions/edit/BackupJobEditButton.vue'
import BackupJobManualRunButton from '@/modules/backup-job/components/actions/manual-run/BackupJobManualRunButton.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsHeadBarActions from '@core/components/head-bar/VtsHeadBarActions.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{
  backupJob: FrontAnyXoBackupJob
}>()

const { t } = useI18n()

const quickActions: BackupJobQuickAction[] = ['change-state', 'edit', 'manual-run']
</script>
