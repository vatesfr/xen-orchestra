import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Readable } from 'node:stream'
import { notEnoughResources } from 'xo-common/api-errors.js'

import IpPools from '../xo-mixins/ip-pools.mjs'
import ResourceSets from '../xo-mixins/resource-sets.mjs'
import { revert } from './vm.mjs'

const IP_POOL_LIMIT = 'ipPool:ip-pool'
const NETWORK_ID = 'network'
const SET_ID = 'resource-set'

const createStore = entries => {
  const values = new Map(Object.entries(entries))
  return {
    createValueStream: () => Readable.from(structuredClone([...values.values()])),
    get: async id => structuredClone(values.get(id)),
    put: async (id, value) => {
      values.set(id, value)
    },
  }
}

// a VM with a snapshot, in a resource set, using the real quota and IP pools mixins
const createApp = async ({
  failingRevert = false,
  limits,
  snapshotCpus = 4,
  snapshotIps = [],
  vmCpus = 4,
  vmIps = [],
}) => {
  const addresses = {}
  const objects = {}
  const xapiObjects = {}
  for (const [id, cpus, ips] of [
    ['vm', vmCpus, vmIps],
    ['snapshot', snapshotCpus, snapshotIps],
  ]) {
    const vifId = `${id}-vif`
    objects[id] = { id, _xapiId: id, resourceSet: SET_ID, VIFs: [vifId] }
    objects[vifId] = { _xapiId: vifId, $network: NETWORK_ID, allowedIpv4Addresses: ips, allowedIpv6Addresses: [] }
    xapiObjects[id] = { $VBDs: [], memory_dynamic_max: 1024, VCPUs_at_startup: cpus }
    xapiObjects[vifId] = { $network: { $id: NETWORK_ID }, VM: id }
    ips.forEach(ip => {
      addresses[ip] ??= {}
    })
  }
  vmIps.forEach(ip => {
    addresses[ip].vifs = ['vm-vif']
  })
  objects.snapshot.$snapshot_of = 'vm'

  const stores = {
    ipPools: createStore({ 'ip-pool': { id: 'ip-pool', addresses, networks: [NETWORK_ID] } }),
    resourceSets: createStore({ [SET_ID]: { id: SET_ID, limits } }),
  }

  const reverted = []
  const xapi = {
    getObject: id => xapiObjects[id],
    revertVm: async id => {
      if (failingRevert) {
        throw new Error('revert failed')
      }
      reverted.push(id)
    },
    xo: { getData: () => SET_ID, setData: async () => {} },
  }

  const startHooks = []
  const app = {
    addConfigManager() {},
    apiContext: { permission: 'none' },
    checkPermissions: async () => {},
    getObject: id => objects[id],
    getStore: async name => stores[name],
    getXapi: () => xapi,
    hooks: { on: (_, hook) => startHooks.push(hook) },
  }
  const resourceSets = new ResourceSets(app)
  for (const name of ['allocateLimitsInResourceSet', 'computeVmResourcesUsage', 'releaseLimitsInResourceSet']) {
    app[name] = (...args) => resourceSets[name](...args)
  }
  const ipPools = new IpPools(app)
  for (const name of ['allocIpAddresses', 'computeVmIpPoolsUsage']) {
    app[name] = (...args) => ipPools[name](...args)
  }
  await Promise.all(startHooks.map(hook => hook()))

  return {
    getUsage: async id => (await resourceSets.getResourceSet(SET_ID)).limits[id].usage,
    revert: () => revert.call(app, { snapshot: objects.snapshot }),
    reverted,
  }
}

describe('vm.revert', function () {
  for (const [title, snapshotCpus, expectedUsage] of [
    ['as many resources as', 4, 71],
    ['fewer resources than', 2, 69],
  ]) {
    it(`reverts to a snapshot using ${title} the VM when the resource set is over its limits`, async function () {
      const { getUsage, revert, reverted } = await createApp({
        limits: { cpus: { total: 16, usage: 71 } },
        snapshotCpus,
      })
      await revert()
      assert.deepEqual(reverted, ['snapshot'])
      assert.equal(await getUsage('cpus'), expectedUsage)
    })
  }

  it('reverts a VM with IP addresses when the resource set is over its IP pool limit', async function () {
    const ips = ['10.0.0.1', '10.0.0.2']
    const { getUsage, revert, reverted } = await createApp({
      limits: { [IP_POOL_LIMIT]: { total: 5, usage: 10 } },
      snapshotIps: ips,
      vmIps: ips,
    })
    await revert()
    assert.deepEqual(reverted, ['snapshot'])
    assert.equal(await getUsage(IP_POOL_LIMIT), 10)
  })

  for (const [resource, limits, params] of [
    ['CPUs', { cpus: { total: 16, usage: 14 } }, { snapshotCpus: 8 }],
    [
      'IP addresses',
      { [IP_POOL_LIMIT]: { total: 1, usage: 1 } },
      { snapshotIps: ['10.0.0.1', '10.0.0.2'], vmIps: ['10.0.0.1'] },
    ],
  ]) {
    it(`refuses to revert to a snapshot whose additional ${resource} do not fit in the resource set`, async function () {
      const { getUsage, revert, reverted } = await createApp({ limits, ...params })
      const [[id, { usage }]] = Object.entries(limits)
      await assert.rejects(revert(), error => notEnoughResources.is(error))
      assert.deepEqual(reverted, [])
      assert.equal(await getUsage(id), usage)
    })
  }

  it('clamps usage to 0 when reverting to a smaller snapshot with a too-low usage counter', async function () {
    const { getUsage, revert, reverted } = await createApp({
      limits: { cpus: { total: 16, usage: 0 } },
      snapshotCpus: 2,
      vmCpus: 4,
    })
    await revert()
    assert.deepEqual(reverted, ['snapshot'])
    assert.equal(await getUsage('cpus'), 0)
  })

  it('restores the usage when the revert fails', async function () {
    const ips = ['10.0.0.1', '10.0.0.2']
    const { getUsage, revert } = await createApp({
      failingRevert: true,
      limits: { cpus: { total: 16, usage: 71 }, [IP_POOL_LIMIT]: { total: 5, usage: 10 } },
      snapshotCpus: 2,
      snapshotIps: ips,
      vmIps: ips,
    })
    await assert.rejects(revert(), { message: 'revert failed' })
    assert.equal(await getUsage('cpus'), 71)
    assert.equal(await getUsage(IP_POOL_LIMIT), 10)
  })
})
