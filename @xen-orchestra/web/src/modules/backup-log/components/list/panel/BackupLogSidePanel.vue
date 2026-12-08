<template>
  <VtsSidePanel :has-selection="!!backupLog" @close="emit('close')">
    <template v-if="backupLog">
      <BackupLogInfosCard :backup-log />
      <BackupLogSizeAndSpeedCard :backup-log />
      <BackupJobSchedulesCard v-if="schedules.length > 0" :schedules />
      <TaskInfosCard v-if="infos.infos !== undefined && infos.infos.length > 0" :task="infos" />
      <TaskWarningsCard v-if="warnings.warnings.length > 0" :task="warnings" />
      <TaskErrorsCard v-if="error.result !== undefined" :task="error" />
      <BackupLogBackedUpVmsCard v-if="job?.type === 'backup'" :backup-log />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import BackupJobSchedulesCard from '@/modules/backup-job/components/list/panel/cards/BackupJobSchedulesCard.vue'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import BackupLogBackedUpVmsCard from '@/modules/backup-log/components/list/panel/cards/BackupLogBackedUpVmsCard.vue'
import BackupLogInfosCard from '@/modules/backup-log/components/list/panel/cards/BackupLogInfosCard.vue'
import BackupLogSizeAndSpeedCard from '@/modules/backup-log/components/list/panel/cards/BackupLogSizeAndSpeedCard.vue'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { getBackupLogError } from '@/modules/backup-log/utils/xo-backup-log.util.ts'
import {
  type FrontXoSchedule,
  useXoScheduleCollection,
} from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import TaskErrorsCard from '@/modules/task/components/list/panel/cards/TaskErrorsCard.vue'
import TaskInfosCard from '@/modules/task/components/list/panel/cards/TaskInfosCard.vue'
import TaskWarningsCard from '@/modules/task/components/list/panel/cards/TaskWarningsCard.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupLog } = defineProps<{
  backupLog?: FrontXoBackupLog
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()

const { useGetBackupJobById } = useXoBackupJobCollection()

const { useGetScheduleById } = useXoScheduleCollection()

const job = useGetBackupJobById(() => backupLog?.jobId)

const schedule = useGetScheduleById(() => backupLog?.scheduleId as FrontXoSchedule['id'] | undefined)

const schedules = computed(() => (schedule.value !== undefined ? [schedule.value] : []))

const infos = computed(() => ({ infos: backupLog?.infos }))

const runError = computed(() => (backupLog !== undefined ? getBackupLogError(backupLog) : undefined))

const warnings = computed(() => {
  const logWarnings = (backupLog?.warnings as FrontXoTask['warnings']) ?? []

  if (backupLog?.status !== 'skipped' || runError.value?.message === undefined) {
    return { warnings: logWarnings }
  }

  return { warnings: [...logWarnings, { message: String(runError.value.message), data: runError.value }] }
})

const error = computed(() => {
  switch (backupLog?.status) {
    case 'failure':
      return { result: runError.value ?? { message: t('unknown-error') } }
    case 'interrupted':
      return { result: runError.value ?? { message: t('run-interrupted') } }
    default:
      return { result: undefined }
  }
})
</script>
