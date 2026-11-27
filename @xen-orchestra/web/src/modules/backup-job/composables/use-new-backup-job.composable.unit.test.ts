import { useNewBackupJob } from '@/modules/backup-job/composables/use-new-backup-job.composable.ts'
import {
  type NewBackupJobPayload,
  useXoBackupJobCreateJob,
} from '@/modules/backup-job/jobs/xo-backup-job-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { findCreationJobArgs, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

const createJob = createJobStub(useXoBackupJobCreateJob)

mockOverlay()

const PAYLOAD: NewBackupJobPayload = {
  type: 'metadataBackup',
  name: 'Metadata backup',
  proxy: undefined,
  xoMetadata: true,
  pools: {},
  remotes: {},
  schedules: { schedule: { cron: '0 0 * * *', timezone: 'Europe/Paris', enabled: true } },
  settings: {},
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewBackupJob() {
  return mountComposable(() => useNewBackupJob()).wrapper.vm
}

it('opens the drawer', () => {
  mountNewBackupJob().openNewBackupJobDrawer()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledOnce()
})

describe('drawer', () => {
  itRunsJobFromDrawer({
    mount: mountNewBackupJob,
    run: createJob.run,
    findJobArgs: () => findCreationJobArgs(createJob),
    payload: PAYLOAD,
    result: 'backup-job-123',
    errorMessage: 'Job failed',
  })
})
