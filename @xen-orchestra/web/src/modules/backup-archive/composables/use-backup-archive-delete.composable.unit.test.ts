import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import { useXoBackupArchiveDeleteJob } from '@/modules/backup-archive/jobs/xo-backup-archive-delete.job.ts'
import type { useXoConfigBackupArchiveCollection } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { useXoPoolBackupArchiveCollection } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import type { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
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
import { mockModule } from '@/test/spy-on-module.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

const deleteJob = createJobStub(useXoBackupArchiveDeleteJob)
const detachedRun = createDetachedJobRun(deleteJob.run)

mockRouteQuery()

mockOverlay()

mockXoVmCollection()

mockXoCollections('pool')

const reloadPoolBackupArchives = vi.fn()
const reloadConfigBackupArchives = vi.fn()

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    backupRepositories: computed(() => []),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

mockModule(import('@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'), () => ({
  useXoPoolBackupArchiveCollection: (() => ({
    reloadPoolBackupArchives,
  })) as unknown as typeof useXoPoolBackupArchiveCollection,
}))

mockModule(import('@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'), () => ({
  useXoConfigBackupArchiveCollection: (() => ({
    reloadConfigBackupArchives,
  })) as unknown as typeof useXoConfigBackupArchiveCollection,
}))

beforeEach(() => {
  reloadPoolBackupArchives.mockReset()
  reloadConfigBackupArchives.mockReset()
  vi.restoreAllMocks()
  overlayMock.reset()
  deleteJob.reset()
  routeQueryMock.reset()
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
})

const vmBackupArchive = createVmBackupArchive()
const configBackupArchive = createConfigBackupArchive()
const poolBackupArchive = createPoolBackupArchive()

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

describe('once deleted', () => {
  it('reloads the pool metadata and XO config archives deleted, which send no event', async () => {
    detachedRun.mockSuccess([
      { status: 'fulfilled', value: undefined },
      { status: 'fulfilled', value: undefined },
    ])

    await deleteAction.confirm([poolBackupArchive, configBackupArchive])

    expect(reloadPoolBackupArchives).toHaveBeenCalledOnce()
    expect(reloadConfigBackupArchives).toHaveBeenCalledOnce()
  })

  it('reloads nothing for VM archives, removed by their events', async () => {
    detachedRun.mockSuccess([{ status: 'fulfilled', value: undefined }])

    await deleteAction.confirm([vmBackupArchive])

    expect(reloadPoolBackupArchives).not.toHaveBeenCalled()
    expect(reloadConfigBackupArchives).not.toHaveBeenCalled()
  })
})
