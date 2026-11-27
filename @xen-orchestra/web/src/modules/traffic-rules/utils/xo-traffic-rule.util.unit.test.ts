import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import {
  getNetworkRules,
  getNewTrafficRulePriority,
  getOrdinalSuffix,
  getTrafficRulePriority,
  getTrafficRulePriorityUpdates,
  getTrafficRuleProtocolLabel,
  rankTrafficRules,
} from '@/modules/traffic-rules/utils/xo-traffic-rule.util.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import {
  createTrafficRule,
  createTrafficRulesTakingEveryPriority,
  createTrafficRulesWithPriorities,
  getTrafficRuleIds,
} from '@/test/create-traffic-rule.ts'

const EN_SUFFIXES = 'one:st, two:nd, few:rd, other:th'
const FR_SUFFIXES = 'one:re, other:e'

describe('getTrafficRulePriority', () => {
  it.each([
    ['returns the priority of the rule', 65000, 65000],
    ['keeps a priority of 0', 0, 0],
    ['defaults to the OpenFlow priority when the rule has none', undefined, 32768],
  ])('%s', (_, priority, expected) => {
    expect(getTrafficRulePriority(createTrafficRule({ priority }))).toBe(expected)
  })
})

describe('getNewTrafficRulePriority', () => {
  // `priorities`: the rules of the network
  it.each([
    ['goes below the OpenFlow default on a network without rules', [], 32758],
    ['goes below the rules without a priority', [undefined], 32758],
    ['goes below the lowest priority of the network', [120, 100], 90],
    ['goes below the lowest priority even when it is above the OpenFlow default', [40000], 39990],
    ['goes down to the lowest allowed priority', [11], 1],
    ['goes below the lowest priority among rules with and without one', [undefined, 40000, 500], 490],
    ['steps down by one when there is no room for a step', [5], 4],
    ['steps down by one to the lowest allowed priority', [2], 1],
    ['returns undefined when a rule already has the lowest allowed priority', [1], undefined],
    ['returns undefined when a rule still has the priority 0 that XAPI reserves', [0], undefined],
  ])('%s', (_, priorities: (number | undefined)[], expected) => {
    expect(getNewTrafficRulePriority(createTrafficRulesWithPriorities(priorities))).toBe(expected)
  })
})

describe('getTrafficRuleProtocolLabel', () => {
  it.each([
    ['returns the protocol alone when the rule has no port', 'ICMP', undefined, 'ICMP'],
    ['appends the port to the protocol', 'TCP', '443', 'TCP:443'],
  ] as const)('%s', (_, protocol, port, expected) => {
    expect(getTrafficRuleProtocolLabel(createTrafficRule({ protocol, port }))).toBe(expected)
  })
})

describe('getNetworkRules', () => {
  const networkA = 'network-a' as FrontXoNetwork['id']
  const networkB = 'network-b' as FrontXoNetwork['id']

  const ruleA1 = createTrafficRule({ id: 'a1', networkId: networkA })
  const ruleB1 = createTrafficRule({ id: 'b1', networkId: networkB })
  const ruleA2 = createTrafficRule({ id: 'a2', networkId: networkA })

  it.each([
    ['keeps only the rules of the given network, in their order', [ruleA1, ruleB1, ruleA2], networkA, [ruleA1, ruleA2]],
    ['returns an empty list when the network has no rule', [ruleA1, ruleA2], networkB, []],
  ])('%s', (_, rules, networkId, expected) => {
    expect(getNetworkRules(rules, networkId)).toEqual(expected)
  })
})

describe('rankTrafficRules', () => {
  const lanNetwork = 'network-1' as FrontXoNetwork['id']
  const dmzNetwork = 'network-2' as FrontXoNetwork['id']
  const otherLanNetwork = 'network-3' as FrontXoNetwork['id']

  const networkLabels = new Map<FrontXoNetwork['id'], string>([
    [lanNetwork, 'LAN'],
    [dmzNetwork, 'DMZ'],
    [otherLanNetwork, 'LAN'],
  ])

  const getNetworkLabel = (networkId: FrontXoNetwork['id']) => networkLabels.get(networkId) ?? ''

  it.each([
    [
      'sorts by descending priority within a network',
      [createTrafficRule({ id: 'low', priority: 100 }), createTrafficRule({ id: 'high', priority: 200 })],
      ['high', 'low'],
    ],
    [
      'places rules without priority at the default priority',
      [
        createTrafficRule({ id: 'below', priority: 100 }),
        createTrafficRule({ id: 'none', priority: undefined }),
        createTrafficRule({ id: 'above', priority: 40000 }),
      ],
      ['above', 'none', 'below'],
    ],
    [
      'keeps input order for rules with equal priority',
      [
        createTrafficRule({ id: 'network' }),
        createTrafficRule({ id: 'vif-a', type: 'VIF', sourceId: 'vif-a' as FrontXoVif['id'] }),
        createTrafficRule({ id: 'vif-b', type: 'VIF', sourceId: 'vif-b' as FrontXoVif['id'] }),
      ],
      ['network', 'vif-a', 'vif-b'],
    ],
    [
      'does not interleave two networks with the same label',
      [
        createTrafficRule({ id: 'n1-low', networkId: lanNetwork, priority: 100 }),
        createTrafficRule({ id: 'n3-high', networkId: otherLanNetwork, priority: 300 }),
        createTrafficRule({ id: 'n1-high', networkId: lanNetwork, priority: 200 }),
      ],
      ['n1-high', 'n1-low', 'n3-high'],
    ],
  ])('%s', (_, rules, expectedIds) => {
    expect(getTrafficRuleIds(rankTrafficRules(rules, getNetworkLabel))).toEqual(expectedIds)
  })

  it('gives distinct ranks to rules with equal priority', () => {
    const rules = [createTrafficRule({ id: 'a' }), createTrafficRule({ id: 'b' })]

    expect(rankTrafficRules(rules, getNetworkLabel).map(rule => rule.rank)).toEqual([1, 2])
  })

  it('groups rules by network label and restarts ranks per network', () => {
    const lan = createTrafficRule({ id: 'lan', networkId: lanNetwork })
    const dmz = createTrafficRule({ id: 'dmz', networkId: dmzNetwork })

    expect(rankTrafficRules([lan, dmz], getNetworkLabel).map(rule => ({ id: rule.id, rank: rule.rank }))).toEqual([
      { id: 'dmz', rank: 1 },
      { id: 'lan', rank: 1 },
    ])
  })

  it('does not mutate the input array', () => {
    const rules = [createTrafficRule({ id: 'low', priority: 100 }), createTrafficRule({ id: 'high', priority: 200 })]

    rankTrafficRules(rules, getNetworkLabel)

    expect(getTrafficRuleIds(rules)).toEqual(['low', 'high'])
  })
})

