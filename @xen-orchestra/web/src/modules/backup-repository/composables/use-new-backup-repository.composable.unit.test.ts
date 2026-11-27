import { useNewBackupRepository } from '@/modules/backup-repository/composables/use-new-backup-repository.composable.ts'
import {
  type NewBackupRepositoryPayload,
  useXoBackupRepositoryCreateJob,
} from '@/modules/backup-repository/jobs/xo-backup-repository-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { findCreationJobArgs, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'

type OverlayOptions = {
  events: { onConfirm: (payload: NewBackupRepositoryPayload) => Promise<unknown> }
}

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

it('opens the drawer', () => {
  mountNewBackupRepository().openNewBackupRepositoryDrawer()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledOnce()
})

describe('drawer', () => {
  itRunsJobFromDrawer({
    mount: mountNewBackupRepository,
    run: createJob.run,
    findJobArgs: () => findCreationJobArgs(createJob),
    payload: PAYLOAD,
    result: [{ status: 'fulfilled', value: 'backup-repository-123' }],
    errorMessage: 'Job failed',
  })

  it('keeps the drawer open when the creation is rejected', async () => {
    createJob.run.mockResolvedValue([{ status: 'rejected', reason: new Error('Creation failed') }])
    mountNewBackupRepository()

    expect(await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)).toBe(KEEP_OVERLAY_OPEN)
  })
})
