import { useEditBackupRepository } from '@/modules/backup-repository/composables/use-edit-backup-repository.composable.ts'
import { useXoBackupRepositoryEditJob } from '@/modules/backup-repository/jobs/xo-backup-repository-edit.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createBr, createEditBrPayload } from '@/test/create-br.ts'
import { createJobStub, getJobComposableStateNames } from '@/test/create-job-result.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

const editJob = createJobStub(useXoBackupRepositoryEditJob)

mockOverlay()

const PAYLOAD = createEditBrPayload()

beforeEach(() => {
  editJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountEditBackupRepository(br: FrontXoBackupRepository = createBr()) {
  return mountComposable(() => useEditBackupRepository(br)).wrapper.vm
}

describe('job', () => {
  itExposesJobState('exposes whether the repository can be edited, is being edited, and why it cannot be', {
    job: editJob,
    mount: () => mountEditBackupRepository(),
    stateNames: getJobComposableStateNames('editBackupRepository', 'isEditingBackupRepository'),
  })
})

describe('editBackupRepository', () => {
  const br = createBr({ name: 'Nightly backups' })

  itOpensDrawer('opens the drawer with the repository', {
    open: () => mountEditBackupRepository(br).editBackupRepository(),
    props: expect.objectContaining({ br }),
  })
})

describe('drawer', () => {
  itRunsJobFromDrawer({
    target: { subject: 'repository', create: () => createBr({ name: 'Nightly backups' }) },
    mount: mountEditBackupRepository,
    job: editJob,
    payload: PAYLOAD,
    errorMessage: 'Edition failed',
  })
})