describe('getTrafficRulePriorityUpdates', () => {
  const ruleA = createTrafficRule({ id: 'a', priority: 300 })
  const ruleB = createTrafficRule({ id: 'b', priority: 200 })
  const ruleC = createTrafficRule({ id: 'c', priority: 100 })
  const ruleD = createTrafficRule({ id: 'd', priority: 50 })

  const getUpdatedRuleIds = (updates: ReturnType<typeof getTrafficRulePriorityUpdates>) =>
    updates?.map(update => update.rule.id)

  it('updates nothing when the order is unchanged', () => {
    expect(getTrafficRulePriorityUpdates([ruleA, ruleB, ruleC], [ruleA, ruleB, ruleC])).toEqual([])
  })

  it('only updates the moved rule, with a priority between its new neighbours', () => {
    const updates = getTrafficRulePriorityUpdates([ruleA, ruleD, ruleB, ruleC], [ruleA, ruleB, ruleC, ruleD])

    expect(getUpdatedRuleIds(updates)).toEqual(['d'])
    expect(updates?.[0].priority).toBeLessThan(300)
    expect(updates?.[0].priority).toBeGreaterThan(200)
  })

  it('never gives a priority a rule of the network missing from the order already has', () => {
    // added on the network while the order was being edited
    const addedRule = createTrafficRule({ id: 'x', priority: 250 })

    const updates = getTrafficRulePriorityUpdates([ruleA, ruleD, ruleB, ruleC], [ruleA, ruleB, ruleC, ruleD, addedRule])

    expect(getUpdatedRuleIds(updates)).toEqual(['d'])
    expect(updates?.[0].priority).not.toBe(250)
  })

  // `priorities`: the rules of the network; `order`: their new order, as indexes; `forbidden`: the priorities no
  // update may give
  it.each([
    [
      'never gives a priority a rule of the network already has',
      [400, 300, 200, 100],
      [1, 3, 0, 2],
      [400, 300, 200, 100],
    ],
    [
      'never gives the default priority while a rule of the network has none',
      [32770, 40000, 32767, undefined],
      [0, 1, 2, 3],
      [32768],
    ],
    ['never gives the priority 0, which XAPI reserves', [3, 10, 20], [0, 1, 2], [0]],
  ])('%s', (_, priorities, order, forbidden) => {
    const rules = createTrafficRulesWithPriorities(priorities)

    const newPriorities = getTrafficRulePriorityUpdates(
      order.map(index => rules[index]),
      rules
    )?.map(update => update.priority)

    forbidden.forEach(priority => expect(newPriorities).not.toContain(priority))
  })

  // `order`: the new order of the first and second rules, as their indexes
  it.each([
    ['gives a priority to the rules that have none', [undefined, undefined], [0, 1]],
    ['renumbers all the rules when there is no room between the kept ones', [1, 0], [1, 0]],
  ])('%s', (_, priorities, order) => {
    const rules = createTrafficRulesWithPriorities(priorities)
    const orderedRules = order.map(index => rules[index])

    const updates = getTrafficRulePriorityUpdates(orderedRules, rules)

    expect(getUpdatedRuleIds(updates)).toEqual(getTrafficRuleIds(orderedRules))
    expect(updates?.[0].priority).toBeGreaterThan(updates?.[1].priority ?? Infinity)
  })

  it('returns undefined when the network has no free priority left', () => {
    const networkRules = createTrafficRulesTakingEveryPriority()

    expect(getTrafficRulePriorityUpdates([networkRules[0], networkRules[1]], networkRules)).toBeUndefined()
  })
})

describe('getOrdinalSuffix', () => {
  it.each([
    [1, 'st'],
    [2, 'nd'],
    [3, 'rd'],
    [4, 'th'],
    [11, 'th'],
    [12, 'th'],
    [13, 'th'],
    [21, 'st'],
    [22, 'nd'],
    [23, 'rd'],
    [101, 'st'],
  ])('returns the English suffix of %i', (position, suffix) => {
    expect(getOrdinalSuffix(EN_SUFFIXES, 'en', position)).toBe(suffix)
  })

  it.each([
    [1, 're'],
    [2, 'e'],
    [21, 'e'],
  ])('returns the French suffix of %i', (position, suffix) => {
    expect(getOrdinalSuffix(FR_SUFFIXES, 'fr', position)).toBe(suffix)
  })

  it.each([
    ['ignores the spaces around the entries', '  one:st ,other:th  ', 'st'],
    ['returns undefined when the message has no suffix for the plural category', 'other:th', undefined],
  ])('%s', (_, suffixes, expected) => {
    expect(getOrdinalSuffix(suffixes, 'en', 1)).toBe(expected)
  })
})
