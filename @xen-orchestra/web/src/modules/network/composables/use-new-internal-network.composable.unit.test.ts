import NewInternalNetworkDrawer from '@/modules/network/components/drawer/NewInternalNetworkDrawer.vue'
import { useNewInternalNetwork } from '@/modules/network/composables/use-new-internal-network.composable.ts'
import {
  type NewInternalNetworkPayload,
  useXoInternalNetworkCreateJob,
} from '@/modules/network/jobs/xo-internal-network-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPool } from '@/test/create-pool.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

const createJob = createJobStub(useXoInternalNetworkCreateJob)

mockOverlay()

const POOL = createPool()

const PAYLOAD: NewInternalNetworkPayload = { poolId: POOL.id, name: 'Internal network' }

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewInternalNetwork() {
  return mountComposable(() => useNewInternalNetwork(POOL)).wrapper.vm
}

describe('isCreatingInternalNetwork', () => {
  itExposesJobState('is true while the creation runs', {
    job: createJob,
    mount: mountNewInternalNetwork,
    stateNames: { isRunning: 'isCreatingInternalNetwork' },
  })
})

describe('openNewInternalNetworkDrawer', () => {
  itOpensDrawer('opens the internal network drawer on the pool', {
    open: () => mountNewInternalNetwork().openNewInternalNetworkDrawer(),
    drawer: NewInternalNetworkDrawer,
    props: { poolId: POOL.id },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    mount: mountNewInternalNetwork,
    job: createJob,
    payload: PAYLOAD,
    detached: {
      loggedFailure: {
        wording: 'the creation is rejected',
        message: 'Failed to create internal network',
        reason: new Error('Creation failed'),
      },
    },
  })
})
