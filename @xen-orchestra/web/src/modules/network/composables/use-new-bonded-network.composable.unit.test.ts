import NewBondedNetworkDrawer from '@/modules/network/components/drawer/NewBondedNetworkDrawer.vue'
import { useNewBondedNetwork } from '@/modules/network/composables/use-new-bonded-network.composable.ts'
import {
  type NewBondedNetworkPayload,
  useXoBondedNetworkCreateJob,
} from '@/modules/network/jobs/xo-bonded-network-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPool } from '@/test/create-pool.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { BOND_MODE, type XoPif } from '@vates/types'

const createJob = createJobStub(useXoBondedNetworkCreateJob)

mockOverlay()

const POOL = createPool()

const PAYLOAD: NewBondedNetworkPayload = {
  poolId: POOL.id,
  name: 'Bonded network',
  pifIds: ['pif-1' as XoPif['id'], 'pif-2' as XoPif['id']],
  bondMode: BOND_MODE.ACTIVE_BACKUP,
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewBondedNetwork() {
  return mountComposable(() => useNewBondedNetwork(POOL)).wrapper.vm
}

describe('isCreatingBondedNetwork', () => {
  itExposesJobState('is true while the creation runs', {
    job: createJob,
    mount: mountNewBondedNetwork,
    stateNames: { isRunning: 'isCreatingBondedNetwork' },
  })
})

describe('openNewBondedNetworkDrawer', () => {
  itOpensDrawer('opens the bonded network drawer on the pool', {
    open: () => mountNewBondedNetwork().openNewBondedNetworkDrawer(),
    drawer: NewBondedNetworkDrawer,
    props: { poolId: POOL.id },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    mount: mountNewBondedNetwork,
    job: createJob,
    payload: PAYLOAD,
    detached: {
      loggedFailure: {
        wording: 'the creation is rejected',
        message: 'Failed to create bonded network',
        reason: new Error('Creation failed'),
      },
    },
  })
})
