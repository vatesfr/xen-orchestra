import VdiCreateOrImportDrawer from '@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { type NewVdiPayload, useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { EMPTY_VDI_PAYLOAD, EMPTY_VDI_RESULT, VDI_FORM_VM } from '@/test/vdi-form-fixtures.ts'
import type { Component, Ref } from 'vue'

type OverlayOptions = {
  component: () => Promise<{ default: Component }>
  events: {
    onConfirm: (result: VdiCreateOrImportPayload) => unknown
    onCancel: true
  }
}

const createJob = createJobStub(useXoVdiCreateJob)
const { run } = createJob

mockOverlay()

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewVdi() {
  return mountComposable(() => useVdiCreateOrImport(VDI_FORM_VM)).wrapper.vm
}

function getJobPayload() {
  return (createJob.use.mock.calls[0] as [Ref<NewVdiPayload | undefined>])[0]
}

function getOverlay() {
  return overlayMock.getOverlay<OverlayOptions>()
}

describe('isCreatingVdi', () => {
  it('is true while the creation runs', () => {
    createJob.setState({ isRunning: true })

    expect(mountNewVdi().isCreatingVdi).toBe(true)
  })
})

describe('openNewVdiDrawer', () => {
  it('opens the VDI drawer on the VM', async () => {
    mountNewVdi().openNewVdiDrawer()

    expect((await getOverlay().component()).default).toBe(VdiCreateOrImportDrawer)
    expect(getOverlay().open.mock.lastCall?.[0].props).toEqual({ vm: VDI_FORM_VM })
  })
})

describe('onConfirm', () => {
  it('has no payload before the drawer is confirmed', () => {
    mountNewVdi()

    expect(getJobPayload().value).toBeUndefined()
  })

  it('closes the drawer when it is cancelled', () => {
    mountNewVdi()

    expect(getOverlay().events.onCancel).toBe(true)
  })

  it('runs the job in the background with the confirmed payload, and closes the drawer', () => {
    run.mockImplementation(() => {
      expect(getJobPayload().value).toEqual(EMPTY_VDI_PAYLOAD)
    })
    mountNewVdi().openNewVdiDrawer()

    const response = getOverlay().events.onConfirm(EMPTY_VDI_RESULT)

    expect(run).toHaveBeenCalledExactlyOnceWith({ detached: true, onSuccess: expect.any(Function) })
    expect(response).toBeUndefined()
  })

  it('logs the failure when the creation is rejected', () => {
    const consoleError = silenceConsoleError()
    run.mockImplementation(({ onSuccess }: { onSuccess: (results: PromiseSettledResult<unknown>[]) => void }) => {
      onSuccess([{ status: 'rejected', reason: new Error('Creation failed') }])
    })
    mountNewVdi().openNewVdiDrawer()

    getOverlay().events.onConfirm(EMPTY_VDI_RESULT)

    expect(consoleError).toHaveBeenCalledWith('Failed to create VDI', new Error('Creation failed'))
  })
})
