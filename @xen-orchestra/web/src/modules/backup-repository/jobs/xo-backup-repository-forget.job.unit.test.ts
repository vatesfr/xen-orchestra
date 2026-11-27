import type {
  FrontAnyXoBackupJob,
  useXoBackupJobCollection,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryForgetJob } from '@/modules/backup-repository/jobs/xo-backup-repository-forget.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createMirrorBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { createTwoBrs } from '@/test/create-br.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itMonitorsTaskPerTarget } from '@/test/job-cases.ts'
import { taskUtilsMock, mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockModule, mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const post = mockedExport(fetchPost)

const backupJobs = { value: [] as FrontAnyXoBackupJob[] }

// The task and backup job collections would open SSE subscriptions
mockXoTaskUtils()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({
    backupJobs: ref(backupJobs.value),
  })) as unknown as typeof useXoBackupJobCollection,
}))

beforeEach(() => {
  vi.restoreAllMocks()
  taskUtilsMock.reset()
  backupJobs.value = []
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
        backupJobs.value = [createVmBackupJob()]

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
        backupJobs.value = [createVmBackupJob({ remotes: { id: secondBr.id } })]

        return mountForgetJob([firstBr, secondBr])
      },
      errorMessage: t('job:backup-repository-forget:used-by-n-backup-jobs', { n: 1 }),
    },
    {
      name: 'counts once a backup job using several of the repositories',
      mountJob: () => {
        backupJobs.value = [
          createVmBackupJob({ remotes: { id: { __or: [firstBr.id, secondBr.id] } } }),
          createMirrorBackupJob({ sourceRemote: firstBr.id }),
        ]

        return mountForgetJob([firstBr, secondBr])
      },
      errorMessage: t('job:backup-repository-forget:used-by-n-backup-jobs', { n: 2 }),
    },
  ])
})
