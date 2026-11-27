import { useNewBackupJob } from '@/modules/backup-job/composables/use-new-backup-job.composable.ts'
import {
  type NewBackupJobPayload,
  useXoBackupJobCreateJob,
} from '@/modules/backup-job/jobs/xo-backup-job-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { Ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (payload: NewBackupJobPayload) => Promise<unknown>
    onCancel: true
  }
}

const createJob = createJobStub(useXoBackupJobCreateJob)

const { run } = createJob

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

function getOverlayOptions() {
  return overlayMock.getOverlay<OverlayOptions>()
}

function getJobPayload() {
  return (createJob.use.mock.calls[0] as [Ref<NewBackupJobPayload | undefined>])[0]
}

it('has no payload before the drawer is confirmed', () => {
  mountNewBackupJob()

  expect(getJobPayload().value).toBeUndefined()
})

it('opens the drawer', () => {
  mountNewBackupJob().openNewBackupJobDrawer()

  expect(getOverlayOptions().open).toHaveBeenCalledOnce()
})

it('closes the drawer when it is cancelled', () => {
  mountNewBackupJob()

  expect(getOverlayOptions().events.onCancel).toBe(true)
})

describe('onConfirm', () => {
  it('runs the job with the confirmed payload, and closes the drawer once created', async () => {
    run.mockImplementation(async () => {
      expect(getJobPayload().value).toEqual(PAYLOAD)

      return 'backup-job-123'
    })
    mountNewBackupJob()

    const response = await getOverlayOptions().events.onConfirm(PAYLOAD)

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    run.mockRejectedValue(new Error('Job failed'))
    mountNewBackupJob()

    expect(await getOverlayOptions().events.onConfirm(PAYLOAD)).toBe(KEEP_OVERLAY_OPEN)
  })
})
