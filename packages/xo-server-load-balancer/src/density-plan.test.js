import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'

import DensityPlan from './density-plan.js'

const GiB = 1024 ** 3
const POOL_ID = 'pool'

const series = value => Array(30).fill(value)

const createHost = (id, { memoryFree, cpu = 5 }) => ({
  id,
  _xapiId: id,
  type: 'host',
  name_label: id,
  $poolId: POOL_ID,
  power_state: 'Running',
  enabled: true,
  powerOnMode: 'wake-on-lan',
  CPUs: { cpu_count: '4' },
  tags: [],
  stats: { cpus: [series(cpu)], memory: series(64 * GiB), memoryFree: series(memoryFree) },
})

const createVm = (id, hostId, { memory, tags = [], cpu = 1 }) => ({
  id,
  _xapiId: id,
  type: 'VM',
  name_label: id,
  $container: hostId,
  power_state: 'Running',
  xenTools: true,
  tags,
  stats: { cpus: [series(cpu)], memory: series(memory) },
})

// Runs a density plan on a fake pool and returns the VMs moved and the hosts shut down.
async function runPlan({ hosts, vms, ignoredVmTags = [], config = {} }) {
  const objects = { [POOL_ID]: { id: POOL_ID, type: 'pool', master: 'master' } }
  for (const object of [...hosts, ...vms]) {
    objects[object.id] = object
  }

  const moved = []
  const shutdown = []
  const xapi = {
    async migrateVm(vmId, _, hostId) {
      moved.push(vmId)
      objects[vmId].$container = hostId
    },
    // like the real method, evacuates all the VMs which are still on the host
    async shutdownHost(hostId) {
      moved.push(...vms.filter(vm => vm.$container === hostId).map(vm => vm.id))
      shutdown.push(hostId)
    },
  }
  const xo = {
    getObject: id => objects[id],
    getObjects: () => objects,
    getXapi: () => xapi,
    getXapiHostStats: async ({ stats }) => ({ stats }),
    getXapiVmStats: async ({ stats }) => ({ stats }),
    tasks: { create: () => ({ run: fn => fn() }) },
  }

  const globalOptions = { ignoredVmTags: new Set(ignoredVmTags), migrationCooldown: 0, migrationHistory: new Map() }
  await new DensityPlan(xo, 'density', [POOL_ID], config, globalOptions, fn => fn()).execute()

  return { moved, shutdown }
}

describe('DensityPlan', function () {
  it('empties and shuts down a host whose VMs fit elsewhere', async function () {
    const result = await runPlan({
      hosts: [createHost('master', { memoryFree: 32 * GiB }), createHost('host1', { memoryFree: 50 * GiB })],
      vms: [createVm('vm1', 'host1', { memory: 4 * GiB })],
      ignoredVmTags: ['pinned'],
    })
    assert.deepEqual(result, { moved: ['vm1'], shutdown: ['host1'] })
  })

  it('does not empty the hosts running a VM with an ignored tag', async function () {
    const result = await runPlan({
      hosts: [
        createHost('master', { memoryFree: 32 * GiB }),
        createHost('host1', { memoryFree: 50 * GiB }),
        createHost('host2', { memoryFree: 50 * GiB }),
      ],
      vms: [
        createVm('vm1', 'host1', { memory: 4 * GiB }),
        createVm('ignored1', 'host1', { memory: 4 * GiB, tags: ['pinned'] }),
        createVm('ignored2', 'host2', { memory: 4 * GiB, tags: ['pinned'] }),
      ],
      ignoredVmTags: ['pinned'],
    })
    assert.deepEqual(result, { moved: [], shutdown: [] })
  })

  it('empties a host even if a previous one could not be emptied', async function () {
    const result = await runPlan({
      hosts: [
        createHost('master', { memoryFree: 12 * GiB }),
        createHost('host1', { memoryFree: 3 * GiB }),
        createHost('host2', { memoryFree: 2 * GiB }),
      ],
      vms: [
        // both would only fit on the master, which has room for a single one
        createVm('vm1', 'host1', { memory: 9 * GiB }),
        createVm('vm2', 'host1', { memory: 8 * GiB }),
        createVm('vm3', 'host2', { memory: 8 * GiB }),
      ],
    })
    assert.deepEqual(result, { moved: ['vm3'], shutdown: ['host2'] })
  })

  it('does not empty a host running a VM without stats', async function () {
    const result = await runPlan({
      hosts: [createHost('master', { memoryFree: 32 * GiB }), createHost('host1', { memoryFree: 50 * GiB })],
      vms: [
        createVm('vm1', 'host1', { memory: 4 * GiB }),
        createVm('noStats', 'host1', { memory: 4 * GiB, cpu: null }),
      ],
    })
    assert.deepEqual(result, { moved: [], shutdown: [] })
  })

  it('does not migrate VMs to a host without stats', async function () {
    const result = await runPlan({
      hosts: [createHost('master', { memoryFree: 32 * GiB, cpu: null }), createHost('host1', { memoryFree: 50 * GiB })],
      vms: [createVm('vm1', 'host1', { memory: 4 * GiB })],
    })
    assert.deepEqual(result, { moved: [], shutdown: [] })
  })

  it('does not migrate a VM without stats to satisfy affinity', async function () {
    const run = noStatsCpu =>
      runPlan({
        hosts: [
          createHost('master', { memoryFree: 2 * GiB }),
          // the affinity destination is the host with the least free memory
          createHost('host1', { memoryFree: 3 * GiB }),
          createHost('host2', { memoryFree: 4 * GiB }),
        ],
        vms: [
          createVm('vm1', 'host1', { memory: GiB, tags: ['group'] }),
          createVm('vm2', 'host2', { memory: GiB, tags: ['group'], cpu: noStatsCpu }),
        ],
        config: { affinityTags: ['group'] },
      })

    assert.ok((await run(1)).moved.includes('vm2'), 'control: VM with stats is migrated')
    assert.ok(!(await run(null)).moved.includes('vm2'), 'VM without stats is not migrated')
  })
})
