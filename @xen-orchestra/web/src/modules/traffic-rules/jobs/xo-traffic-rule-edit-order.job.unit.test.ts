import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoTrafficRuleEditOrderJob } from '@/modules/traffic-rules/jobs/xo-traffic-rule-edit-order.job.ts'
import { getTrafficRulePriorityUpdates } from '@/modules/traffic-rules/utils/xo-traffic-rule.util.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPool } from '@/test/create-pool.ts'
import {
  createTrafficRule,
  createTrafficRulesTakingEveryPriority,
  createTrafficRulesWithPriorities,
} from '@/test/create-traffic-rule.ts'
import { t } from '@/test/i18n.ts'
import {
  itCannotRun,
  itCanRun,
  itMonitorsTask,
  itRejectsWithoutRequest,
  itRejectsWithRequestError,
} from '@/test/job-cases.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { answerPostsWithTask, taskUtilsMock, mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { SDN_CONTROLLER_OF_METHOD_KEY, type TrafficRule, type XoNetwork } from '@vates/types'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

mockXoCollections('pool')

beforeEach(() => {
  vi.restoreAllMocks()
  taskUtilsMock.reset()

  answerPostsWithTask(post)
  xoCollectionsMock.reset()
  givenPoolOtherConfig({ [SDN_CONTROLLER_OF_METHOD_KEY]: 'xapi-plugin' })
})

const NETWORK_ID = 'network-1' as XoNetwork['id']

const NETWORK = { id: NETWORK_ID, $pool: 'pool-1' } as FrontXoNetwork

function givenPoolOtherConfig(otherConfig: FrontXoPool['otherConfig']) {
  xoCollectionsMock.pools.value = [createPool({ id: NETWORK.$pool, otherConfig })]
}

const TWO_RULES = createTrafficRulesWithPriorities([200, 100])

// An explicit `undefined` network must reach the job, so it is passed through an object rather than a parameter with
// a default value, which `undefined` would trigger
function mountEditOrderJob(
  networkRules: TrafficRule[],
  orderedRules: TrafficRule[] | undefined,
  { network }: { network: FrontXoNetwork | undefined } = { network: NETWORK }
) {
  return mountComposable(() =>
    useXoTrafficRuleEditOrderJob(
      () => networkRules,
      () => orderedRules,
      () => network
    )
  ).wrapper.vm
}

// Runs the job once `movedRule`, the lowest rule of the network, moved first: only it gets the new priority the util
// gives it
function moveLowestRuleFirst(movedRule: TrafficRule) {
  const networkRules = [...TWO_RULES, movedRule]
  const orderedRules = [movedRule, ...TWO_RULES]

  return {
    newPriority: getTrafficRulePriorityUpdates(orderedRules, networkRules)?.[0].priority,
    run: () => mountEditOrderJob(networkRules, orderedRules).run(),
  }
}

const OLD_RULE = { allow: true, direction: 'from/to', ipRange: '192.168.1.0/24', protocol: 'TCP', priority: 50 }

const movedNetworkRule = moveLowestRuleFirst(createTrafficRule({ id: 'moved', priority: 50 }))

const movedVifRule = moveLowestRuleFirst(
  createTrafficRule({ id: 'moved', type: 'VIF', sourceId: 'vif-1' as FrontXoVif['id'], priority: 50, port: '443' })
)

describe('run', () => {
  itMonitorsTask(post, [
    {
      name: 'posts the new priority of a network rule to its network, with the fields of the rule',
      url: `plugins/sdn-controller/networks/${NETWORK_ID}/actions/update_traffic_rule`,
      body: { oldRule: { ...OLD_RULE, port: undefined }, newRule: { priority: movedNetworkRule.newPriority } },
      run: movedNetworkRule.run,
    },
    {
      name: 'posts the new priority of a VIF rule to its VIF, with its port as a number',
      url: 'plugins/sdn-controller/vifs/vif-1/actions/update_traffic_rule',
      body: { oldRule: { ...OLD_RULE, port: 443 }, newRule: { priority: movedVifRule.newPriority } },
      run: movedVifRule.run,
    },
  ])

  it('updates nothing when the order is unchanged', async () => {
    await mountEditOrderJob(TWO_RULES, TWO_RULES).run()

    expect(post).not.toHaveBeenCalled()
  })

  itRejectsWithoutRequest(post, [
    {
      name: 'fails without updating anything when the network has no free priority left',
      errorMessage: t('job:traffic-rule-edit-order:no-free-priority'),
      run: () => {
        const networkRules = createTrafficRulesTakingEveryPriority()

        return mountEditOrderJob(networkRules, [networkRules[0], networkRules[1]]).run()
      },
    },
  ])

  // With no room between them, both rules get a new priority
  const [firstRule, secondRule] = createTrafficRulesWithPriorities([1, 0])

  itRejectsWithRequestError('applies the updates one at a time and stops at the first failure', {
    request: monitorTask,
    errorMessage: 'Update failed',
    run: () => mountEditOrderJob([firstRule, secondRule], [secondRule, firstRule]).run(),
    expectAfter: () => expect(post).toHaveBeenCalledTimes(1),
  })
})

describe('validate', () => {
  itCanRun([
    {
      name: 'can run with at least 2 rules on a network using the XAPI plugin',
      mountJob: () => mountEditOrderJob(TWO_RULES, undefined),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without a network',
      mountJob: () => mountEditOrderJob(TWO_RULES, undefined, { network: undefined }),
      errorMessage: t('job:arg:network-required'),
    },
    {
      name: 'cannot run with less than 2 rules',
      mountJob: () => mountEditOrderJob(createTrafficRulesWithPriorities([100]), undefined),
      errorMessage: t('job:traffic-rule-edit-order:not-enough-rules', { n: 2 }),
    },
    {
      name: 'cannot run without the XAPI plugin',
      mountJob: () => {
        givenPoolOtherConfig({})

        return mountEditOrderJob(TWO_RULES, undefined)
      },
      errorMessage: t('traffic-rules:xapi-plugin-required'),
    },
  ])
})
