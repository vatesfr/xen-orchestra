import NewTrafficRuleDrawer from '@/modules/traffic-rules/components/drawer/NewTrafficRuleDrawer.vue'
import { useNewTrafficRule } from '@/modules/traffic-rules/composables/use-new-traffic-rule.composable.ts'
import {
  type TrafficRulePayload,
  useXoTrafficRuleCreateJob,
} from '@/modules/traffic-rules/jobs/xo-traffic-rule-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVif } from '@/test/create-vif.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

const createJob = createJobStub(useXoTrafficRuleCreateJob)

mockOverlay()

const POOL = createPool()

const VIF = createVif({ $pool: POOL.id })

const PAYLOAD: TrafficRulePayload = {
  targetType: 'VIF',
  targetId: VIF.id,
  allow: true,
  direction: 'from',
  protocol: 'TCP',
  ipRange: '10.0.0.1',
  port: 80,
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountNewTrafficRule(vifId?: typeof VIF.id) {
  return mountComposable(() => useNewTrafficRule(POOL.id, vifId)).wrapper.vm
}

describe('isCreatingTrafficRule', () => {
  itExposesJobState('is true while the creation runs', {
    job: createJob,
    mount: mountNewTrafficRule,
    stateNames: { isRunning: 'isCreatingTrafficRule' },
  })
})

describe('openNewTrafficRuleDrawer', () => {
  itOpensDrawer('opens the traffic rule drawer on the pool', {
    open: () => mountNewTrafficRule().openNewTrafficRuleDrawer(),
    drawer: NewTrafficRuleDrawer,
    props: { poolId: POOL.id, vifId: undefined },
  })

  itOpensDrawer('opens the traffic rule drawer on the VIF', {
    open: () => mountNewTrafficRule(VIF.id).openNewTrafficRuleDrawer(),
    props: { poolId: POOL.id, vifId: VIF.id },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    mount: mountNewTrafficRule,
    job: createJob,
    payload: PAYLOAD,
    detached: {
      loggedFailure: {
        wording: 'the creation is rejected',
        message: 'Failed to create traffic rule',
        reason: new Error('Creation failed'),
      },
    },
  })
})
