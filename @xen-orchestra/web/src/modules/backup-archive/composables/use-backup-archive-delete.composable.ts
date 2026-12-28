import { useXoBackupArchiveName } from '@/modules/backup-archive/composables/use-xo-backup-archive-name.composable.ts'
import { useXoBackupArchiveDeleteJob } from '@/modules/backup-archive/jobs/xo-backup-archive-delete.job.ts'
import { useXoConfigBackupArchiveCollection } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import { useXoPoolBackupArchiveCollection } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useBackupArchiveDelete(rawBackupArchives: MaybeRefOrGetter<FrontXoBackupArchive[]>) {
  const backupArchives = toComputed(rawBackupArchives)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const firstBackupArchiveName = useXoBackupArchiveName(() => backupArchives.value[0])

  const { backupRepositories } = useXoBackupRepositoryCollection()

  const backupRepositoryIds = computed(() => backupRepositories.value.map(backupRepository => backupRepository.id))

  const hasPoolBackupArchives = computed(() =>
    backupArchives.value.some(({ type }) => type === 'xo-pool-metadata-backup')
  )

  const hasConfigBackupArchives = computed(() => backupArchives.value.some(({ type }) => type === 'xo-config-backup'))

  const { reloadPoolBackupArchives } = useXoPoolBackupArchiveCollection(
    { isEnabled: hasPoolBackupArchives },
    backupRepositoryIds
  )

  const { reloadConfigBackupArchives } = useXoConfigBackupArchiveCollection(
    { isEnabled: hasConfigBackupArchives },
    backupRepositoryIds
  )

  const {
    run,
    canRun: canDeleteBackupArchives,
    isRunning: isDeletingBackupArchives,
    errorMessage: deleteBackupArchivesErrorMessage,
    isRestricted: isDeleteBackupArchivesRestricted,
  } = useXoBackupArchiveDeleteJob(backupArchives)

  function runDelete() {
    const backupArchiveIds = backupArchives.value.map(backupArchive => backupArchive.id)
    const shouldReloadPoolBackupArchives = hasPoolBackupArchives.value
    const shouldReloadConfigBackupArchives = hasConfigBackupArchives.value

    run({
      detached: true,
      onSuccess: results => {
        unselectIfDeleted(backupArchiveIds, results)

        if (shouldReloadPoolBackupArchives) {
          void reloadPoolBackupArchives()
        }

        if (shouldReloadConfigBackupArchives) {
          void reloadConfigBackupArchives()
        }
      },
    })
  }

  const { open: openDeleteModal } = useDeleteModal()

  const { open: openTypeToConfirmModal } = useTypeToConfirmModal()

  function deleteBackupArchives() {
    const count = backupArchives.value.length

    if (count === 1) {
      return openDeleteModal({
        props: {
          accent: 'danger',
          subject: firstBackupArchiveName.value,
          description: t('modal:backup-archive-delete-message', { n: 1 }),
          confirmLabel: t('action:delete-n-archives', { n: 1 }),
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
        title: t('modal:backup-archive-delete-title', { n: count }),
        description: t('modal:backup-archive-delete-message', { n: count }),
        confirmationText: t('n-archives', { n: count }),
        confirmLabel: t('action:delete-n-archives', { n: count }),
      },
      events: {
        onConfirm: runDelete,
      },
    })
  }

  return {
    deleteBackupArchives,
    canDeleteBackupArchives,
    isDeletingBackupArchives,
    deleteBackupArchivesErrorMessage,
    isDeleteBackupArchivesRestricted,
  }
}
