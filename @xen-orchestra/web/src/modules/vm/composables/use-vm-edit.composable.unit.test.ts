import VmEditDrawer from '@/modules/vm/components/drawer/VmEditDrawer.vue'
import { useVmEdit } from '@/modules/vm/composables/use-vm-edit.composable.ts'
import { type EditVmPayload, useXoVmEditJob } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { type Component, type MaybeRefOrGetter, type Ref, toValue } from 'vue'

type OverlayOptions = {
  component: () => Promise<{ default: Component }>
  events: { onConfirm: (payload: EditVmPayload) => Promise<unknown> }
}

const editJob = createJobStub(useXoVmEditJob)

mockOverlay()

const PAYLOAD: EditVmPayload = {
  nameLabel: 'web-prod-01',
  nameDescription: 'Production web frontend',
  tagChanges: { added: ['db'], removed: ['web'] },
}

beforeEach(() => {
  editJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountVmEdit(vm: FrontXoVm | undefined) {
  return mountComposable(() => useVmEdit(vm)).wrapper.vm
}

function findJobArgs() {
  const [vm, payload] = editJob.use.mock.calls[0] as [MaybeRefOrGetter<FrontXoVm>, Ref<EditVmPayload | undefined>]

  return { target: toValue(vm), payload: payload.value }
}

describe('job', () => {
  it('exposes whether the VM can be edited, is being edited, and why it cannot be', () => {
    editJob.setState({ canRun: false, isRunning: true, errorMessage: 'Edit in progress' })

    const result = mountVmEdit(createVm())

    expect(result.canEditVm).toBe(false)
    expect(result.isEditingVm).toBe(true)
    expect(result.editVmErrorMessage).toBe('Edit in progress')
  })
})

describe('isEditVmRestricted', () => {
  it('is not set for an admin', () => {
    expect(mountVmEdit(createVm()).isEditVmRestricted).toBe(false)
  })

  it('is set for a user allowed to edit no field of the VM', () => {
    currentUserMock.setAdmin(false)

    expect(mountVmEdit(createVm()).isEditVmRestricted).toBe(true)
  })
})

describe('editVm', () => {
  it('opens the edit drawer with the VM', async () => {
    const vm = createVm({ name_label: 'web-01' })

    mountVmEdit(vm).editVm()

    expect((await overlayMock.getOverlay<OverlayOptions>().component()).default).toBe(VmEditDrawer)
    expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({ props: expect.objectContaining({ vm }) })
  })

  it('does not open the drawer without a VM', () => {
    mountVmEdit(undefined).editVm()

    expect(overlayMock.getOverlay().open).not.toHaveBeenCalled()
  })
})

describe('drawer', () => {
  itRunsJobFromDrawer({
    subject: 'VM',
    createTarget: () => createVm({ name_label: 'web-01' }),
    mount: mountVmEdit,
    run: editJob.run,
    findJobArgs,
    payload: PAYLOAD,
    errorMessage: 'VM unreachable',
  })

  it('closes the drawer without editing the VM when nothing changed', async () => {
    mountVmEdit(createVm())

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm({})

    expect(response).toBeUndefined()
    expect(editJob.run).not.toHaveBeenCalled()
  })
})
