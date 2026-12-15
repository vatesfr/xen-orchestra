import { useXoBackupArchiveHealthCheckJob } from '@/modules/backup-archive/jobs/xo-backup-archive-health-check.job.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itReportsEachResult } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const SR_ID = 'sr-1'

const firstBackupArchive = createVmBackupArchive({
  id: 'br-1/xo-vm-backups/vm-1/20250801T080832Z.json' as FrontXoVmBackupArchive['id'],
})

const secondBackupArchive = createVmBackupArchive({
  id: 'br-1/xo-vm-backups/vm-2/20250801T080832Z.json' as FrontXoVmBackupArchive['id'],
})

function healthCheckUrl(backupArchive: FrontXoVmBackupArchive) {
  return `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/health_check`
}

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(post)
})

function mountHealthCheckJob(backupArchives: FrontXoVmBackupArchive[]) {
  return mountComposable(() => useXoBackupArchiveHealthCheckJob(() => backupArchives, ref(SR_ID))).wrapper.vm
}

describe('run', () => {
  it('runs the health check of every backup archive on the SR, then waits for its task', async () => {
    await mountHealthCheckJob([firstBackupArchive, secondBackupArchive]).run()

    const urls = [healthCheckUrl(firstBackupArchive), healthCheckUrl(secondBackupArchive)]

    expect(post.mock.calls).toEqual(urls.map(url => [url, { srId: SR_ID }]))
    expect(monitorTask.mock.calls).toEqual(urls.map(url => [`task-of-${url}`]))
  })

  itReportsEachResult({
    subject: 'backup archive',
    request: monitorTask,
    errorMessage: 'Health check failed',
    run: () => mountHealthCheckJob([firstBackupArchive, secondBackupArchive]).run(),
  })
})

describe('validate', () => {
  it('can run with backup archives', () => {
    expect(mountHealthCheckJob([firstBackupArchive]).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without backup archive',
      mountJob: () => mountHealthCheckJob([]),
      errorMessage: t('job:backup-archive-health-check:missing-backup-archive'),
    },
  ])
})

describe('isRestricted', () => {
  const healthCheckPrivilege = createPrivilege({ resource: 'backup-archive', action: 'health-check' })

  const importVmPrivilege = createPrivilege({ resource: 'sr', action: 'import:vm' })

  it('is not set for a user allowed to health check the backup archive and to import a VM on an SR', () => {
    currentUserMock.logInUser([healthCheckPrivilege, importVmPrivilege])

    const job = mountHealthCheckJob([firstBackupArchive])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without the privilege to health check the backup archive', () => {
    currentUserMock.logInUser([importVmPrivilege])

    const job = mountHealthCheckJob([firstBackupArchive])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user without the privilege to import a VM on any SR', () => {
    currentUserMock.logInUser([healthCheckPrivilege])

    const job = mountHealthCheckJob([firstBackupArchive])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
