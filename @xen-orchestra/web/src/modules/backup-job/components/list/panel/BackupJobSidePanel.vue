<template>
  <VtsSidePanel :has-selection="!!backupJob" @close="emit('close')">
    <template v-if="backupJob" #actions>
      <BackupJobChangeStateButton :backup-job />
      <BackupJobEditButton :backup-job />
    </template>
    <template v-if="backupJob" #more-actions>
      <BackupJobMoreActions :backup-job />
    </template>

    <template v-if="backupJob" #default>
      <UiAlert v-if="schedules.length > 1" accent="warning">
        {{ t('multiple-schedules') }}
        <template #description>{{ t('multiple-schedules-advice') }}</template>
      </UiAlert>
      <BackupJobInfosCard :backup-job :schedules />
      <BackupJobSchedulesCard v-if="schedules.length > 0" :schedules />
      <BackupJobLogsCard v-if="lastBackupLogs.length > 0" :backup-logs="lastBackupLogs" />
      <BackupJobBackedUpVmsCard v-if="backupJob.type === 'backup'" :backed-up-vms="backupJob.vms" />
      <BackupJobTargetsCard
        :storage-repository-targets
        :backup-repository-targets
        :storage-repository-expression
        :backup-repository-expression
      />
      <BackupJobSettingsCard :backup-job />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import BackupJobMoreActions from '@/modules/backup-job/components/actions/BackupJobMoreActions.vue'
import BackupJobChangeStateButton from '@/modules/backup-job/components/actions/change-state/BackupJobChangeStateButton.vue'
import BackupJobEditButton from '@/modules/backup-job/components/actions/edit/BackupJobEditButton.vue'
import BackupJobBackedUpVmsCard from '@/modules/backup-job/components/list/panel/cards/BackupJobBackedUpVmsCard.vue'
import BackupJobInfosCard from '@/modules/backup-job/components/list/panel/cards/BackupJobInfosCard.vue'
import BackupJobLogsCard from '@/modules/backup-job/components/list/panel/cards/BackupJobLogsCard.vue'
import BackupJobSchedulesCard from '@/modules/backup-job/components/list/panel/cards/BackupJobSchedulesCard.vue'
import BackupJobSettingsCard from '@/modules/backup-job/components/list/panel/cards/BackupJobSettingsCard.vue'
import BackupJobTargetsCard from '@/modules/backup-job/components/list/panel/cards/BackupJobTargetsCard.vue'
import { useXoBackupJobTargets } from '@/modules/backup-job/composables/use-xo-backup-job-targets.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { BACKUP_JOB_LAST_RUNS_COUNT } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useXoBackupLogCollection } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { useXoScheduleCollection } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{
  backupJob?: FrontAnyXoBackupJob
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()

const { schedulesByJobId } = useXoScheduleCollection()

const { getLastNBackupLogsByJobId } = useXoBackupLogCollection()

const schedules = computed(() => (backupJob !== undefined ? (schedulesByJobId.value.get(backupJob.id) ?? []) : []))

const lastBackupLogs = computed(() =>
  backupJob !== undefined ? getLastNBackupLogsByJobId(backupJob.id, BACKUP_JOB_LAST_RUNS_COUNT) : []
)

const { backupRepositoryTargets, storageRepositoryTargets, backupRepositoryExpression, storageRepositoryExpression } =
  useXoBackupJobTargets(() => backupJob)
</script>
