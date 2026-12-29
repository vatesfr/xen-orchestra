import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'

import PerformancePlan from './performance-plan.js'

const GiB = 1024 * 1024 * 1024

// a pool with a source and a destination host, a shared SR, and a local SR on the source host
function createObjects() {
  const objects = {}
  const add = object => {
    objects[object.id] = object
    return object
  }

  for (const hostId of ['source', 'destination']) {
    add({ id: `${hostId}-shared-pbd`, type: 'PBD', host: hostId, SR: 'shared-sr', attached: true })
    add({ id: hostId, name_label: hostId, $poolId: 'pool', tags: [], $PBDs: [`${hostId}-shared-pbd`] })
  }
  add({ id: 'source-local-pbd', type: 'PBD', host: 'source', SR: 'source-local-sr', attached: true })
  objects.source.$PBDs.push('source-local-pbd')

  const addVm = (id, srId) => {
    add({ id: `${id}-vdi`, $SR: srId })
    add({ id: `${id}-vbd`, VDI: `${id}-vdi` })
    return add({
      id,
      name_label: id,
      $container: 'source',
      $poolId: 'pool',
      $VBDs: [`${id}-vbd`],
      tags: [],
      xenTools: true,
    })
  }

  return { objects, addVm }
}

// default thresholds: CPU high 76.5%, low 54%
async function optimize({ hostsAverages, vmsAverages, localVmIds = [] }) {
  const { objects, addVm } = createObjects()
  const xo = {
    getXapi: () => ({}),
    getObject: id => {
      if (objects[id] === undefined) {
        throw new Error(`no such object ${id}`)
      }
      return objects[id]
    },
  }
  const plan = new PerformancePlan(xo, 'test', ['pool'], {}, { migrationHistory: new Map() })
  const source = objects.source
  const destination = objects.destination
  const vms = Object.keys(vmsAverages).map(id => addVm(id, localVmIds.includes(id) ? 'source-local-sr' : 'shared-sr'))

  const migratedVmIds = []
  plan._getAllRunningVms = () => vms
  plan._getVmsAverages = async () => vmsAverages
  plan._migrateVm = async ({ vm }) => {
    migratedVmIds.push(vm.id)
  }

  await plan._optimize({ exceededHost: source, hosts: [destination], hostsAverages })
  return migratedVmIds
}

describe('PerformancePlan._optimize', function () {
  it('does not migrate VMs with missing CPU stats', async function () {
    const migratedVmIds = await optimize({
      hostsAverages: {
        source: { cpu: 80, memoryFree: 10 * GiB },
        destination: { cpu: 10, memoryFree: 10 * GiB },
      },
      vmsAverages: {
        noStats: { cpu: undefined, memory: GiB },
        nanStats: { cpu: NaN, memory: GiB },
        busy: { cpu: 30, memory: GiB },
      },
    })
    assert.deepEqual(migratedVmIds, ['busy'])
  })

  it('stops once the source host is below the low threshold', async function () {
    const migratedVmIds = await optimize({
      hostsAverages: {
        source: { cpu: 80, memoryFree: 10 * GiB },
        destination: { cpu: 10, memoryFree: 10 * GiB },
      },
      vmsAverages: {
        busy: { cpu: 30, memory: GiB },
        idle: { cpu: 0, memory: GiB },
      },
    })
    assert.deepEqual(migratedVmIds, ['busy'])
  })

  it('does not migrate to a host with missing stats', async function () {
    const migratedVmIds = await optimize({
      hostsAverages: {
        source: { cpu: 80, memoryFree: 10 * GiB },
        destination: { cpu: undefined, memoryFree: 10 * GiB },
      },
      vmsAverages: {
        busy: { cpu: 30, memory: GiB },
      },
    })
    assert.deepEqual(migratedVmIds, [])
  })

  it('does not optimize a host with missing stats', async function () {
    const migratedVmIds = await optimize({
      hostsAverages: {
        source: { cpu: 80, memoryFree: NaN },
        destination: { cpu: 10, memoryFree: 10 * GiB },
      },
      vmsAverages: {
        busy: { cpu: 30, memory: GiB },
      },
    })
    assert.deepEqual(migratedVmIds, [])
  })

  it('does not migrate VMs whose storage is not accessible from the destination', async function () {
    const migratedVmIds = await optimize({
      hostsAverages: {
        source: { cpu: 80, memoryFree: 10 * GiB },
        destination: { cpu: 10, memoryFree: 10 * GiB },
      },
      vmsAverages: {
        onLocalStorage: { cpu: 30, memory: GiB },
        onSharedStorage: { cpu: 25, memory: GiB },
      },
      localVmIds: ['onLocalStorage'],
    })
    assert.deepEqual(migratedVmIds, ['onSharedStorage'])
  })
})
