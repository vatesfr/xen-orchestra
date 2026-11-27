import { useXoBackupRepositoryForgetJob } from '@/modules/backup-repository/jobs/xo-backup-repository-forget.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createMirrorBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { createTwoBrs } from '@/test/create-br.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itMonitorsTaskPerTarget } from '@/test/job-cases.ts'
import { backupJobCollectionMock, mockXoBackupJobCollection } from '@/test/mock-xo-backup-job-collection.ts'
import { taskUtilsMock, mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

// The task and backup job collections would open SSE subscriptions
mockXoTaskUtils()

mockXoBackupJobCollection()

beforeEach(() => {
  vi.restoreAllMocks()
  taskUtilsMock.reset()
  backupJobCollectionMock.reset()
})

const [firstBr, secondBr] = createTwoBrs()

function mountForgetJob(brs: FrontXoBackupRepository[]) {
  return mountComposable(() => useXoBackupRepositoryForgetJob(() => brs)).wrapper.vm
}

describe('run', () => {
  itMonitorsTaskPerTarget({
    name: 'forgets every repository and waits for each task',
    post,
    targets: [firstBr, secondBr],
    collection: 'backup-repositories',
    action: 'forget',
    subject: 'repository',
    errorMessage: 'Backup repository unreachable',
    run: () => mountForgetJob([firstBr, secondBr]).run(),
  })
})

describe('validate', () => {
  itCanRun([
    {
      name: 'can run with repositories used by no backup job',
      mountJob: () => {
        backupJobCollectionMock.backupJobs.value = [createVmBackupJob()]

        return mountForgetJob([firstBr])
      },
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without repository',
      mountJob: () => mountForgetJob([]),
      errorMessage: t('job:backup-repository-forget:missing-backup-repository'),
    },
    {
      name: 'cannot run when a backup job uses a repository',
      mountJob: () => {
        backupJobCollectionMock.backupJobs.value = [createVmBackupJob({ remotes: { id: secondBr.id } })]

        return mountForgetJob([firstBr, secondBr])
      },
      errorMessage: t('job:backup-repository-forget:used-by-n-backup-jobs', { n: 1 }),
    },
    {
      name: 'counts once a backup job using several of the repositories',
      mountJob: () => {
        backupJobCollectionMock.backupJobs.value = [
          createVmBackupJob({ remotes: { id: { __or: [firstBr.id, secondBr.id] } } }),
          createMirrorBackupJob({ sourceRemote: firstBr.id }),
        ]

        return mountForgetJob([firstBr, secondBr])
      },
      errorMessage: t('job:backup-repository-forget:used-by-n-backup-jobs', { n: 2 }),
    },
  ])
})
