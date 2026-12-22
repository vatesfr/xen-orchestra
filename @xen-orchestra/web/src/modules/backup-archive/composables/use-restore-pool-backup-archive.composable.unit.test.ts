import { useRestorePoolBackupArchive } from '@/modules/backup-archive/composables/use-restore-pool-backup-archive.composable.ts'
import {
  type BackupArchiveRestorePoolMetadataPayload,
  useXoBackupArchiveRestorePoolMetadataJob,
} from '@/modules/backup-archive/jobs/xo-backup-archive-restore-pool-metadata.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createJobResult } from '@/test/create-job-result.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { Ref } from 'vue'

type OverlayEvents = Record<string, ((...args: unknown[]) => unknown) | true>

const useXoBackupArchiveRestorePoolMetadataJobMock = mockedExport(useXoBackupArchiveRestorePoolMetadataJob)

const runMock = vi.fn()

mockOverlay()

const POOL_ID = 'pool-1' as FrontXoPool['id']

const backupArchive = createPoolBackupArchive()

// Each `run()` records the payload the job was given at that moment
let runPayloads: (BackupArchiveRestorePoolMetadataPayload | undefined)[]

function getDrawer() {
  const overlay = overlayMock.getOverlays<{ events: OverlayEvents }>().find(overlay => 'onConfirm' in overlay.events)

  if (overlay === undefined) {
    throw new Error('No overlay handles "onConfirm"')
  }

  return overlay
}

beforeEach(() => {
  runMock.mockReset()
  overlayMock.reset()

  runPayloads = []

  useXoBackupArchiveRestorePoolMetadataJobMock.mockImplementation(
    (_backupArchive: unknown, payload: Ref<BackupArchiveRestorePoolMetadataPayload | undefined>) => {
      runMock.mockImplementation(() => {
        runPayloads.push(payload.value)
      })

      return createJobResult(runMock)
    }
  )
})

function mountRestore() {
  return mountComposable(() => useRestorePoolBackupArchive(backupArchive)).wrapper.vm
}

it('opens the restore drawer of the backup archive', () => {
  mountRestore().restorePoolBackupArchive()

  expect(getDrawer().open).toHaveBeenCalledExactlyOnceWith({ props: { backupArchive } })
})

it('restores on the pool chosen in the drawer, without waiting for it', () => {
  mountRestore()
  const { events } = getDrawer()

  if (events.onConfirm === true) {
    throw new Error('The drawer confirmation is not handled')
  }

  events.onConfirm(POOL_ID)

  expect(runMock).toHaveBeenCalledWith({ detached: true })
  expect(runPayloads).toEqual([{ poolId: POOL_ID }])
})
