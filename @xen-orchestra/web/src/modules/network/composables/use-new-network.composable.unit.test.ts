import NewNetworkDrawer from '@/modules/network/components/drawer/NewNetworkDrawer.vue'
import { useNewNetwork } from '@/modules/network/composables/use-new-network.composable.ts'
import { type NewNetworkPayload, useXoNetworkCreateJob } from '@/modules/network/jobs/xo-network-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPool } from '@/test/create-pool.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import type { XoPif } from '@vates/types'

const createJob = createJobStub(useXoNetworkCreateJob)

mockOverlay()

const POOL = createPool()

const PAYLOAD: NewNetworkPayload = {
  poolId: POOL.id,
  name: 'Network',
  pif: 'pif-1' as XoPif['id'],
  vlan: 10,
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewNetwork() {
  return mountComposable(() => useNewNetwork(POOL)).wrapper.vm
}

describe('isCreatingNetwork', () => {
  itExposesJobState('is true while the creation runs', {
    job: createJob,
    mount: mountNewNetwork,
    stateNames: { isRunning: 'isCreatingNetwork' },
  })
})

describe('openNewNetworkDrawer', () => {
  itOpensDrawer('opens the network drawer on the pool', {
    open: () => mountNewNetwork().openNewNetworkDrawer(),
    drawer: NewNetworkDrawer,
    props: { poolId: POOL.id },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    mount: mountNewNetwork,
    job: createJob,
    payload: PAYLOAD,
    detached: {
      loggedFailure: {
        wording: 'the creation is rejected',
        message: 'Failed to create network',
        reason: new Error('Creation failed'),
      },
    },
  })
})
