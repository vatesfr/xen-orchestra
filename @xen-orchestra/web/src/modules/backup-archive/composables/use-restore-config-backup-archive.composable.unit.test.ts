import { useRestoreConfigBackupArchive } from '@/modules/backup-archive/composables/use-restore-config-backup-archive.composable.ts'
import { useXoBackupArchiveRestoreXoConfigJob } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-xo-config.job.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createJobResult } from '@/test/create-job-result.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { formatDateTime } from '@core/utils/time.util.ts'

type OverlayEvents = Record<string, ((...args: unknown[]) => unknown) | true>

const useXoBackupArchiveRestoreXoConfigJobMock = mockedExport(useXoBackupArchiveRestoreXoConfigJob)

const runMock = vi.fn()

mockOverlay()

const backupArchive = createConfigBackupArchive()

function getModal() {
  return overlayMock.getOverlay<{ events: OverlayEvents }>()
}

beforeEach(() => {
  runMock.mockReset()
  overlayMock.reset()

  useXoBackupArchiveRestoreXoConfigJobMock.mockReturnValue(createJobResult(runMock))
})

function mountRestore() {
  return mountComposable(() => useRestoreConfigBackupArchive(backupArchive)).wrapper.vm
}

it('opens the restore modal with the date of the backup archive', () => {
  mountRestore().restoreConfigBackupArchive()

  expect(getModal().open).toHaveBeenCalledWith({ props: { date: formatDateTime(backupArchive.timestamp) } })
})

it('runs the restore once the modal is confirmed, without waiting for it', () => {
  mountRestore()
  const { events } = getModal()

  if (events.onConfirm === true) {
    throw new Error('The modal confirmation is not handled')
  }

  events.onConfirm()

  expect(runMock).toHaveBeenCalledWith({ detached: true })
})
