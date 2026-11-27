import { getBackupJobsUsingBackupRepository } from '@/modules/backup-repository/utils/xo-backup-repository-backup-jobs.util.ts'
import { createMirrorBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { createBr, createTwoBrs } from '@/test/create-br.ts'

describe('getBackupJobsUsingBackupRepository', () => {
  const br = createBr()
  const [otherBr, anotherBr] = createTwoBrs()

  it('finds the jobs targeting the repository', () => {
    const singleTarget = createVmBackupJob({ remotes: { id: br.id } })
    const multipleTargets = createVmBackupJob({ remotes: { id: { __or: [otherBr.id, br.id] } } })

    expect(getBackupJobsUsingBackupRepository(br.id, [singleTarget, multipleTargets])).toEqual([
      singleTarget,
      multipleTargets,
    ])
  })

  it('finds the mirror jobs using the repository as source', () => {
    const mirrorJob = createMirrorBackupJob({ sourceRemote: br.id, remotes: { id: otherBr.id } })

    expect(getBackupJobsUsingBackupRepository(br.id, [mirrorJob])).toEqual([mirrorJob])
  })

  it('ignores the jobs using other repositories only', () => {
    const otherTarget = createVmBackupJob({ remotes: { id: otherBr.id } })
    const otherSource = createMirrorBackupJob({ sourceRemote: anotherBr.id, remotes: { id: otherBr.id } })

    expect(getBackupJobsUsingBackupRepository(br.id, [otherTarget, otherSource])).toEqual([])
  })

  it('treats a job using an expression as using every repository', () => {
    const job = createVmBackupJob({ remotes: 'backupRepository:type:nfs' })

    expect(getBackupJobsUsingBackupRepository(br.id, [job])).toEqual([job])
  })
})
