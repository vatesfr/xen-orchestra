import { useNewBackupRepository } from '@/modules/backup-repository/composables/use-new-backup-repository.composable.ts'
import {
  type NewBackupRepositoryPayload,
  useXoBackupRepositoryCreateJob,
} from '@/modules/backup-repository/jobs/xo-backup-repository-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

const createJob = createJobStub(useXoBackupRepositoryCreateJob)

mockOverlay()

const PAYLOAD: NewBackupRepositoryPayload = {
  name: 'Nightly backups',
  url: 'nfs://192.168.1.10:/exports/backups',
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewBackupRepository() {
  return mountComposable(() => useNewBackupRepository()).wrapper.vm
}

itOpensDrawer('opens the drawer', { open: () => mountNewBackupRepository().openNewBackupRepositoryDrawer() })

describe('drawer', () => {
  itRunsJobFromDrawer({
    mount: mountNewBackupRepository,
    job: createJob,
    payload: PAYLOAD,
    result: [{ status: 'fulfilled', value: 'backup-repository-123' }],
    rejectedResult: {
      value: [{ status: 'rejected', reason: new Error('Creation failed') }],
      wording: 'the creation is rejected',
    },
    errorMessage: 'Job failed',
  })
})
