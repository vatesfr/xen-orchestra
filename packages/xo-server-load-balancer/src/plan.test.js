import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'

import Plan, { computeAverage, computeAverageCpu, hasValidAverages } from './plan.js'

function createPlan() {
  const plan = new Plan(undefined, undefined, undefined, {})
  return plan
}

const tests = [
  {
    description: 'Finds empty coalitions',
    affinityTags: ['A', 'B'],
    vms: [
      { tags: ['A'] },
      { tags: ['A'] },
      { tags: ['B'] },
      { tags: ['A', 'Z'] },
      { tags: ['B', 'X', 'Y'] },
      { tags: ['X', 'Y'] },
      { tags: ['Z'] },
    ],
    expectedResult: {
      A: ['A'],
      B: ['B'],
    },
  },
  {
    description: 'Finds direct coalitions',
    affinityTags: ['A', 'B', 'C'],
    vms: [{ tags: ['A'] }, { tags: ['A', 'B'] }, { tags: ['B'] }, { tags: ['B', 'A'] }, { tags: ['Y', 'Z'] }],
    expectedResult: {
      A: ['A', 'B'],
      B: ['B', 'A'],
      C: ['C'],
    },
  },
  {
    description: 'Finds indirect coalitions',
    affinityTags: ['A', 'B', 'C'],
    vms: [{ tags: ['A', 'B'] }, { tags: ['B', 'C'] }],
    expectedResult: {
      A: ['A', 'B', 'C'],
      B: ['B', 'A', 'C'],
      C: ['C', 'B', 'A'],
    },
  },
  {
    description: 'Finds complex indirect coalitions',
    affinityTags: ['A', 'B', 'C', 'D'],
    vms: [{ tags: ['A', 'B'] }, { tags: ['C', 'D'] }, { tags: ['B', 'D'] }],
    expectedResult: {
      A: ['A', 'B', 'D', 'C'],
      B: ['B', 'A', 'D', 'C'],
      C: ['C', 'D', 'B', 'A'],
      D: ['D', 'C', 'B', 'A'],
    },
  },
]

describe('Plan', function () {
  const plan = createPlan()

  describe('computeCoalitions', function () {
    for (const test of tests) {
      it(test.description, function () {
        assert.deepEqual(plan._computeCoalitions(test.vms, test.affinityTags), test.expectedResult)
      })
    }
  })
})

describe('computeAverage', function () {
  it('returns undefined when there are no values', function () {
    assert.equal(computeAverage(undefined), undefined)
  })

  it('counts zeros as real values', function () {
    assert.equal(computeAverage([0, 0, 3]), 1)
  })

  it('ignores missing points', function () {
    assert.equal(computeAverage([null, 2, null, 4]), 3)
  })

  it('returns 0 for an idle window, not NaN', function () {
    assert.equal(computeAverage([1, 0, 0], 2), 0)
  })

  it('returns undefined instead of NaN when all points are missing', function () {
    assert.equal(computeAverage([1, null, null], 2), undefined)
  })

  it('only uses the last nPoints values', function () {
    assert.equal(computeAverage([10, 1, 3], 2), 2)
  })

  it('uses all values when nPoints exceeds their count', function () {
    assert.equal(computeAverage([1, 3], 30), 2)
  })
})

describe('computeAverageCpu', function () {
  it('weights hosts by their number of CPUs', function () {
    assert.equal(computeAverageCpu({ a: { cpu: 10, nCpus: 1 }, b: { cpu: 40, nCpus: 2 } }), 30)
  })

  it('ignores hosts with missing stats', function () {
    assert.equal(
      computeAverageCpu({
        a: { cpu: 10, nCpus: 4 },
        noCpu: { cpu: undefined, nCpus: 4 },
        nanCpu: { cpu: NaN, nCpus: 4 },
        noCpus: { cpu: 50, nCpus: 0 },
      }),
      10
    )
  })

  it('returns undefined instead of NaN when no host has stats', function () {
    assert.equal(computeAverageCpu({}), undefined)
    assert.equal(computeAverageCpu({ a: { cpu: undefined, nCpus: 4 } }), undefined)
  })
})

describe('hasValidAverages', function () {
  it('accepts finite values, including 0', function () {
    assert.equal(hasValidAverages({ cpu: 0, memory: 12 }, 'cpu', 'memory'), true)
  })

  it('rejects undefined, NaN or missing values', function () {
    assert.equal(hasValidAverages(undefined, 'cpu'), false)
    assert.equal(hasValidAverages({ cpu: undefined }, 'cpu'), false)
    assert.equal(hasValidAverages({ cpu: NaN }, 'cpu'), false)
    assert.equal(hasValidAverages({ cpu: 1 }, 'cpu', 'memory'), false)
  })
})

