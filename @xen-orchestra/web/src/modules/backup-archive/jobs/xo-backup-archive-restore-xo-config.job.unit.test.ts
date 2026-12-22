import { useXoBackupArchiveRestoreXoConfigJob } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-xo-config.job.ts'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const backupArchive = createConfigBackupArchive({
  id: 'br-1/xo-config-backups/job-1/20250801T080832Z' as FrontXoConfigBackupArchive['id'],
})

beforeEach(() => {
  post.mockResolvedValue(undefined)
})

function mountRestoreXoConfigJob(archive: FrontXoConfigBackupArchive | undefined) {
  return mountComposable(() => useXoBackupArchiveRestoreXoConfigJob(() => archive)).wrapper.vm
}

describe('run', () => {
  it('restores the XO config of the backup archive and waits for the end of the restore', async () => {
    await mountRestoreXoConfigJob(backupArchive).run()

    expect(post.mock.calls).toEqual([
      [`backup-archives/${encodeURIComponent(backupArchive.id)}/actions/restore_xo_config?sync=true`],
    ])
  })
})

describe('validate', () => {
  it('can run with a backup archive', () => {
    expect(mountRestoreXoConfigJob(backupArchive).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without backup archive',
      mountJob: () => mountRestoreXoConfigJob(undefined),
      errorMessage: t('job:backup-archive-restore-xo-config:missing-backup-archive'),
    },
  ])
})

describe('isRestricted', () => {
  it('is not set for a user allowed to restore the XO config', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'backup-archive', action: 'restore:xo-config' })])

    const job = mountRestoreXoConfigJob(backupArchive)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without the privilege to restore the XO config', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'backup-archive', action: 'health-check' })])

    const job = mountRestoreXoConfigJob(backupArchive)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
