import {
  type BulkEditBackupRepositoryPayloads,
  useXoBackupRepositoryBulkEditJob,
} from '@/modules/backup-repository/jobs/xo-backup-repository-bulk-edit.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createEditBrPayload, createTwoBrs } from '@/test/create-br.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithoutRequest, itReportsEachResult } from '@/test/job-cases.ts'
import { backupRepositoryPatchMock } from '@/test/mock-backup-repository-patch.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const { patch, checkHealth } = backupRepositoryPatchMock

beforeEach(() => {
  vi.restoreAllMocks()
  backupRepositoryPatchMock.reset()
})

const [firstBr, secondBr] = createTwoBrs()

const PAYLOADS: BulkEditBackupRepositoryPayloads = new Map([
  [firstBr.id, createEditBrPayload({ name: 'First' })],
  [secondBr.id, createEditBrPayload({ name: 'Second' })],
])

function mountBulkEditJob(brs: FrontXoBackupRepository[], payloads?: BulkEditBackupRepositoryPayloads) {
  return mountComposable(() =>
    useXoBackupRepositoryBulkEditJob(
      () => brs,
      () => payloads
    )
  ).wrapper.vm
}

describe('run', () => {
  it('patches every repository with its own payload, then checks their health', async () => {
    await mountBulkEditJob([firstBr, secondBr], PAYLOADS).run()

    expect(patch.mock.calls).toEqual([
      [`backup-repositories/${firstBr.id}`, createEditBrPayload({ name: 'First' })],
      [`backup-repositories/${secondBr.id}`, createEditBrPayload({ name: 'Second' })],
    ])
    expect(checkHealth.mock.calls).toEqual([[firstBr.id], [secondBr.id]])
  })

  itReportsEachResult({
    subject: 'repository',
    request: patch,
    errorMessage: 'Backup repository unreachable',
    run: () => mountBulkEditJob([firstBr, secondBr], PAYLOADS).run(),
    expectAfter: () => expect(checkHealth.mock.calls).toEqual([[secondBr.id]]),
  })

  itRejectsWithoutRequest(patch, [
    {
      name: 'refuses to run without the payload of every repository',
      errorMessage: t('job:backup-repository-bulk-edit:missing-payload'),
      run: () =>
        mountBulkEditJob([firstBr, secondBr], new Map([[firstBr.id, createEditBrPayload({ name: 'First' })]])).run(),
    },
  ])
})

describe('validate', () => {
  // The payloads only exist once the drawer is confirmed
  itCanRun([
    { name: 'can run with repositories, before the payloads exist', mountJob: () => mountBulkEditJob([firstBr]) },
  ])

  itCannotRun([
    {
      name: 'cannot run without repository',
      mountJob: () => mountBulkEditJob([]),
      errorMessage: t('job:backup-repository-bulk-edit:missing-backup-repository'),
    },
  ])
})
