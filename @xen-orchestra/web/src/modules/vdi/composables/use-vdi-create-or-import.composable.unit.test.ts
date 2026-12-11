import VdiCreateOrImportDrawer from '@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { useXoVdiImportJob } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createDetachedJobRun } from '@/test/detached-selection-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import {
  EMPTY_VDI_PAYLOAD,
  EMPTY_VDI_RESULT,
  IMPORT_VDI_PAYLOAD,
  IMPORT_VDI_RESULT,
  VDI_FORM_VDI_ID,
  VDI_FORM_VM,
} from '@/test/vdi-form-fixtures.ts'
import type { Component, Ref } from 'vue'

type OverlayOptions = {
  component: () => Promise<{ default: Component }>
  events: {
    onConfirm: (result: VdiCreateOrImportPayload) => unknown
    onCancel: true
  }
}

const createJob = createJobStub(useXoVdiCreateJob)

const createRun = createDetachedJobRun(createJob.run)

const importJob = createJobStub(useXoVdiImportJob)

mockOverlay()

beforeEach(() => {
  createJob.reset()
  importJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountVdiCreateOrImport() {
  return mountComposable(() => useVdiCreateOrImport({ vm: VDI_FORM_VM })).wrapper.vm
}

// The payload the job was given when the composable used it, read when the job runs
function getJobPayload(job: typeof createJob | typeof importJob) {
  return (job.use.mock.calls[0] as [Ref<unknown>])[0]
}

function getOverlay() {
  return overlayMock.getOverlay<OverlayOptions>()
}

describe('isCreatingVdi', () => {
  it('is true while the creation runs', () => {
    createJob.setState({ isRunning: true })

    expect(mountVdiCreateOrImport().isCreatingVdi).toBe(true)
  })
})

describe('openCreateOrImportDrawer', () => {
  it('opens the VDI drawer on the VM', async () => {
    mountVdiCreateOrImport().openCreateOrImportDrawer()

    expect((await getOverlay().component()).default).toBe(VdiCreateOrImportDrawer)
    expect(getOverlay().open.mock.lastCall?.[0].props).toEqual({ target: { vm: VDI_FORM_VM }, isImportRunning: false })
  })

  it('tells the drawer that an import runs', () => {
    importJob.setState({ isRunning: true })

    mountVdiCreateOrImport().openCreateOrImportDrawer()

    expect(getOverlay().open.mock.lastCall?.[0].props).toMatchObject({ isImportRunning: true })
  })
})

describe('onConfirm', () => {
  it('has no payload before the drawer is confirmed', () => {
    mountVdiCreateOrImport()

    expect([getJobPayload(createJob).value, getJobPayload(importJob).value]).toEqual([undefined, undefined])
  })

  it('closes the drawer when it is cancelled', () => {
    mountVdiCreateOrImport()

    expect(getOverlay().events.onCancel).toBe(true)
  })

  it.each([
    ['creates the empty VDI', EMPTY_VDI_RESULT, createJob, EMPTY_VDI_PAYLOAD, importJob],
    ['imports the file', IMPORT_VDI_RESULT, importJob, IMPORT_VDI_PAYLOAD, createJob],
  ])('%s in the background with the confirmed payload, and closes the drawer', (_, result, job, payload, otherJob) => {
    job.run.mockImplementation(() => {
      expect(getJobPayload(job).value).toEqual(payload)
    })
    mountVdiCreateOrImport().openCreateOrImportDrawer()

    const response = getOverlay().events.onConfirm(result)

    expect(job.run).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detached: true }))
    expect(otherJob.run).not.toHaveBeenCalled()
    expect(response).toBeUndefined()
  })

  const CREATION_ERROR = new Error('Creation failed')

  it.each([
    [
      'logs the failure when the creation is rejected',
      { status: 'rejected', reason: CREATION_ERROR },
      [['Failed to create VDI', CREATION_ERROR]],
    ],
    ['logs nothing when the VDI is created', { status: 'fulfilled', value: VDI_FORM_VDI_ID }, []],
  ])('%s', (_, settledResult, expectedLogs) => {
    const consoleError = silenceConsoleError()
    createRun.mockSuccess([settledResult as PromiseSettledResult<unknown>])
    mountVdiCreateOrImport().openCreateOrImportDrawer()

    getOverlay().events.onConfirm(EMPTY_VDI_RESULT)

    expect(consoleError.mock.calls).toEqual(expectedLogs)
  })
})
