import { useXoBackupJobDeleteJob } from '@/modules/backup-job/jobs/xo-backup-job-delete.job.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { useRedirectAfterDelete } from '@core/composables/redirect-after-delete.composable.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

export function useBackupJobDelete(rawBackupJobs: MaybeRefOrGetter<FrontAnyXoBackupJob[]>) {
  const backupJobs = toComputed(rawBackupJobs)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const route = useRoute<'/admin/backup-job/[id]'>()

  const { redirectIfOnObjectPage } = useRedirectAfterDelete({
    isOnObjectPage: () => backupJobs.value.some(backupJob => backupJob.id === route.params.id),
    redirectTo: { name: '/admin/backup-and-replication/jobs' },
  })

  const {
    run,
    canRun: canDeleteBackupJobs,
    isRunning: isDeletingBackupJobs,
    errorMessage: deleteBackupJobsErrorMessage,
    isRestricted: isDeleteBackupJobsRestricted,
  } = useXoBackupJobDeleteJob(backupJobs)

  function runDelete() {
    const backupJobIds = backupJobs.value.map(backupJob => backupJob.id)

    run({
      detached: true,
      onSuccess: async results => {
        unselectIfDeleted(backupJobIds, results)

        await redirectIfOnObjectPage(results)
      },
    })
  }

  const { open: openDeleteModal } = useDeleteModal()

  const { open: openTypeToConfirmModal } = useTypeToConfirmModal()

  function deleteBackupJobs() {
    const count = backupJobs.value.length

    if (count === 1) {
      return openDeleteModal({
        props: {
          accent: 'danger',
          subject: backupJobs.value[0].name ?? t('untitled'),
          description: t('modal:backup-job-delete-message', { n: 1 }),
          confirmLabel: t('action:delete-n-jobs', { n: 1 }),
        },
        events: {
          onConfirm: runDelete,
        },
      })
    }

    return openTypeToConfirmModal({
      props: {
        accent: 'danger',
        icon: 'status:danger-picto',
        title: t('modal:backup-job-delete-title', { n: count }),
        description: t('modal:backup-job-delete-message', { n: count }),
        confirmationText: t('n-jobs', { n: count }),
        confirmLabel: t('action:delete-n-jobs', { n: count }),
      },
      events: {
        onConfirm: runDelete,
      },
    })
  }

  return {
    deleteBackupJobs,
    canDeleteBackupJobs,
    isDeletingBackupJobs,
    deleteBackupJobsErrorMessage,
    isDeleteBackupJobsRestricted,
  }
}
