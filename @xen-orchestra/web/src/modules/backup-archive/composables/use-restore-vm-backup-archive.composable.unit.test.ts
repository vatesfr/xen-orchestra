import { useRestoreVmBackupArchive } from '@/modules/backup-archive/composables/use-restore-vm-backup-archive.composable.ts'
import type { RestoreVmBackupArchiveConfirmPayload } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-form.ts'
import { useXoBackupArchiveAttachDiskJob } from '@/modules/backup-archive/jobs/xo-backup-archive-attach-disk.job.ts'
import { useXoBackupArchiveDownloadFilesJob } from '@/modules/backup-archive/jobs/xo-backup-archive-download-files.job.ts'
import { useXoBackupArchiveRestoreVmJob } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-vm.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { Ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (confirmPayload: RestoreVmBackupArchiveConfirmPayload) => unknown
    onCancel: true
  }
}

const restoreVmJob = createJobStub(useXoBackupArchiveRestoreVmJob)

const attachDiskJob = createJobStub(useXoBackupArchiveAttachDiskJob)

const downloadFilesJob = createJobStub(useXoBackupArchiveDownloadFilesJob)

mockOverlay()

const CONFIRM_PAYLOADS: RestoreVmBackupArchiveConfirmPayload[] = [
  {
    restoreType: 'restore-vm',
    payload: { body: { srId: 'sr-1' as FrontXoSr['id'], newMacAddresses: false }, startVm: true },
  },
  {
    restoreType: 'attach-disk',
    payload: { diskId: 'disk-1', hostId: 'host-1' as FrontXoHost['id'], vmId: 'vm-2' as FrontXoVm['id'], userdevice: '2' },
  },
  {
    restoreType: 'download-files',
    payload: { url: 'backup-archives/archive-1/files.zip' },
  },
]

const JOBS = {
  'restore-vm': restoreVmJob,
  'attach-disk': attachDiskJob,
  'download-files': downloadFilesJob,
}

beforeEach(() => {
  restoreVmJob.reset()
  attachDiskJob.reset()
  downloadFilesJob.reset()
  overlayMock.reset()
})

function mountRestore() {
  return mountComposable(() => useRestoreVmBackupArchive(createVmBackupArchive())).wrapper.vm
}

// The payload the job was given when the composable used it, read when the job runs
function getJobPayload(job: typeof restoreVmJob) {
  return (job.use.mock.calls[0] as [unknown, Ref<unknown>])[1].value
}

it('opens the restore drawer', () => {
  mountRestore().restoreVmBackupArchive()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledOnce()
})

describe.each(CONFIRM_PAYLOADS)('on confirm of the restore type $restoreType', confirmPayload => {
  it('runs its job only, with the payload of the drawer, without waiting for it', () => {
    mountRestore()

    overlayMock.getOverlay<OverlayOptions>().events.onConfirm(confirmPayload)

    for (const [restoreType, job] of Object.entries(JOBS)) {
      if (restoreType === confirmPayload.restoreType) {
        expect(job.run).toHaveBeenCalledExactlyOnceWith({ detached: true })
        expect(getJobPayload(job)).toEqual(confirmPayload.payload)
      } else {
        expect(job.run).not.toHaveBeenCalled()
      }
    }
  })
})

describe('isRestoreVmBackupArchiveRestricted', () => {
  it('is set when every restore job is restricted', () => {
    Object.values(JOBS).forEach(job => job.setState({ isRestricted: true }))

    expect(mountRestore().isRestoreVmBackupArchiveRestricted).toBe(true)
  })

  it.each(Object.keys(JOBS) as (keyof typeof JOBS)[])('is not set when the job of %s is not restricted', restoreType => {
    Object.entries(JOBS).forEach(([type, job]) => job.setState({ isRestricted: type !== restoreType }))

    expect(mountRestore().isRestoreVmBackupArchiveRestricted).toBe(false)
  })
})
