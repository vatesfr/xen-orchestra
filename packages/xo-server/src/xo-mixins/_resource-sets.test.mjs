import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { notEnoughResources } from 'xo-common/api-errors.js'

import ResourceSets from './resource-sets.mjs'

const SET_ID = 'resource-set'

const createResourceSets = (limit, permission = 'none') => {
  const resourceSets = new ResourceSets({ apiContext: { permission }, hooks: { on() {} } })
  const sets = new Map([[SET_ID, { id: SET_ID, limits: { cpus: limit } }]])
  resourceSets._store = {
    get: async id => structuredClone(sets.get(id)),
    put: async (id, set) => {
      sets.set(id, set)
    },
  }
  return { getUsage: () => sets.get(SET_ID).limits.cpus.usage, resourceSets }
}

describe('allocateLimitsInResourceSet', function () {
  for (const [title, quantity, expectedUsage] of [
    ['releasing resources', -2, 69],
    ['not requesting more resources', 0, 71],
  ]) {
    it(`accepts ${title} when the resource set is already over its limit`, async function () {
      const { getUsage, resourceSets } = createResourceSets({ total: 16, usage: 71 })
      await resourceSets.allocateLimitsInResourceSet({ cpus: quantity }, SET_ID)
      assert.equal(getUsage(), expectedUsage)
    })
  }

  it('refuses to go over the limit', async function () {
    const { getUsage, resourceSets } = createResourceSets({ total: 16, usage: 14 })
    await assert.rejects(resourceSets.allocateLimitsInResourceSet({ cpus: 4 }, SET_ID), error => {
      assert.ok(notEnoughResources.is(error))
      assert.deepEqual(error.data, [{ resourceSet: SET_ID, resourceType: 'cpus', available: 2, requested: 4 }])
      return true
    })
    assert.equal(getUsage(), 14)
  })

  it('lets admins go over the limit', async function () {
    const { getUsage, resourceSets } = createResourceSets({ total: 16, usage: 14 }, 'admin')
    await resourceSets.allocateLimitsInResourceSet({ cpus: 4 }, SET_ID)
    assert.equal(getUsage(), 18)
  })

  it('clamps usage to 0 when releasing more than the current usage', async function () {
    const { getUsage, resourceSets } = createResourceSets({ total: 16, usage: 0 })
    await resourceSets.allocateLimitsInResourceSet({ cpus: -2 }, SET_ID)
    assert.equal(getUsage(), 0)
  })

  it('clamps usage to 0 when releasing on a limit without an existing entry', async function () {
    const { resourceSets } = createResourceSets({ total: 16, usage: 0 })
    await resourceSets.allocateLimitsInResourceSet({ memory: -1024 }, SET_ID)
    const set = await resourceSets.getResourceSet(SET_ID)
    assert.equal(set.limits.memory.usage, 0)
  })
})
