import { useBulkEditBackupRepositories } from '@/modules/backup-repository/composables/use-bulk-edit-backup-repositories.composable.ts'
import {
  type BulkEditBackupRepositoryPayloads,
  useXoBackupRepositoryBulkEditJob,
} from '@/modules/backup-repository/jobs/xo-backup-repository-bulk-edit.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createEditBrPayload, createTwoBrs } from '@/test/create-br.ts'
import { createJobStub, findJobArgs, getJobComposableStateNames } from '@/test/create-job-result.ts'
import { createConfirmedAction, itOpensSeveralItemsModal, itOpensSingleModal } from '@/test/detached-selection-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'

type MockedOverlay = {
  open: ReturnType<typeof vi.fn>
  events: { onConfirm: (payload: never) => Promise<unknown> }
}

// The job patches the repositories through the REST API
const bulkEditJob = createJobStub(useXoBackupRepositoryBulkEditJob)

mockOverlay()

beforeEach(() => {
  vi.restoreAllMocks()
  overlayMock.reset()
  bulkEditJob.reset()
  bulkEditJob.run.mockResolvedValue([{ status: 'fulfilled', value: undefined }])
})

const [firstBr, secondBr] = createTwoBrs()

const PAYLOAD = createEditBrPayload()

function mountBulkEdit(brs: FrontXoBackupRepository[]) {
  const result = mountComposable(() => useBulkEditBackupRepositories(() => brs)).wrapper.vm

  // The composable declares the edit drawer of a single repository first, then the bulk edit one
  const [editDrawer, bulkEditDrawer] = overlayMock.getOverlays<MockedOverlay>()

  return { result, editDrawer, bulkEditDrawer }
}

// The job receives the payloads as a ref, filled when a drawer is confirmed
function findJobPayloads() {
  const [, payloads] = findJobArgs<[unknown, BulkEditBackupRepositoryPayloads | undefined]>(bulkEditJob)

  return payloads
}

// The composable declares the edit drawer of a single repository first, then the bulk edit one
const editAction = createConfirmedAction({
  use: useBulkEditBackupRepositories,
  start: result => result.editBackupRepositories(),
})

describe('editBackupRepositories', () => {
  itOpensSingleModal('opens the edit drawer of the repository when only one is selected', editAction, firstBr, [
    { props: { br: firstBr } },
  ])

  itOpensSeveralItemsModal(
    'opens the bulk edit drawer when several repositories are selected',
    editAction,
    [firstBr, secondBr],
    [{ props: { brs: [firstBr, secondBr] } }]
  )
})

describe('on confirm', () => {
  it('runs the job with the payload of the edit drawer for the repository', async () => {
    const { editDrawer } = mountBulkEdit([firstBr])

    await editDrawer.events.onConfirm(PAYLOAD as never)

    expect(findJobPayloads()).toEqual(new Map([[firstBr.id, PAYLOAD]]))
    expect(bulkEditJob.run).toHaveBeenCalledOnce()
  })

  it('runs the job with the payloads of the bulk edit drawer', async () => {
    const payloads: BulkEditBackupRepositoryPayloads = new Map([
      [firstBr.id, PAYLOAD],
      [secondBr.id, { ...PAYLOAD, name: 'Other repository' }],
    ])
    const { bulkEditDrawer } = mountBulkEdit([firstBr, secondBr])

    await bulkEditDrawer.events.onConfirm(payloads as never)

    expect(findJobPayloads()).toEqual(payloads)
    expect(bulkEditJob.run).toHaveBeenCalledOnce()
  })

  it('closes the drawer once every repository is edited', async () => {
    const { bulkEditDrawer } = mountBulkEdit([firstBr, secondBr])

    expect(await bulkEditDrawer.events.onConfirm(new Map() as never)).toBeUndefined()
  })

  it('keeps the drawer open when a repository could not be edited', async () => {
    bulkEditJob.run.mockResolvedValue([
      { status: 'fulfilled', value: undefined },
      { status: 'rejected', reason: new Error('Backup repository unreachable') },
    ])
    const { bulkEditDrawer } = mountBulkEdit([firstBr, secondBr])

    expect(await bulkEditDrawer.events.onConfirm(new Map() as never)).toBe(KEEP_OVERLAY_OPEN)
  })

  it('keeps the drawer open when the job fails', async () => {
    silenceConsoleError()
    bulkEditJob.run.mockRejectedValue(new Error('Missing changes for a backup repository'))
    const { editDrawer } = mountBulkEdit([firstBr])

    expect(await editDrawer.events.onConfirm(PAYLOAD as never)).toBe(KEEP_OVERLAY_OPEN)
  })
})

describe('job state', () => {
  itExposesJobState('exposes whether the repositories can be edited, and why not', {
    job: bulkEditJob,
    mount: () => mountBulkEdit([firstBr, secondBr]).result,
    stateNames: getJobComposableStateNames('editBackupRepositories', 'isEditingBackupRepositories'),
  })
})
