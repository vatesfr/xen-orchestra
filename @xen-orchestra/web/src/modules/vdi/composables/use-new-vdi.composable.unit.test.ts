import NewVdiDrawer from '@/modules/vdi/components/drawer/NewVdiDrawer.vue'
import { useNewVdi } from '@/modules/vdi/composables/use-new-vdi.composable.ts'
import { type NewVdiPayload, useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { ONE_GB, VDI_SOURCE } from '@/shared/constants.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { itOpensDrawer, itRunsDetachedJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { XoSr } from '@vates/types'

const createJob = createJobStub(useXoVdiCreateJob)

mockOverlay()

const VM = createVm()

const PAYLOAD: NewVdiPayload = {
  source: VDI_SOURCE.EMPTY,
  srId: 'sr-1' as XoSr['id'],
  name_label: 'VDI',
  virtual_size: 10 * ONE_GB,
  vm: VM.id,
}

beforeEach(() => {
  createJob.reset()
})

function mountNewVdi() {
  return mountComposable(() => useNewVdi(VM)).wrapper.vm
}

describe('isCreatingVdi', () => {
  itExposesJobState('is true while the creation runs', {
    job: createJob,
    mount: mountNewVdi,
    stateNames: { isRunning: 'isCreatingVdi' },
  })
})

describe('openNewVdiDrawer', () => {
  itOpensDrawer('opens the VDI drawer on the VM', {
    open: () => mountNewVdi().openNewVdiDrawer(),
    drawer: NewVdiDrawer,
    props: { vm: VM },
  })
})

describe('onConfirm', () => {
  itRunsDetachedJobFromDrawer({
    mount: mountNewVdi,
    job: createJob,
    payload: PAYLOAD,
    loggedFailure: {
      wording: 'the creation is rejected',
      message: 'Failed to create VDI',
      reason: new Error('Creation failed'),
    },
  })
})
