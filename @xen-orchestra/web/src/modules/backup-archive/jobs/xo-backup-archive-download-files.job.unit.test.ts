import {
  useXoBackupArchiveDownloadFilesJob,
  type VmBackupArchiveDownloadFilesPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-download-files.job.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { downloadFile } from '@core/utils/download-file.utils.ts'

const download = mockedExport(downloadFile)

const DOWNLOAD_URL = 'backup-archives/archive-1/files.zip'

const backupArchive = createVmBackupArchive()

function mountDownloadFilesJob({
  archive,
  payload,
}: {
  archive: FrontXoVmBackupArchive | undefined
  payload: VmBackupArchiveDownloadFilesPayload | undefined
}) {
  return mountComposable(() => useXoBackupArchiveDownloadFilesJob(() => archive, () => payload)).wrapper.vm
}

describe('run', () => {
  it('downloads the files from the URL of the payload, under the name given by the server', async () => {
    download.mockImplementation(() => {})

    await mountDownloadFilesJob({ archive: backupArchive, payload: { url: DOWNLOAD_URL } }).run()

    expect(download.mock.calls).toEqual([[DOWNLOAD_URL, '']])
  })
})

describe('validate', () => {
  it('can run with a backup archive and a payload', () => {
    expect(mountDownloadFilesJob({ archive: backupArchive, payload: { url: DOWNLOAD_URL } }).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without backup archive',
      mountJob: () => mountDownloadFilesJob({ archive: undefined, payload: { url: DOWNLOAD_URL } }),
      errorMessage: t('job:backup-archive-download-files:missing-backup-archive'),
    },
    {
      name: 'cannot run without payload',
      mountJob: () => mountDownloadFilesJob({ archive: backupArchive, payload: undefined }),
      errorMessage: t('job:arg:missing-payload'),
    },
  ])
})

describe('isRestricted', () => {
  it('is not set for a user allowed to mount the backup archive', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'backup-archive', action: 'mount' })])

    const job = mountDownloadFilesJob({ archive: backupArchive, payload: { url: DOWNLOAD_URL } })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without the privilege to mount the backup archive', () => {
    currentUserMock.logInUser()

    const job = mountDownloadFilesJob({ archive: backupArchive, payload: { url: DOWNLOAD_URL } })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