describe('_canAccessVmStorage', function () {
  const objects = {
    host: { id: 'host', $poolId: 'pool', $PBDs: ['shared-pbd', 'detached-pbd'] },
    otherPoolHost: { id: 'otherPoolHost', $poolId: 'otherPool', $PBDs: [] },
    'shared-pbd': { id: 'shared-pbd', SR: 'shared-sr', attached: true },
    'detached-pbd': { id: 'detached-pbd', SR: 'detached-sr', attached: false },
    'shared-vdi': { id: 'shared-vdi', $SR: 'shared-sr' },
    'local-vdi': { id: 'local-vdi', $SR: 'local-sr' },
    'detached-vdi': { id: 'detached-vdi', $SR: 'detached-sr' },
    'shared-vbd': { id: 'shared-vbd', VDI: 'shared-vdi' },
    'local-vbd': { id: 'local-vbd', VDI: 'local-vdi' },
    'detached-vbd': { id: 'detached-vbd', VDI: 'detached-vdi' },
    'empty-cd-vbd': { id: 'empty-cd-vbd', VDI: undefined },
    'null-cd-vbd': { id: 'null-cd-vbd', VDI: null },
    'unknown-vdi-vbd': { id: 'unknown-vdi-vbd', VDI: 'unknown-vdi' },
  }
  const plan = new Plan(
    {
      getObject: id => {
        if (objects[id] === undefined) {
          throw new Error(`no such object ${id}`)
        }
        return objects[id]
      },
    },
    undefined,
    undefined,
    {}
  )
  const vm = (...$VBDs) => ({ $poolId: 'pool', $VBDs })

  it('accepts a host which can access all the VM SRs', function () {
    assert.equal(plan._canAccessVmStorage(vm('shared-vbd', 'empty-cd-vbd', 'null-cd-vbd'), 'host'), true)
  })

  it('rejects a host which cannot access one of the VM SRs', function () {
    assert.equal(plan._canAccessVmStorage(vm('shared-vbd', 'local-vbd'), 'host'), false)
  })

  it('rejects a host whose PBD on the VM SR is not attached', function () {
    assert.equal(plan._canAccessVmStorage(vm('detached-vbd'), 'host'), false)
  })

  it('rejects a host when a VM VDI cannot be resolved', function () {
    assert.equal(plan._canAccessVmStorage(vm('shared-vbd', 'unknown-vdi-vbd'), 'host'), false)
  })

  it('rejects a host when a VM VBD cannot be resolved', function () {
    assert.equal(plan._canAccessVmStorage(vm('shared-vbd', 'unknown-vbd'), 'host'), false)
  })

  it('accepts a host in another pool', function () {
    assert.equal(plan._canAccessVmStorage(vm('local-vbd'), 'otherPoolHost'), true)
  })

  it('rejects an unknown host', function () {
    assert.equal(plan._canAccessVmStorage(vm('shared-vbd'), 'unknownHost'), false)
  })
})

describe('_processAffinityTag', function () {
  it('does not free up resources on a new destination the VM cannot be moved to', async function () {
    const GiB = 1024 ** 3
    const plan = new Plan(undefined, undefined, undefined, {})
    const vm = { id: 'vm', name_label: 'vm', tags: ['group'], xenTools: true }

    const crowdedHostIds = []
    const migratedVmIds = []
    plan._isVmInCooldown = () => false
    plan._wouldDeteriorateVmToHostAffinity = () => false
    // the second destination cannot access the VM storage
    plan._canAccessVmStorage = (_, hostId) => hostId !== 'second'
    plan._migrateOtherVms = async ({ crowdedHost }) => {
      crowdedHostIds.push(crowdedHost.id)
      return { promises: [], success: false }
    }
    plan._migrateVmAndUpdateInfos = async ({ vm }) => {
      migratedVmIds.push(vm.id)
    }

    // hosts are picked as destination from the one with the most tagged VMs
    const taggedHosts = {
      hosts: [
        { id: 'source', tagCounts: { group: 1 }, vms: { vm } },
        { id: 'second', tagCounts: { group: 2 }, vms: {} },
        { id: 'first', tagCounts: { group: 3 }, vms: {} },
      ],
    }
    const idToHost = Object.fromEntries(taggedHosts.hosts.map(({ id }) => [id, { id, name_label: id, tags: [] }]))

    const promises = await plan._processAffinityTag({
      tag: 'group',
      coalition: ['group'],
      taggedHosts,
      idToHost,
      vmsAverages: { vm: { cpu: 1, memory: GiB } },
      hostsAverages: {
        source: { cpu: 10, memoryFree: 32 * GiB },
        // both destinations are crowded
        second: { cpu: 10, memoryFree: 0 },
        first: { cpu: 10, memoryFree: 0 },
      },
    })
    await Promise.all(promises)

    assert.deepEqual(crowdedHostIds, ['first'])
    assert.deepEqual(migratedVmIds, [])
  })
})
