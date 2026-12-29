import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'

import PerformancePlan from './performance-plan.js'

const GiB = 1024 * 1024 * 1024

function createHost(id) {
  return { id, name_label: id, $poolId: 'pool', tags: [] }
}

function createVm(id, hostId) {
  return { id, name_label: id, $container: hostId, $poolId: 'pool', tags: [], xenTools: true }
}

// default thresholds: CPU high 76.5%, low 54%
async function optimize({ hostsAverages, vmsAverages }) {
  const plan = new PerformancePlan({ getXapi: () => ({}) }, 'test', ['pool'], {}, { migrationHistory: new Map() })
  const source = createHost('source')
  const destination = createHost('destination')
  const vms = Object.keys(vmsAverages).map(id => createVm(id, source.id))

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
})
