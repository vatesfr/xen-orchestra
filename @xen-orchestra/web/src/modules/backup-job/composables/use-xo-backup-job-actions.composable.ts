import { useBackupJobDelete } from '@/modules/backup-job/composables/use-backup-job-delete.composable.ts'
import { useEditBackupJob } from '@/modules/backup-job/composables/use-edit-backup-job.composable.ts'
import { useXoBackupJobChangeStateJob } from '@/modules/backup-job/jobs/xo-backup-job-change-state.job.ts'
import { useXoBackupJobDuplicateJob } from '@/modules/backup-job/jobs/xo-backup-job-duplicate.job.ts'
import { useXoBackupJobRunJob } from '@/modules/backup-job/jobs/xo-backup-job-run.job.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { isBackupJobEnabled } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useXoScheduleCollection } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoBackupJobActions(rawBackupJob: MaybeRefOrGetter<FrontAnyXoBackupJob>) {
  const backupJob = toComputed(rawBackupJob)

  const { t } = useI18n()

  const { schedulesByJobId } = useXoScheduleCollection()

  const isEnabled = computed(() => isBackupJobEnabled(schedulesByJobId.value.get(backupJob.value.id) ?? []))

  const {
    run: changeBackupJobsState,
    canRun: canChangeBackupJobsState,
    isRunning: isChangingBackupJobsState,
    errorMessage: changeBackupJobsStateErrorMessage,
    isRestricted: isChangeBackupJobsStateRestricted,
  } = useXoBackupJobChangeStateJob(
    () => [backupJob.value],
    () => !isEnabled.value
  )

  const {
    run: runBackupJobs,
    canRun: canRunBackupJobs,
    isRunning: isRunningBackupJobs,
    errorMessage: runBackupJobsErrorMessage,
    isRestricted: isRunBackupJobsRestricted,
  } = useXoBackupJobRunJob(() => [backupJob.value])

  const {
    run: duplicateBackupJobs,
    canRun: canDuplicateBackupJobs,
    isRunning: isDuplicatingBackupJobs,
    errorMessage: duplicateBackupJobsErrorMessage,
    isRestricted: isDuplicateBackupJobsRestricted,
  } = useXoBackupJobDuplicateJob(() => [backupJob.value])

  const {
    deleteBackupJobs,
    canDeleteBackupJobs,
    isDeletingBackupJobs,
    deleteBackupJobsErrorMessage,
    isDeleteBackupJobsRestricted,
  } = useBackupJobDelete(() => [backupJob.value])

  const { editBackupJob, canEditBackupJob, isEditingBackupJob, editBackupJobErrorMessage, isEditBackupJobRestricted } =
    useEditBackupJob(backupJob)

  const editAction = computed(
    (): LeafActionItem => ({
      label: t('action:edit'),
      icon: 'action:edit',
      onClick: () => editBackupJob(),
      disabled: !canEditBackupJob.value,
      busy: isEditingBackupJob.value,
      hint: editBackupJobErrorMessage.value,
      restricted: isEditBackupJobRestricted.value,
    })
  )

  const changeStateAction = computed(
    (): LeafActionItem => ({
      label: isEnabled.value ? t('action:disable') : t('action:enable'),
      icon: isEnabled.value ? 'action:disable' : 'status:success-circle',
      onClick: () => changeBackupJobsState(),
      disabled: !canChangeBackupJobsState.value,
      busy: isChangingBackupJobsState.value,
      hint: changeBackupJobsStateErrorMessage.value,
      restricted: isChangeBackupJobsStateRestricted.value,
    })
  )

  const manualRunAction = computed(
    (): LeafActionItem => ({
      label: t('action:manual-run'),
      icon: 'fa:play',
      onClick: () => runBackupJobs(),
      disabled: !canRunBackupJobs.value,
      busy: isRunningBackupJobs.value,
      hint: runBackupJobsErrorMessage.value,
      restricted: isRunBackupJobsRestricted.value,
    })
  )

  const duplicateAction = computed(
    (): LeafActionItem => ({
      label: t('action:duplicate'),
      icon: 'action:duplicate',
      onClick: () => duplicateBackupJobs(),
      disabled: !canDuplicateBackupJobs.value,
      busy: isDuplicatingBackupJobs.value,
      hint: duplicateBackupJobsErrorMessage.value,
      restricted: isDuplicateBackupJobsRestricted.value,
    })
  )

  const deleteAction = computed(
    (): LeafActionItem => ({
      label: t('action:delete'),
      icon: 'action:delete',
      accent: 'danger',
      separator: true,
      onClick: () => deleteBackupJobs(),
      disabled: !canDeleteBackupJobs.value,
      busy: isDeletingBackupJobs.value,
      hint: deleteBackupJobsErrorMessage.value,
      restricted: isDeleteBackupJobsRestricted.value,
    })
  )

  const moreActions = computed(() => [manualRunAction.value, duplicateAction.value, deleteAction.value])

  return { isEnabled, editAction, changeStateAction, manualRunAction, duplicateAction, deleteAction, moreActions }
}
