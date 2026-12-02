import NewVifDrawer from '@/modules/vif/components/drawer/NewVifDrawer.vue'
import { useNewVif } from '@/modules/vif/composables/use-new-vif.composable.ts'
import { type NewVifPayload, useXoVifCreateJob } from '@/modules/vif/jobs/xo-vif-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { itOpensDrawer, itRunsDetachedJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { XoNetwork } from '@vates/types'

const createJob = createJobStub(useXoVifCreateJob)

mockOverlay()

const VM = createVm()

const PAYLOAD: NewVifPayload = {
  vmId: VM.id,
  networkId: 'network-1' as XoNetwork['id'],
  other_config: { 'ethtool-tx': 'true' },
}

beforeEach(() => {
  createJob.reset()
})

function mountNewVif() {
  return mountComposable(() => useNewVif(VM)).wrapper.vm
}

describe('isCreatingVif', () => {
  itExposesJobState('is true while the creation runs', {
    job: createJob,
    mount: mountNewVif,
    stateNames: { isRunning: 'isCreatingVif' },
  })
})

describe('openNewVifDrawer', () => {
  itOpensDrawer('opens the VIF drawer on the VM and its pool', {
    open: () => mountNewVif().openNewVifDrawer(),
    drawer: NewVifDrawer,
    props: { vmId: VM.id, poolId: VM.$pool },
  })
})

describe('onConfirm', () => {
  itRunsDetachedJobFromDrawer({
    mount: mountNewVif,
    job: createJob,
    payload: PAYLOAD,
    loggedFailure: {
      wording: 'the creation is rejected',
      message: 'Failed to create VIF',
      reason: new Error('Creation failed'),
    },
  })
})
