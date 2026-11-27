import { type NewVbdPayload, useXoVbdCreateJob } from '@/modules/vbd/jobs/xo-vbd-create.job.ts'
import VdiAttachDrawer from '@/modules/vdi/components/drawer/VdiAttachDrawer.vue'
import { useVdiAttach } from '@/modules/vdi/composables/use-vdi-attach.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { VBD_MODE, type XoVdi } from '@vates/types'

const createJob = createJobStub(useXoVbdCreateJob)

mockOverlay()

const VM = createVm()

const PAYLOAD: NewVbdPayload = {
  VM: VM.id,
  VDI: 'vdi-1' as XoVdi['id'],
  mode: VBD_MODE.RW,
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountVdiAttach() {
  return mountComposable(() => useVdiAttach(VM)).wrapper.vm
}

describe('isAttachingVdi', () => {
  itExposesJobState('is true while the attachment runs', {
    job: createJob,
    mount: mountVdiAttach,
    stateNames: { isRunning: 'isAttachingVdi' },
  })
})

describe('openVdiAttachDrawer', () => {
  itOpensDrawer('opens the VDI attach drawer on the VM', {
    open: () => mountVdiAttach().openVdiAttachDrawer(),
    drawer: VdiAttachDrawer,
    props: { vm: VM },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    mount: mountVdiAttach,
    job: createJob,
    payload: PAYLOAD,
    detached: {
      loggedFailure: {
        wording: 'the attachment is rejected',
        message: 'Failed to attach VDI',
        reason: new Error('Attachment failed'),
      },
    },
  })
})
