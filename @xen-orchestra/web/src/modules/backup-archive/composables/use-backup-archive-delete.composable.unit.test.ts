import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import { useXoBackupArchiveDeleteJob } from '@/modules/backup-archive/jobs/xo-backup-archive-delete.job.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import {
  confirmModalOpening,
  createConfirmedAction,
  createDetachedJobRun,
  itAsksToTypeToConfirm,
  itOpensSingleModal,
  itUnselectsOnSuccess,
  type SelectionJobCase,
} from '@/test/detached-selection-job.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockRouteQuery, routeQueryMock } from '@/test/mock-route-query.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { type MaybeRefOrGetter, toValue } from 'vue'

const deleteJob = createJobStub(useXoBackupArchiveDeleteJob)
const detachedRun = createDetachedJobRun(deleteJob.run)

mockRouteQuery()

mockOverlay()

mockXoVmCollection()

mockXoCollections('pool')

beforeEach(() => {
  vi.restoreAllMocks()
  overlayMock.reset()
  deleteJob.reset()
  routeQueryMock.reset()
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
})

const vmBackupArchive = createVmBackupArchive()
const configBackupArchive = createConfigBackupArchive()

const deleteAction = createConfirmedAction({
  // Handed a plain list, see `itemsChange` below
  use: (backupArchives: MaybeRefOrGetter<FrontXoBackupArchive[]>) => useBackupArchiveDelete(toValue(backupArchives)),
  start: result => result.deleteBackupArchives(),
  detachedRun,
})

const deleteCase: SelectionJobCase<FrontXoBackupArchive> = {
  wording: { item: 'backup archive', items: 'backup archives', done: 'deleted', doing: 'deleting' },
  items: [vmBackupArchive, configBackupArchive],
  detachedRun,
  confirm: deleteAction.confirm,
  errorMessage: 'No such backup archive',
}

describe('deleteBackupArchives', () => {
  itOpensSingleModal(
    'opens the delete modal named after the backup archive for a single backup archive',
    deleteAction,
    vmBackupArchive,
    [
      confirmModalOpening({
        accent: 'danger',
        subject: `Archived VM ${formatDateTime(vmBackupArchive.timestamp)}`,
        description: t('modal:backup-archive-delete-message', { n: 1 }),
        confirmLabel: t('action:delete-n-archives', { n: 1 }),
      }),
    ]
  )

  itAsksToTypeToConfirm(
    'asks to type the number of backup archives to confirm for several backup archives',
    deleteAction,
    [vmBackupArchive, configBackupArchive],
    {
      title: t('modal:backup-archive-delete-title', { n: 2 }),
      description: t('modal:backup-archive-delete-message', { n: 2 }),
      confirmationText: t('n-archives', { n: 2 }),
      confirmLabel: t('action:delete-n-archives', { n: 2 }),
    }
  )
})

describe('on confirm', () => {
  itUnselectsOnSuccess(
    deleteCase,
    // `deleteAction` hands the composable a plain list
    { itemsChange: false }
  )
})
