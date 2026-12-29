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
