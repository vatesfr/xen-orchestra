import assert from 'assert/strict'
import test from 'node:test'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'
import { incorrectState } from 'xo-common/api-errors.js'

import poolMethods from './pool.mjs'
import { noopRpuRecorder } from '../../_rpuRecovery.mjs'

const { describe, it } = test

const HOST_CAPACITY = 100

// Fake XAPI modelling only what the migrate back phase depends on: where the
// VMs run, and how much memory is left on each host.
class FakeXapi {
  // vmMemoriesByHost: memory of the VMs initially running on each host
  //
  // memoryTakenByHostAfterReboots: memory each host loses to something else
  // once the whole pool has rebooted, ie during the migrate back phase
  //
  // vmsDestroyedAfterReboots: VMs which disappear once the whole pool has
  // rebooted, as if an operator had destroyed them during the run
  constructor(vmMemoriesByHost, memoryTakenByHostAfterReboots = [], vmsDestroyedAfterReboots = []) {
    this.hosts = []
    this.vms = []
    vmMemoriesByHost.forEach((memories, i) => {
      const letter = String.fromCharCode(65 + i)
      const host = {
        $type: 'host',
        $ref: `OpaqueRef:host-${letter}`,
        $id: `host-${letter}`,
        uuid: `host-${letter}`,
        name_label: `host ${letter}`,
        metrics: `OpaqueRef:metrics-${letter}`,
        $metrics: { live: true },
        enabled: true,
        current_operations: {},
        other_config: { agent_start_time: '0' },
        $call: async method => {
          if (method === 'get_vms_which_prevent_evacuation') {
            return {}
          }
          if (method !== 'assert_can_evacuate') {
            throw new Error(`unexpected host.$call ${method}`)
          }
        },
      }
      this.hosts.push(host)
      memories.forEach((memory, j) => {
        const id = `${letter.toLowerCase()}${j + 1}`
        this.vms.push({
          $type: 'VM',
          $ref: `OpaqueRef:vm-${id}`,
          $id: `vm-${id}`,
          uuid: `vm-${id}`,
          name_label: `vm ${id}`,
          power_state: 'Running',
          is_control_domain: false,
          memory,
          $resident_on: host,
        })
      })
    })

    this.homeOf = new Map(this.vms.map(vm => [vm.uuid, vm.$resident_on.uuid]))
    this.objects = { all: [...this.hosts, ...this.vms] }
    this.pool = {
      uuid: 'pool-1',
      master: this.hosts[0].$ref,
      ha_enabled: false,
      other_config: {},
      update_other_config: async () => {},
    }
    this._restartHostTimeout = 60e3
    this._vmShutdownTimeout = 60e3

    this._memoryTakenByHost = memoryTakenByHostAfterReboots
    this._vmsDestroyedAfterReboots = vmsDestroyedAfterReboots
    this._nReboots = 0

    // migrations back, the evacuations go through clearHost
    this.nMigrations = 0
  }

  _find(key) {
    return this.getObject(key)
  }

  _residentVms(host) {
    return this.vms.filter(vm => vm.$resident_on === host)
  }

  _free(host) {
    const taken = this._nReboots < this.hosts.length ? 0 : (this._memoryTakenByHost[this.hosts.indexOf(host)] ?? 0)
    return HOST_CAPACITY - this._residentVms(host).reduce((sum, vm) => sum + vm.memory, 0) - taken
  }

  // VMs which are not running on the host they started the run on
  strayedVms() {
    return this.vms.filter(vm => vm.$resident_on.uuid !== this.homeOf.get(vm.uuid)).map(vm => vm.uuid)
  }

  // same contract as xen-api: only throws when no default value is passed
  getObject(key, defaultValue) {
    const object = [...this.hosts, ...this.vms].find(_ => _.uuid === key || _.$ref === key)
    if (object === undefined && arguments.length < 2) {
      throw new Error(`no such object ${key}`)
    }
    return object ?? defaultValue
  }

  async getField(type, ref, field) {
    assert.equal(type, 'host')
    assert.equal(field, 'resident_VMs')
    return this._residentVms(this._find(ref)).map(vm => vm.$ref)
  }

  async barrier() {}

  // xen-api resolves it when the connection is lost
  disconnected = new Promise(() => {})

  async _waitObjectState() {}

  async call(method) {
    if (method !== 'host.get_servertime') {
      throw new Error(`unexpected call ${method}`)
    }
    return '0'
  }

  async callAsync(method) {
    if (method !== 'host.reboot') {
      throw new Error(`unexpected callAsync ${method}`)
    }
    this._nReboots++
    if (this._nReboots === this.hosts.length) {
      this.vms = this.vms.filter(vm => !this._vmsDestroyedAfterReboots.includes(vm.uuid))
    }
  }

  // host.evacuate. XAPI does its own placement, this is an approximation: pack
  // each VM onto the emptiest host with enough memory
  async clearHost(host) {
    for (const vm of this._residentVms(host)) {
      const target = this.hosts
        .filter(_ => _ !== host && this._free(_) >= vm.memory)
        .sort((a, b) => this._free(b) - this._free(a))[0]
      if (target === undefined) {
        throw Object.assign(new Error('CANNOT_EVACUATE_HOST'), { code: 'CANNOT_EVACUATE_HOST' })
      }
      vm.$resident_on = target
    }
  }

  async migrateVm(vmId, xapi, hostId) {
    this.nMigrations++
    const vm = this._find(vmId)
    const target = this._find(hostId)
    if (this._free(target) < vm.memory) {
      throw Object.assign(new Error(`HOST_NOT_ENOUGH_FREE_MEMORY ${vm.uuid} -> ${target.uuid}`), {
        code: 'HOST_NOT_ENOUGH_FREE_MEMORY',
        params: [target.$ref, vm.$ref],
      })
    }
    vm.$resident_on = target
  }
}

// the mixin reaches its own methods through `this`
Object.setPrototypeOf(FakeXapi.prototype, poolMethods)

// records the changes of the pool settings, and what the recorder is told
// about them and about the hosts
const settingsSpy = xapi => {
  const events = []
  xapi.pool.update_other_config = async (key, value) => events.push(['other_config', key, value])
  const call = xapi.call.bind(xapi)
  xapi.call = async (method, ...args) =>
    method === 'pool.disable_ha' || method === 'pool.enable_ha'
      ? events.push(['call', method, ...args])
      : call(method, ...args)
  // the heartbeat SRs of the tests
  const getObject = xapi.getObject.bind(xapi)
  xapi.getObject = (key, ...rest) => (key === 'sr-1' ? { $ref: 'OpaqueRef:sr-1' } : getObject(key, ...rest))
  const recorder = {
    ...noopRpuRecorder,
    async settingChangedByRun(name, value) {
      events.push(['record', name, value])
    },
    settingRestored(name) {
      events.push(['restored', name])
    },
    hostStarting(hostId, agentStartTime, enabled) {
      events.push(['hostStarting', hostId, enabled])
    },
  }
  return { events, recorder, xapi }
}

// records only the step transitions and the VM conflicts, the rest of the
// recorder is a no-op
const stepSpyRecorder = () => {
  const steps = []
  const record = status => (hostId, name) => steps.push({ status, hostId, name })
  const spy = {
    ...noopRpuRecorder,
    steps,
    setVmConflicts: vmConflicts => {
      spy.vmConflicts = vmConflicts
    },
    stepRunning: record('running'),
    stepObserved: record('observed'),
    stepNotNeeded: record('not-needed'),
    stepFailed: record('failed'),
  }
  return spy
}

const rollingPoolReboot = async (xapi, options) => {
  const events = []
  const parentTask = new Task({
    properties: { name: 'rolling pool reboot', progress: 0 },
    onProgress: event => events.push(event),
  })

  let error
  await parentTask.run(async () => {
    try {
      await poolMethods.rollingPoolReboot.call(xapi, parentTask, options)
    } catch (err) {
      error = err
    }
  })

  const strandedVms = events.findLast(_ => _.type === 'property' && _.name === 'strandedVms')?.value ?? []
  const vmsLeftAlone = events.findLast(_ => _.type === 'property' && _.name === 'vmsLeftAlone')?.value ?? []
  const taskNames = events.filter(_ => _.type === 'start').map(_ => _.properties.name)
  return { error, strandedVms, taskNames, vmsLeftAlone }
}

describe('rollingPoolReboot', function () {
  it('brings every VM back to the host it was running on', async function () {
    const xapi = new FakeXapi([
      [30, 30],
      [30, 30],
      [30, 30],
      [30, 30],
    ])

    const { error } = await rollingPoolReboot(xapi)

    assert.equal(error, undefined)
    assert.deepEqual(xapi.strayedVms(), [])
  })

  it('retries the migrations rejected for lack of memory', async function () {
    // host B is only freed by the migrations of the hosts handled after it, so
    // its second VM is rejected on the first pass whatever the order of hosts
    const xapi = new FakeXapi([[30], [40, 40], [10], [10]])

    const { error } = await rollingPoolReboot(xapi)

    assert.equal(error, undefined)
    assert.deepEqual(xapi.strayedVms(), [])
  })

  it('reports the VMs it could not bring back instead of failing the whole run', async function () {
    // 45 units of host B are taken while the pool reboots: its own VMs no
    // longer fit, and no retry can ever change that
    const xapi = new FakeXapi(
      [
        [30, 30],
        [30, 30],
        [30, 30],
        [30, 30],
      ],
      [0, 45]
    )

    const recorder = stepSpyRecorder()
    const { error, strandedVms } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.deepEqual(strandedVms.map(_ => _.vmId).sort(), ['vm-a2', 'vm-b1', 'vm-b2'])
    for (const strandedVm of strandedVms) {
      assert.equal(strandedVm.code, 'HOST_NOT_ENOUGH_FREE_MEMORY')
      assert.equal(strandedVm.hostId, xapi.homeOf.get(strandedVm.vmId))
    }

    // the recovery record must show the hosts whose VMs are not back, and only
    // once the retry passes have given up on them
    const failed = recorder.steps.filter(_ => _.status === 'failed' && _.name === 'restoreVms')
    assert.deepEqual([...new Set(failed.map(_ => _.hostId))].sort(), ['host-A', 'host-B'])
  })

  it('skips the VMs destroyed while the pool was rebooting', async function () {
    const xapi = new FakeXapi(
      [
        [30, 30],
        [30, 30],
        [30, 30],
        [30, 30],
      ],
      [],
      ['vm-a2']
    )

    const recorder = stepSpyRecorder()

    const { error, strandedVms, vmsLeftAlone } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.deepEqual(strandedVms, [])
    assert.deepEqual(xapi.strayedVms(), [])
    assert.deepEqual(vmsLeftAlone, [{ hostId: 'host-A', vmId: 'vm-a2', vmName: undefined, powerState: undefined }])
    assert.deepEqual(recorder.vmConflicts, [{ vmId: 'vm-a2', vmName: undefined, hostId: 'host-A', reason: 'deleted' }])
  })

  it('leaves the VMs halted during the run where they are, and reports them', async function () {
    const xapi = new FakeXapi([[30], [30], [30]])
    const callAsync = xapi.callAsync.bind(xapi)
    xapi.callAsync = async (...args) => {
      await callAsync(...args)
      // halted by an operator away from its host, before the migrate back
      if (xapi._nReboots === xapi.hosts.length) {
        Object.assign(xapi.getObject('vm-a1'), { power_state: 'Halted', $resident_on: xapi.hosts[1] })
      }
    }
    const recorder = stepSpyRecorder()

    const { error, strandedVms, vmsLeftAlone } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.deepEqual(strandedVms, [])
    assert.deepEqual(xapi.strayedVms(), ['vm-a1'])
    assert.deepEqual(vmsLeftAlone, [{ hostId: 'host-A', vmId: 'vm-a1', vmName: 'vm a1', powerState: 'Halted' }])
    assert.ok(!recorder.steps.some(_ => _.status === 'failed'))
    // still a conflict to show: the run did not bring it home
    assert.deepEqual(recorder.vmConflicts, [{ vmId: 'vm-a1', vmName: 'vm a1', hostId: 'host-A', reason: 'stopped' }])
  })

  it('records every VM a host could not get back in its restoreVms failure', async function () {
    // host B has room for none of its VMs once the pool has rebooted
    const xapi = new FakeXapi(
      [
        [20, 20],
        [20, 20],
      ],
      [0, 90]
    )
    const errors = []
    const recorder = stepSpyRecorder()
    recorder.stepFailed = (hostId, name, error) => errors.push([hostId, error.message])

    await rollingPoolReboot(xapi, { recorder })

    assert.deepEqual(
      errors.map(([hostId]) => hostId),
      ['host-B']
    )
    assert.match(errors[0][1], /vm-b1.*vm-b2/)
    assert.deepEqual(
      recorder.vmConflicts.map(({ vmId, vmName, hostId, reason }) => ({ vmId, vmName, hostId, reason })),
      [
        { vmId: 'vm-b1', vmName: 'vm b1', hostId: 'host-B', reason: 'migration-failed' },
        { vmId: 'vm-b2', vmName: 'vm b2', hostId: 'host-B', reason: 'migration-failed' },
      ]
    )
    assert.match(recorder.vmConflicts[0].message, /HOST_NOT_ENOUGH_FREE_MEMORY/)
  })

  it('persists the settings it changes before changing them, and how each host was before', async function () {
    const { events, recorder, xapi } = settingsSpy(new FakeXapi([[30], [30]]))
    xapi.pool.ha_enabled = true
    xapi.pool.$ha_statefiles = [{ SR: 'OpaqueRef:sr-1', $SR: { uuid: 'sr-1' } }]
    xapi.pool.ha_configuration = { timeout: '60' }
    xapi.pool.other_config.auto_poweron = 'true'
    // disabled by the operator before the run
    xapi.hosts[1].enabled = false

    const { error } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.deepEqual(events, [
      ['record', 'ha', { srs: ['sr-1'], configuration: { timeout: '60' } }],
      ['call', 'pool.disable_ha'],
      ['record', 'autoPowerOn', undefined],
      ['other_config', 'auto_poweron', 'false'],
      ['hostStarting', 'host-A', true],
      ['hostStarting', 'host-B', false],
      ['other_config', 'auto_poweron', 'true'],
      ['restored', 'autoPowerOn'],
      ['call', 'pool.enable_ha', ['OpaqueRef:sr-1'], { timeout: '60' }],
      ['restored', 'ha'],
    ])
  })

  it('leaves in the record a setting it could not restore', async function () {
    const { events, recorder, xapi } = settingsSpy(new FakeXapi([[30], [30]]))
    xapi.pool.ha_enabled = true
    xapi.pool.$ha_statefiles = [{ SR: 'OpaqueRef:sr-1', $SR: { uuid: 'sr-1' } }]
    xapi.pool.ha_configuration = {}
    const call = xapi.call
    xapi.call = async (method, ...args) => {
      const result = await call(method, ...args)
      if (method === 'pool.enable_ha') {
        throw new Error('SR_NOT_ATTACHED')
      }
      return result
    }

    const { error } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.equal(events.at(-1)[1], 'pool.enable_ha')
    assert.ok(!events.some(([name]) => name === 'restored'))
  })

  it('restores HA even when disabling it failed', async function () {
    const { events, recorder, xapi } = settingsSpy(new FakeXapi([[30], [30]]))
    xapi.pool.ha_enabled = true
    xapi.pool.$ha_statefiles = [{ SR: 'OpaqueRef:sr-1', $SR: { uuid: 'sr-1' } }]
    xapi.pool.ha_configuration = {}
    const call = xapi.call
    xapi.call = async (method, ...args) => {
      const result = await call(method, ...args)
      if (method === 'pool.disable_ha') {
        throw new Error('XAPI timeout')
      }
      return result
    }

    const { error } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error?.message, 'XAPI timeout')
    assert.deepEqual(events, [
      ['record', 'ha', { srs: ['sr-1'], configuration: {} }],
      ['call', 'pool.disable_ha'],
      ['call', 'pool.enable_ha', ['OpaqueRef:sr-1'], {}],
      ['restored', 'ha'],
    ])
  })

  it('restores auto power on even when disabling it failed', async function () {
    const { events, recorder, xapi } = settingsSpy(new FakeXapi([[30], [30]]))
    xapi.pool.other_config.auto_poweron = 'true'
    xapi.pool.update_other_config = async (key, value) => {
      events.push(['other_config', key, value])
      if (value === 'false') {
        throw new Error('XAPI timeout')
      }
    }

    const { error } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error?.message, 'XAPI timeout')
    assert.deepEqual(events, [
      ['record', 'autoPowerOn', undefined],
      ['other_config', 'auto_poweron', 'false'],
      ['other_config', 'auto_poweron', 'true'],
      ['restored', 'autoPowerOn'],
    ])
  })

  it('does not migrate the VMs back when the pool opted out', async function () {
    const xapi = new FakeXapi([
      [30, 30],
      [30, 30],
      [30, 30],
      [30, 30],
    ])
    xapi.pool.other_config['xo:rpuMigrateVmsBack'] = 'false'

    const recorder = stepSpyRecorder()
    const { error, taskNames } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.equal(xapi.nMigrations, 0)
    assert.notDeepEqual(xapi.strayedVms(), [])

    // the skipped phase leaves a trace, otherwise it cannot be told apart from
    // a run which died before reaching it
    assert.ok(taskNames.includes('Skip migrating VMs back'))
    assert.ok(!taskNames.includes('Migrate VMs back'))
    // nothing was expected to come home: the conflicts of a previous attempt
    // must not fail this run
    assert.deepEqual(recorder.vmConflicts, [])

    // a skipped phase must not leave `restoreVms` pending, otherwise the
    // recovery record shows a finished run as still running
    const notNeeded = recorder.steps.filter(_ => _.status === 'not-needed' && _.name === 'restoreVms')
    assert.deepEqual(
      notNeeded.map(_ => _.hostId).sort(),
      xapi.hosts.map(_ => _.uuid)
    )
  })

  describe('afterHostIsBack', function () {
    // evacuations, reboots and calls of the hook, in order
    const spyXapi = xapi => {
      const events = []
      const clearHost = xapi.clearHost.bind(xapi)
      xapi.clearHost = async host => {
        events.push(`evacuate ${host.uuid}`)
        return clearHost(host)
      }
      const callAsync = xapi.callAsync.bind(xapi)
      xapi.callAsync = async (method, hostRef) => {
        events.push(`reboot ${xapi.getObject(hostRef).uuid}`)
        return callAsync(method, hostRef)
      }
      return events
    }

    it('runs once every host is back, the last one included, before the next evacuation', async function () {
      const xapi = new FakeXapi([[30], [30]])
      const events = spyXapi(xapi)

      const { error } = await rollingPoolReboot(xapi, {
        afterHostIsBack: async host => events.push(`back ${host.uuid}`),
      })

      assert.equal(error, undefined)
      assert.deepEqual(events, [
        'evacuate host-A',
        'reboot host-A',
        'back host-A',
        'evacuate host-B',
        'reboot host-B',
        'back host-B',
      ])
    })

    it('does not run for a host which is not rebooted', async function () {
      const xapi = new FakeXapi([[30], [30]])
      const events = spyXapi(xapi)

      const { error } = await rollingPoolReboot(xapi, {
        afterHostIsBack: async host => events.push(`back ${host.uuid}`),
        ignoreHost: host => host.uuid === 'host-A',
      })

      assert.equal(error, undefined)
      assert.deepEqual(events, ['evacuate host-B', 'reboot host-B', 'back host-B'])
    })

    it('stops the run before the next evacuation when it fails', async function () {
      const xapi = new FakeXapi([[30], [30]])
      const events = spyXapi(xapi)
      const recorder = stepSpyRecorder()

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        afterHostIsBack: async () => {
          throw new Error('LINSTOR is not healthy')
        },
      })

      assert.equal(error?.message, 'LINSTOR is not healthy')
      assert.deepEqual(events, ['evacuate host-A', 'reboot host-A'])
      // the host did reboot: the record must not tell otherwise
      assert.ok(recorder.steps.some(_ => _.status === 'observed' && _.hostId === 'host-A' && _.name === 'reboot'))
    })

    it('ends the progress of the run at 100', async function () {
      const xapi = new FakeXapi([[30], [30]])
      const progress = []
      const parentTask = new Task({
        properties: { name: 'rolling pool reboot', progress: 0 },
        onProgress: event => {
          if (event.type === 'property' && event.id === parentTask.id && event.name === 'progress') {
            progress.push(event.value)
          }
        },
      })

      await parentTask.run(() =>
        poolMethods.rollingPoolReboot.call(xapi, parentTask, { afterHostIsBack: async () => {} })
      )

      assert.equal(progress.at(-1), 100)
      assert.ok(
        progress.every(value => value <= 100),
        `${progress}`
      )
    })
  })

  describe('resume', function () {
    // records which hosts the run touches and what it writes to the record
    const spyXapi = xapi => {
      const touched = []
      const clearHost = xapi.clearHost.bind(xapi)
      xapi.clearHost = async host => {
        touched.push(['evacuate', host.uuid])
        return clearHost(host)
      }
      const callAsync = xapi.callAsync.bind(xapi)
      xapi.callAsync = async (method, ref, ...args) => {
        touched.push([method, xapi.getObject(ref).uuid])
        return callAsync(method, ref, ...args)
      }
      return touched
    }
    const planSpyRecorder = () => {
      const recorder = stepSpyRecorder()
      recorder.calls = []
      recorder.setPlan = plan => recorder.calls.push(['setPlan', plan])
      recorder.hostStarting = hostId => recorder.calls.push(['hostStarting', hostId])
      recorder.hostSkipped = hostId => recorder.calls.push(['hostSkipped', hostId])
      return recorder
    }

    it('leaves the done hosts alone and brings every VM back to its host of the first attempt', async function () {
      const xapi = new FakeXapi([
        [30, 30],
        [30, 30],
        [30, 30],
      ])
      const vmHomeById = Object.fromEntries(xapi.homeOf)
      // first attempt: host A done, host B stopped in the middle of its
      // evacuation, host A's VMs not migrated back yet
      const [hostA, hostB, hostC] = xapi.hosts
      const vm = uuid => xapi.getObject(uuid)
      vm('vm-a1').$resident_on = hostB
      vm('vm-a2').$resident_on = hostC
      vm('vm-b1').$resident_on = hostA
      hostB.enabled = false
      // started after the first attempt: unknown to the record
      delete vmHomeById['vm-c2']

      const touched = spyXapi(xapi)
      const recorder = planSpyRecorder()
      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        resume: {
          doneHostIds: new Set(['host-A']),
          hostOrder: ['host-A', 'host-B', 'host-C'],
          vmHomeById,
          haltedPinnedVms: {},
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(touched, [
        ['evacuate', 'host-B'],
        ['host.reboot', 'host-B'],
        ['evacuate', 'host-C'],
        ['host.reboot', 'host-C'],
      ])
      assert.deepEqual(xapi.strayedVms(), [])
      // the done host keeps its steps, and the record keeps the placement of
      // the first attempt
      assert.deepEqual(recorder.calls, [
        ['setPlan', { hostOrder: ['host-A', 'host-B', 'host-C'], vmHomeById: Object.fromEntries(xapi.homeOf) }],
        ['hostStarting', 'host-B'],
        ['hostStarting', 'host-C'],
      ])
      assert.ok(recorder.steps.some(_ => _.hostId === 'host-A' && _.name === 'restoreVms' && _.status === 'observed'))
    })

    it('leaves the pinned VMs a previous attempt halted to their restart, not to the migrate back', async function () {
      const xapi = new FakeXapi([[30], [30], [30]])
      xapi.getObject('vm-a1').power_state = 'Halted'

      const { error, vmsLeftAlone } = await rollingPoolReboot(xapi, {
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-B', 'host-C'],
          vmHomeById: Object.fromEntries(xapi.homeOf),
          // vm-b1 was started again by an operator since
          haltedPinnedVms: { 'vm-a1': 'host-A', 'vm-b1': 'host-B' },
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(vmsLeftAlone, [])
      assert.equal(xapi.getObject('vm-b1').$resident_on.uuid, 'host-B')
    })

    it('handles the hosts in the order of the first attempt', async function () {
      const xapi = new FakeXapi([[10], [10], [10]])
      const recorder = planSpyRecorder()

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-C', 'host-B'],
          vmHomeById: {},
          haltedPinnedVms: {},
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(
        recorder.calls.filter(([name]) => name === 'hostStarting').map(([, hostId]) => hostId),
        ['host-A', 'host-C', 'host-B']
      )
    })

    it('handles first the hosts to reboot first, then the master', async function () {
      const xapi = new FakeXapi([[10], [10], [10]])
      const recorder = planSpyRecorder()

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        rebootFirst: host => host.uuid === 'host-C',
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-B', 'host-C'],
          vmHomeById: {},
          haltedPinnedVms: {},
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(
        recorder.calls.filter(([name]) => name === 'hostStarting').map(([, hostId]) => hostId),
        ['host-C', 'host-A', 'host-B']
      )
      // the order a later resume follows
      assert.deepEqual(recorder.calls.find(([name]) => name === 'setPlan')[1].hostOrder, ['host-C', 'host-A', 'host-B'])
    })

    it('keeps the order of the hosts to reboot first on a later resume', async function () {
      const xapi = new FakeXapi([[10], [10], [10], [10]])
      const recorder = planSpyRecorder()
      const hostOrder = ['host-C', 'host-D', 'host-A', 'host-B']

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        rebootFirst: host => host.uuid === 'host-C' || host.uuid === 'host-D',
        resume: { doneHostIds: new Set(), hostOrder, vmHomeById: {}, haltedPinnedVms: {} },
      })

      assert.equal(error, undefined)
      assert.deepEqual(
        recorder.calls.filter(([name]) => name === 'hostStarting').map(([, hostId]) => hostId),
        hostOrder
      )
      assert.deepEqual(recorder.calls.find(([name]) => name === 'setPlan')[1].hostOrder, hostOrder)
    })

    it('checks the evacuation precondition of the remaining hosts only right before evacuating them', async function () {
      const xapi = new FakeXapi([[10], [10], [10]])
      const calls = []
      for (const host of xapi.hosts) {
        host.$call = async method => {
          calls.push([method, host.uuid])
          // not enough memory while the host disabled by the previous attempt
          // is still out of the pool
          if (method === 'get_vms_which_prevent_evacuation' && host.uuid === 'host-C') {
            return { 'OpaqueRef:vm-c1': ['HOST_NOT_ENOUGH_FREE_MEMORY'] }
          }
          return {}
        }
      }

      const { error } = await rollingPoolReboot(xapi, {
        resume: {
          doneHostIds: new Set(['host-A']),
          hostsStarted: true,
          hostOrder: ['host-A', 'host-B', 'host-C'],
          vmHomeById: {},
          haltedPinnedVms: {},
        },
      })

      assert.equal(error, undefined)
      assert.ok(!calls.some(([, hostId]) => hostId === 'host-A'))
      assert.deepEqual(
        calls.filter(([, hostId]) => hostId === 'host-C'),
        [
          ['get_vms_which_prevent_evacuation', 'host-C'],
          ['assert_can_evacuate', 'host-C'],
        ]
      )
    })

    // XAPI refuses the evacuation while a VM of the host has an operation
    // running, e.g. a migration started by the interrupted attempt
    //
    // XAPI gives the reasons as a single parameter: one `code,param,...` per VM, joined by `|`
    const cannotEvacuate = (...reasons) =>
      Object.assign(new Error('CANNOT_EVACUATE_HOST'), {
        code: 'CANNOT_EVACUATE_HOST',
        params: [reasons.join('|')],
      })
    const OPERATION_IN_PROGRESS = 'OTHER_OPERATION_IN_PROGRESS,VM,OpaqueRef:vm-b1,pool_migrate,OpaqueRef:task-1'
    const operationInProgress = () =>
      cannotEvacuate(
        OPERATION_IN_PROGRESS,
        'OTHER_OPERATION_IN_PROGRESS,VM,OpaqueRef:vm-b2,pool_migrate,OpaqueRef:task-2'
      )
    const resumeOnHostB = () => ({
      doneHostIds: new Set(['host-A']),
      hostsStarted: true,
      hostOrder: ['host-A', 'host-B'],
      vmHomeById: {},
      haltedPinnedVms: {},
    })

    it('waits for the evacuation an interrupted attempt left running on the host before checking it again', async function () {
      const xapi = new FakeXapi([[10], [10]])
      const [, hostB] = xapi.hosts
      hostB.current_operations = { 'OpaqueRef:task-1': 'evacuate' }
      const events = []
      xapi._waitObjectState = async (id, predicate) => {
        if (id === hostB.uuid && 'OpaqueRef:task-1' in hostB.current_operations && !predicate(hostB)) {
          hostB.current_operations = {}
          assert.ok(predicate(hostB))
          events.push('evacuation over')
        }
      }
      const $call = hostB.$call
      hostB.$call = async method => {
        if (method === 'assert_can_evacuate') {
          events.push(method)
        }
        return $call(method)
      }

      const { error } = await rollingPoolReboot(xapi, { resume: resumeOnHostB() })

      assert.equal(error, undefined)
      assert.deepEqual(events, ['evacuation over', 'assert_can_evacuate'])
    })

    it('fails instead of waiting forever for that evacuation when the connection to the pool is lost', async function () {
      const xapi = new FakeXapi([[10], [10]])
      const [, hostB] = xapi.hosts
      hostB.current_operations = { 'OpaqueRef:task-1': 'evacuate' }
      // xo-server replaces a lost connection with a new Xapi: this one gets no more events
      xapi._waitObjectState = async id => {
        if (id === hostB.uuid) {
          return new Promise(() => {})
        }
      }
      xapi.disconnected = Promise.resolve()
      const checks = []
      const $call = hostB.$call
      hostB.$call = async method => {
        if (method === 'assert_can_evacuate') {
          checks.push(method)
        }
        return $call(method)
      }

      const { error } = await rollingPoolReboot(xapi, { resume: resumeOnHostB() })

      assert.match(error?.message ?? '', /connection to the pool was lost/)
      assert.deepEqual(checks, [])
    })

    it('waits for the operations an interrupted attempt left running on the VMs of the host to evacuate', async function (t) {
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const xapi = new FakeXapi([[10], [10]])
      const [, hostB] = xapi.hosts
      let nRefusals = 3
      const $call = hostB.$call
      hostB.$call = async method => {
        if (method === 'assert_can_evacuate' && nRefusals > 0) {
          nRefusals--
          throw operationInProgress()
        }
        return $call(method)
      }

      const ticker = setInterval(() => t.mock.timers.tick(10e3), 1)
      const { error } = await rollingPoolReboot(xapi, { resume: resumeOnHostB() }).finally(() => clearInterval(ticker))

      assert.equal(error, undefined)
      assert.equal(nRefusals, 0)
    })

    it('fails with an explicit error when these operations do not finish in time', async function (t) {
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const xapi = new FakeXapi([[10], [10]])
      const [, hostB] = xapi.hosts
      let nChecks = 0
      const $call = hostB.$call
      hostB.$call = async method => {
        if (method === 'assert_can_evacuate') {
          nChecks++
          throw operationInProgress()
        }
        return $call(method)
      }

      const ticker = setInterval(() => t.mock.timers.tick(10e3), 1)
      const { error } = await rollingPoolReboot(xapi, { resume: resumeOnHostB() }).finally(() => clearInterval(ticker))

      assert.equal(nChecks, 60)
      assert.match(error?.message, /operations running on the VMs of host host-B did not finish within 10 minutes/)
      assert.equal(error.cause?.code, 'CANNOT_EVACUATE_HOST')
    })

    it('does not wait when a VM also prevents the evacuation for another reason', async function () {
      const xapi = new FakeXapi([[10], [10]])
      const [, hostB] = xapi.hosts
      let nChecks = 0
      const $call = hostB.$call
      hostB.$call = async method => {
        if (method === 'assert_can_evacuate') {
          nChecks++
          throw cannotEvacuate(OPERATION_IN_PROGRESS, 'HOST_NOT_ENOUGH_FREE_MEMORY,OpaqueRef:vm-b2')
        }
        return $call(method)
      }

      const { error } = await rollingPoolReboot(xapi, { resume: resumeOnHostB() })

      assert.equal(error?.code, 'CANNOT_EVACUATE_HOST')
      assert.equal(nChecks, 1)
    })

    it('gives up on an evacuation the host keeps refusing for another reason', async function () {
      const xapi = new FakeXapi([[10], [10]])
      const [, hostB] = xapi.hosts
      let nChecks = 0
      const $call = hostB.$call
      hostB.$call = async method => {
        if (method === 'assert_can_evacuate') {
          nChecks++
          throw cannotEvacuate('HOST_NOT_ENOUGH_FREE_MEMORY,OpaqueRef:vm-b1')
        }
        return $call(method)
      }

      const { error } = await rollingPoolReboot(xapi, { resume: resumeOnHostB() })

      assert.equal(error?.code, 'CANNOT_EVACUATE_HOST')
      assert.equal(nChecks, 1)
    })

    it('keeps the settings a previous attempt left changed as they are during the run, then restores them', async function () {
      const { events, recorder, xapi } = settingsSpy(new FakeXapi([[10], [10]]))
      // auto power on was already disabled before the run: not in the record
      xapi.pool.other_config.auto_poweron = 'false'

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-B'],
          vmHomeById: {},
          haltedPinnedVms: {},
          changedByRun: { ha: { srs: ['sr-1'], configuration: { timeout: '60' } } },
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(events, [
        ['hostStarting', 'host-A', true],
        ['hostStarting', 'host-B', true],
        ['call', 'pool.enable_ha', ['OpaqueRef:sr-1'], { timeout: '60' }],
        ['restored', 'ha'],
      ])
    })

    it('restores auto power on a previous attempt left disabled', async function () {
      const { events, recorder, xapi } = settingsSpy(new FakeXapi([[10], [10]]))
      xapi.pool.other_config.auto_poweron = 'false'

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-B'],
          vmHomeById: {},
          haltedPinnedVms: {},
          changedByRun: { autoPowerOn: true },
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(events, [
        ['hostStarting', 'host-A', true],
        ['hostStarting', 'host-B', true],
        ['other_config', 'auto_poweron', 'true'],
        ['restored', 'autoPowerOn'],
      ])
    })

    it('leaves to the operator HA recorded without its configuration', async function () {
      const { events, recorder, xapi } = settingsSpy(new FakeXapi([[10], [10]]))

      const { error } = await rollingPoolReboot(xapi, {
        recorder,
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-B'],
          vmHomeById: {},
          haltedPinnedVms: {},
          // written by an xo-server which did not keep the heartbeat SRs
          changedByRun: { ha: true },
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(events, [
        ['hostStarting', 'host-A', true],
        ['hostStarting', 'host-B', true],
      ])
    })

    it('starts again the pinned VMs a previous attempt left halted', async function () {
      const xapi = new FakeXapi([[10], [10]])
      const pinnedVm = xapi.getObject('vm-b1')
      pinnedVm.power_state = 'Halted'
      const started = []
      const callAsync = xapi.callAsync.bind(xapi)
      xapi.callAsync = async (method, ...args) => {
        if (method === 'VM.start_on') {
          started.push(args.slice(0, 2))
          return
        }
        return callAsync(method, ...args)
      }

      const { error } = await rollingPoolReboot(xapi, {
        resume: {
          doneHostIds: new Set(),
          hostOrder: ['host-A', 'host-B'],
          vmHomeById: {},
          haltedPinnedVms: { 'vm-b1': 'host-B' },
        },
      })

      assert.equal(error, undefined)
      assert.deepEqual(started, [['OpaqueRef:vm-b1', 'OpaqueRef:host-B']])
    })
  })
})

describe('rollingPoolReboot abort', function () {
  // the run of a task the user aborts with `parentTask.abort(reason)`
  const abortableRollingPoolReboot = async (xapi, { abortWhen, options } = {}) => {
    const parentTask = new Task({ properties: { name: 'rolling pool reboot' } })

    let error
    await parentTask
      .run(async () => {
        abortWhen?.(reason => parentTask.abort(reason))
        try {
          await poolMethods.rollingPoolReboot.call(xapi, parentTask, options)
        } catch (err) {
          error = err
        }
      })
      .catch(() => {})
    return error
  }

  const withHa = xapi => {
    xapi.pool.ha_enabled = true
    xapi.pool.$ha_statefiles = [{ SR: 'OpaqueRef:sr-1', $SR: { uuid: 'sr-1' } }]
    xapi.pool.ha_configuration = {}
    xapi.pool.other_config.auto_poweron = 'true'
    return xapi
  }

  // evacuations and reboots, in order
  const spyHosts = xapi => {
    const touched = []
    const clearHost = xapi.clearHost.bind(xapi)
    xapi.clearHost = async host => {
      touched.push(`evacuate ${host.uuid}`)
      return clearHost(host)
    }
    const callAsync = xapi.callAsync.bind(xapi)
    xapi.callAsync = async (method, ref, ...args) => {
      touched.push(`reboot ${xapi.getObject(ref).uuid}`)
      return callAsync(method, ref, ...args)
    }
    return touched
  }

  it('changes nothing on the pool when aborted before it starts', async function () {
    const { events, xapi } = settingsSpy(withHa(new FakeXapi([[30], [30]])))
    const touched = spyHosts(xapi)

    const error = await abortableRollingPoolReboot(xapi, {
      abortWhen: abort => abort('aborted by the user'),
    })

    assert.equal(error, 'aborted by the user')
    assert.deepEqual(events, [])
    assert.deepEqual(touched, [])
  })

  it('stops before the setup hook and any host when aborted while it sets up, and restores the settings', async function () {
    const { events, recorder, xapi } = settingsSpy(withHa(new FakeXapi([[30], [30]])))
    const touched = spyHosts(xapi)
    let abort
    const call = xapi.call
    // disabling HA takes long enough for the user to give up meanwhile
    xapi.call = async (method, ...args) => {
      if (method === 'pool.disable_ha') {
        abort('aborted by the user')
      }
      return call(method, ...args)
    }

    let nPatchInstalls = 0
    const error = await abortableRollingPoolReboot(xapi, {
      abortWhen: abort_ => (abort = abort_),
      options: { recorder, beforeEvacuateVms: async () => nPatchInstalls++ },
    })

    assert.equal(error, 'aborted by the user')
    assert.deepEqual(touched, [])
    assert.equal(nPatchInstalls, 0)
    assert.ok(events.some(_ => _[0] === 'call' && _[1] === 'pool.enable_ha'))
    assert.ok(events.some(_ => _[0] === 'other_config' && _[1] === 'auto_poweron' && _[2] === 'true'))
  })

  it('stops after the host being handled, and leaves the VMs where the evacuation put them', async function () {
    const { events, xapi } = settingsSpy(withHa(new FakeXapi([[30], [30], [30]])))
    const touched = spyHosts(xapi)
    let abort
    const callAsync = xapi.callAsync
    xapi.callAsync = async (...args) => {
      await callAsync(...args)
      // not honoured once a host is on its way down
      abort('aborted by the user')
    }

    const error = await abortableRollingPoolReboot(xapi, { abortWhen: abort_ => (abort = abort_) })

    assert.equal(error, 'aborted by the user')
    assert.deepEqual(touched, ['evacuate host-A', 'reboot host-A'])
    assert.ok(events.some(_ => _[0] === 'call' && _[1] === 'pool.enable_ha'))
    assert.equal(xapi.nMigrations, 0)
    assert.deepEqual(xapi.strayedVms(), ['vm-a1'])
  })
})

describe('restoreRpuLeftovers', function () {
  // what a run stopped after the evacuation of host A left: the host disabled,
  // its VM on host B, its pinned VM halted, HA and auto power-on disabled
  function setup() {
    const { events, recorder, xapi } = settingsSpy(new FakeXapi([[10], []]))
    const [hostA, hostB] = xapi.hosts
    hostA.enabled = false
    xapi.vms[0].$resident_on = hostB
    xapi.vms.push({ $ref: 'OpaqueRef:vm-p', uuid: 'vm-p', name_label: 'vm p', power_state: 'Halted' })
    // mixed in from patching.mjs
    xapi._enableHostOnceBooted = async hostId => {
      events.push(['enableHost', hostId])
      xapi.getObject(hostId).enabled = true
    }
    xapi.callAsync = async (method, ...args) => {
      events.push(['callAsync', method, ...args])
    }
    const migrateVm = xapi.migrateVm.bind(xapi)
    xapi.migrateVm = async (vmId, _, hostId) => {
      events.push(['migrateVm', vmId, hostId])
      return migrateVm(vmId, _, hostId)
    }
    recorder.forgetHaltedPinnedVm = vmId => events.push(['forgetHaltedPinnedVm', vmId])
    const record = {
      changedByRun: { autoPowerOn: true, ha: { srs: ['sr-1'], configuration: {} } },
      haltedPinnedVms: { 'vm-p': 'host-A' },
      vmHomeById: { 'vm-a1': 'host-A' },
    }
    const items = [
      { type: 'ha', id: 'pool-1' },
      { type: 'autoPowerOn', id: 'pool-1' },
      { type: 'host', id: 'host-A' },
      { type: 'vm', id: 'vm-a1' },
      { type: 'haltedPinnedVm', id: 'vm-p' },
    ]
    const restore = (items, patch, onProgress) =>
      new Task({ properties: { name: 'finalize' }, onProgress }).run(() =>
        xapi.restoreRpuLeftovers({ record: { ...record, ...patch }, items, recorder })
      )
    return { events, items, recorder, restore, xapi }
  }

  const restorationsAfterTheHost = [
    ['callAsync', 'VM.start_on', 'OpaqueRef:vm-p', 'OpaqueRef:host-A', false, false],
    ['forgetHaltedPinnedVm', 'vm-p'],
    ['migrateVm', 'vm-a1', 'host-A'],
    ['other_config', 'auto_poweron', 'true'],
    ['restored', 'autoPowerOn'],
    ['call', 'pool.enable_ha', ['OpaqueRef:sr-1'], {}],
    ['restored', 'ha'],
  ]

  it('enables the hosts, starts the pinned VMs, migrates the VMs back, then restores auto power-on and HA', async function () {
    const { events, items, restore, xapi } = setup()
    await restore(items)
    assert.deepEqual(events, [['enableHost', 'host-A'], ...restorationsAfterTheHost])
    assert.equal(xapi.vms[0].$resident_on.uuid, 'host-A')
  })

  it('leaves the pinned VMs and the VMs of a host which could not be enabled where they are, and goes on', async function () {
    const { events, items, restore, xapi } = setup()
    xapi._enableHostOnceBooted = async () => {
      throw new Error('HOST_STILL_BOOTING')
    }
    await restore(items)
    assert.deepEqual(events, restorationsAfterTheHost.slice(3))
    assert.equal(xapi.vms[0].$resident_on.uuid, 'host-B')
  })

  it('does not migrate back a VM whose serial port is refused, and goes on', async function () {
    const { events, items, restore, xapi } = setup()
    xapi.vms[0].platform = { hvm_serial: 'file:/tmp/x' }
    await restore(items)
    assert.deepEqual(events, [
      ['enableHost', 'host-A'],
      ...restorationsAfterTheHost.filter(([name]) => name !== 'migrateVm'),
    ])
    assert.equal(xapi.vms[0].$resident_on.uuid, 'host-B')
  })

  it('goes on after a failed restoration', async function () {
    const { events, items, restore, xapi } = setup()
    xapi.migrateVm = async () => {
      throw new Error('HOST_NOT_ENOUGH_FREE_MEMORY')
    }
    await restore(items)
    assert.deepEqual(events, [
      ['enableHost', 'host-A'],
      ...restorationsAfterTheHost.filter(([name]) => name !== 'migrateVm'),
    ])
  })

  it('enables, with its VMs, a host the run updated which booted after its update ended', async function () {
    const { events, items, restore, xapi } = setup()
    const finishedAt = '2026-11-20T10:00:00.000Z'
    xapi.hosts[0].other_config.boot_time = String(Date.parse(finishedAt) / 1e3 + 60)
    await restore(items, {
      hosts: {
        'host-A': { steps: { update: { status: 'observed-succeeded', finishedAt }, reboot: { status: 'running' } } },
      },
    })
    assert.deepEqual(events, [['enableHost', 'host-A'], ...restorationsAfterTheHost])
    assert.equal(xapi.vms[0].$resident_on.uuid, 'host-A')
  })

  it('keeps the steps of the run, and does not report a pinned VM which did not start as stopped', async function () {
    const { events, items, recorder, restore, xapi } = setup()
    xapi.callAsync = async () => {
      throw new Error('VM.start_on failed')
    }
    for (const method of ['stepRunning', 'stepObserved', 'stepNotNeeded', 'stepFailed']) {
      recorder[method] = (...args) => events.push([method, ...args])
    }
    recorder.setVmConflicts = vmConflicts => events.push(['setVmConflicts', vmConflicts])
    // nothing can come back to host A
    xapi.migrateVm = async () => {
      throw new Error('HOST_NOT_ENOUGH_FREE_MEMORY')
    }
    await restore(items, { vmHomeById: { 'vm-a1': 'host-A', 'vm-p': 'host-A' } })

    const recorded = events.filter(([name]) => name.startsWith('step') || name === 'setVmConflicts')
    assert.deepEqual(
      recorded.map(([name]) => name),
      ['setVmConflicts']
    )
    assert.deepEqual(
      recorded[0][1].map(({ vmId, reason }) => [vmId, reason]),
      [['vm-a1', 'migration-failed']]
    )
  })

  it('leaves disabled, without its VMs, a host the run updated and did not reboot', async function () {
    const { events, items, restore, xapi } = setup()
    await restore(items, {
      hosts: { 'host-A': { steps: { update: { status: 'observed-succeeded' }, reboot: { status: 'running' } } } },
    })
    assert.deepEqual(events, restorationsAfterTheHost.slice(3))
    assert.equal(xapi.hosts[0].enabled, false)
    assert.equal(xapi.vms[0].$resident_on.uuid, 'host-B')
  })

  it('leaves without its VMs a host disabled before the run, which updated and did not reboot it', async function () {
    const { events, items, restore, xapi } = setup()
    // not disabled by the run: not listed
    await restore(
      items.filter(({ type }) => type !== 'host'),
      {
        hosts: {
          'host-A': {
            enabledBeforeUpdate: false,
            steps: { update: { status: 'observed-succeeded' }, reboot: { status: 'running' } },
          },
        },
      }
    )
    assert.deepEqual(events, restorationsAfterTheHost.slice(3))
    assert.equal(xapi.hosts[0].enabled, false)
    assert.equal(xapi.vms[0].$resident_on.uuid, 'host-B')
  })

  describe('VM conflicts of the run', function () {
    const awaitingReboot = { steps: { update: { status: 'observed-succeeded' }, reboot: { status: 'running' } } }
    const vmItems = [{ type: 'vm', id: 'vm-a1' }]

    function setupConflicts(vmConflicts) {
      const context = setup()
      const { events, recorder } = context
      recorder.getVmConflicts = () => vmConflicts
      recorder.setVmConflicts = vmConflicts => events.push(['setVmConflicts', vmConflicts])
      return context
    }

    it('keeps them when there is no VM to migrate back', async function () {
      const { events, restore } = setupConflicts([{ vmId: 'vm-s', hostId: 'host-A', reason: 'stopped' }])
      await restore(vmItems, { hosts: { 'host-A': awaitingReboot } })
      assert.deepEqual(events, [])
    })

    it('keeps the ones of the VMs left out of the migration', async function () {
      const leftOut = { vmId: 'vm-d', hostId: 'host-B', reason: 'deleted' }
      const { events, restore } = setupConflicts([leftOut, { vmId: 'vm-a1', hostId: 'host-A', reason: 'stopped' }])
      await restore(vmItems, {
        hosts: { 'host-B': awaitingReboot },
        vmHomeById: { 'vm-a1': 'host-A', 'vm-d': 'host-B' },
      })
      assert.deepEqual(events, [
        ['migrateVm', 'vm-a1', 'host-A'],
        ['setVmConflicts', [leftOut]],
      ])
    })
  })

  it('enables the hosts at once', async function () {
    const { events, restore, xapi } = setup()
    xapi.hosts[1].enabled = false
    let enabling = 0
    xapi._enableHostOnceBooted = async hostId => {
      events.push(['enabling', hostId, ++enabling])
      await new Promise(resolve => setImmediate(resolve))
      enabling--
    }
    await restore([
      { type: 'host', id: 'host-A' },
      { type: 'host', id: 'host-B' },
    ])
    assert.deepEqual(events, [
      ['enabling', 'host-A', 1],
      ['enabling', 'host-B', 2],
    ])
  })

  it('restores a single item alone', async function () {
    const expected = {
      ha: [
        ['call', 'pool.enable_ha', ['OpaqueRef:sr-1'], {}],
        ['restored', 'ha'],
      ],
      autoPowerOn: [
        ['other_config', 'auto_poweron', 'true'],
        ['restored', 'autoPowerOn'],
      ],
      host: [['enableHost', 'host-A']],
      vm: [['migrateVm', 'vm-a1', 'host-A']],
      haltedPinnedVm: [
        ['callAsync', 'VM.start_on', 'OpaqueRef:vm-p', 'OpaqueRef:host-A', false, false],
        ['forgetHaltedPinnedVm', 'vm-p'],
      ],
    }
    for (const item of setup().items) {
      const { events, restore } = setup()
      await restore([item])
      assert.deepEqual(events, expected[item.type], item.type)
    }
  })

  it('reports a pinned VM which did not start in the task', async function () {
    const { items, restore, xapi } = setup()
    xapi.callAsync = async () => {
      throw new Error('HOST_NOT_ENOUGH_FREE_MEMORY')
    }
    const warnings = []
    await restore([items[4]], undefined, event => {
      if (event.type === 'warning') {
        warnings.push([event.message, event.data])
      }
    })
    assert.deepEqual(warnings, [
      [
        'failed to restart a pinned VM shut down by the rolling pool update: HOST_NOT_ENOUGH_FREE_MEMORY',
        { vmRef: 'OpaqueRef:vm-p' },
      ],
    ])
  })

  it('only restores what is listed, and leaves HA recorded without its heartbeat SRs to the operator', async function () {
    const { events, restore } = setup()
    await restore([{ type: 'ha', id: 'pool-1' }], { changedByRun: { ha: true } })
    assert.deepEqual(events, [])

    // restored by hand since the run: still in the record, not listed
    await restore([])
    assert.deepEqual(events, [])
  })
})

describe('getRollingRebootPrecheck', function () {
  const precheck = async xapi =>
    Object.fromEntries((await xapi.getRollingRebootPrecheck()).map(check => [check.id, check]))

  // what XAPI answers about the evacuation of host A
  const blockHostA = (xapi, blockedVms) => {
    xapi.hosts[0].$call = async method => {
      if (method === 'get_vms_which_prevent_evacuation') {
        return blockedVms
      }
      throw Object.assign(new Error('CANNOT_EVACUATE_HOST'), { code: 'CANNOT_EVACUATE_HOST' })
    }
  }

  it('reports every check as passed on a pool ready to reboot', async function () {
    const xapi = new FakeXapi([[10], [10]])

    assert.deepEqual(await xapi.getRollingRebootPrecheck(), [
      { id: 'hostsRunning', result: 'passed', objects: [] },
      { id: 'hostsEnabled', result: 'passed', objects: [] },
      { id: 'pinnedVms', result: 'passed', objects: [] },
      { id: 'vmsNotMigratable', result: 'passed', objects: [] },
      { id: 'vmsInvalidHvmSerial', result: 'passed', objects: [] },
      { id: 'pausedHa', result: 'passed', objects: [] },
    ])
  })

  it('reports the running and paused HVM VMs whose serial port an updated host refuses as blocking, as the start refuses them', async function () {
    const xapi = new FakeXapi([[10, 10], [10]])
    const refused = { platform: { hvm_serial: 'file:/tmp/x' }, other_config: {} }
    Object.assign(xapi.vms[0], refused, { domain_type: 'hvm' })
    Object.assign(xapi.vms[1], refused, { domain_type: 'hvm', power_state: 'Paused' })
    Object.assign(xapi.vms[2], { platform: { hvm_serial: 'tcp::7001,server' }, other_config: {} })
    for (const props of [
      { power_state: 'Halted' },
      { power_state: 'Suspended' },
      { is_a_snapshot: true, power_state: 'Suspended' },
      { is_a_template: true, power_state: 'Halted' },
      { is_control_domain: true },
      // no QEMU, so no serial port
      { domain_type: 'pv' },
      { domain_type: 'pv_in_pvh' },
      { domain_type: 'pvh' },
    ]) {
      xapi.objects.all.push({
        $type: 'VM',
        uuid: 'vm-not-checked',
        power_state: 'Running',
        is_control_domain: false,
        domain_type: 'hvm',
        ...refused,
        ...props,
      })
    }
    xapi.pool.update_other_config = async () => {
      throw new Error('the start must refuse the pool before changing it')
    }
    xapi.pool.other_config.auto_poweron = 'true'

    const hvmSerial = id => ({
      field: 'platform',
      value: 'file:/tmp/x',
      commands: [`xe vm-param-remove uuid=${id} param-name=platform param-key=hvm_serial`],
    })
    assert.deepEqual((await precheck(xapi)).vmsInvalidHvmSerial, {
      id: 'vmsInvalidHvmSerial',
      result: 'blocking',
      objects: ['vm-a1', 'vm-a2'].map(id => ({ type: 'VM', id, hvmSerial: hvmSerial(id) })),
    })
    const { error } = await rollingPoolReboot(xapi, {})
    assert.ok(incorrectState.is(error, { property: 'vmsInvalidHvmSerial' }), error)
    assert.deepEqual(
      error.data.actual,
      ['vm-a1', 'vm-a2'].map(id => ({ id, ...hvmSerial(id) }))
    )
  })

  it('checks the serial port of a VM according to the domain type it runs as, not the one of its next start', async function () {
    const xapi = new FakeXapi([[10, 10, 10], [10]])
    const refused = { platform: { hvm_serial: 'file:/tmp/x' }, other_config: {} }
    Object.assign(xapi.vms[0], refused, { domain_type: 'pv', $metrics: { current_domain_type: 'hvm' } })
    Object.assign(xapi.vms[1], refused, { domain_type: 'hvm', $metrics: { current_domain_type: 'pv' } })
    Object.assign(xapi.vms[2], refused, { domain_type: 'hvm', $metrics: { current_domain_type: 'unspecified' } })

    const { objects } = (await precheck(xapi)).vmsInvalidHvmSerial
    assert.deepEqual(
      objects.map(({ id }) => id),
      ['vm-a1', 'vm-a3']
    )
  })

  it('stops before the next evacuation when the serial port of a VM becomes refused during the run', async function () {
    const xapi = new FakeXapi([[10], [10], [10]])
    const evacuated = []
    const { clearHost } = xapi
    xapi.clearHost = async host => {
      evacuated.push(host.uuid)
      await clearHost.call(xapi, host)
      xapi.vms[2].platform = { hvm_serial: 'file:/tmp/x' }
    }

    const { error } = await rollingPoolReboot(xapi, {})

    assert.ok(incorrectState.is(error, { property: 'vmsInvalidHvmSerial' }), error)
    assert.deepEqual(evacuated, ['host-A'])
  })

  it('checks the serial ports again after waiting for the evacuation precondition', async function () {
    const xapi = new FakeXapi([[10], [10]])
    const { $call } = xapi.hosts[0]
    xapi.hosts[0].$call = async method => {
      if (method === 'assert_can_evacuate') {
        xapi.vms[1].platform = { hvm_serial: 'file:/tmp/x' }
      }
      return $call(method)
    }
    xapi.clearHost = async () => {
      throw new Error('no host must be evacuated')
    }

    const { error } = await rollingPoolReboot(xapi, {})

    assert.ok(incorrectState.is(error, { property: 'vmsInvalidHvmSerial' }), error)
  })

  it('leaves a VM where it is when its serial port becomes refused before its migration back', async function () {
    const xapi = new FakeXapi([[10], [10, 10]])
    const { callAsync, migrateVm } = xapi
    const migrated = []
    xapi.migrateVm = async (vmId, ...args) => {
      migrated.push(vmId)
      return migrateVm.call(xapi, vmId, ...args)
    }
    xapi.callAsync = async method => {
      await callAsync.call(xapi, method)
      // after the last evacuation
      if (xapi._nReboots === xapi.hosts.length) {
        xapi.vms[1].platform = { hvm_serial: 'file:/tmp/x' }
      }
    }
    const recorder = stepSpyRecorder()

    const { error } = await rollingPoolReboot(xapi, { recorder })

    assert.equal(error, undefined)
    assert.deepEqual(migrated, ['vm-b2'])
    assert.deepEqual(xapi.strayedVms(), ['vm-b1'])
    assert.deepEqual(
      recorder.vmConflicts.map(({ vmId, reason }) => [vmId, reason]),
      [['vm-b1', 'migration-failed']]
    )
    assert.match(recorder.vmConflicts[0].message, /xe vm-param-remove uuid=vm-b1 param-name=platform/)
  })

  it('only asks XAPI which VMs prevent an evacuation, and not to a host which is not running', async function () {
    const xapi = new FakeXapi([[10], [10]])
    xapi.hosts[1].$metrics.live = false
    xapi.pool.update_other_config = async () => {
      throw new Error('the precheck must not change the pool')
    }
    const calls = []
    for (const host of xapi.hosts) {
      host.$call = async method => {
        calls.push([method, host.uuid])
        return {}
      }
    }

    await xapi.getRollingRebootPrecheck()

    assert.deepEqual(calls, [['get_vms_which_prevent_evacuation', 'host-A']])
  })

  it('reports a host which is not running as blocking, as the start refuses it', async function () {
    const xapi = new FakeXapi([[10], [10]])
    xapi.hosts[1].$metrics.live = false

    assert.deepEqual((await precheck(xapi)).hostsRunning, {
      id: 'hostsRunning',
      result: 'blocking',
      objects: [{ type: 'host', id: 'host-B' }],
    })
    const { error } = await rollingPoolReboot(xapi, {})
    assert.ok(incorrectState.is(error, { property: 'power_state', object: 'host-B' }), error)
  })

  it('reports a disabled host as informative', async function () {
    const xapi = new FakeXapi([[10], [10]])
    xapi.hosts[1].enabled = false

    assert.deepEqual((await precheck(xapi)).hostsEnabled, {
      id: 'hostsEnabled',
      result: 'info',
      objects: [{ type: 'host', id: 'host-B' }],
    })
  })

  it('reports a pinned VM as blocking and names the option which lifts it, as the start refuses it', async function () {
    const xapi = new FakeXapi([[10], [10]])
    blockHostA(xapi, { 'OpaqueRef:vm-a1': ['VM_HAS_PCI_ATTACHED', 'OpaqueRef:vm-a1'] })

    const checks = await precheck(xapi)
    assert.deepEqual(checks.pinnedVms, {
      id: 'pinnedVms',
      result: 'blocking',
      liftedBy: 'shutdownPinnedVms',
      objects: [{ type: 'VM', id: 'vm-a1', reason: 'VM_HAS_PCI_ATTACHED' }],
    })
    assert.equal(checks.vmsNotMigratable.result, 'passed')
    const { error } = await rollingPoolReboot(xapi, {})
    assert.ok(incorrectState.is(error, { property: 'pinnedVms' }), error)
    assert.deepEqual(error.data.actual, ['vm-a1'])
  })

  it('reports a VM which cannot migrate as blocking without an option, as the start refuses it', async function () {
    const xapi = new FakeXapi([[10], [10]])
    blockHostA(xapi, { 'OpaqueRef:vm-a1': ['HOST_NOT_ENOUGH_FREE_MEMORY'] })

    const checks = await precheck(xapi)
    assert.deepEqual(checks.vmsNotMigratable, {
      id: 'vmsNotMigratable',
      result: 'blocking',
      objects: [{ type: 'VM', id: 'vm-a1', reason: 'HOST_NOT_ENOUGH_FREE_MEMORY' }],
    })
    assert.equal(checks.pinnedVms.result, 'passed')
    const { error } = await rollingPoolReboot(xapi, {})
    assert.equal(error.code, 'CANNOT_EVACUATE_HOST')
  })

  it('reports HA as paused by the run, and the VMs XAPI blocks under HA as not checked', async function () {
    const xapi = new FakeXapi([[10], [10]])
    xapi.pool.ha_enabled = true
    blockHostA(xapi, { 'OpaqueRef:vm-a1': ['HA_OPERATION_WOULD_BREAK_FAILOVER_PLAN'] })

    const checks = await precheck(xapi)
    assert.deepEqual(checks.pausedHa, {
      id: 'pausedHa',
      result: 'info',
      objects: [{ type: 'pool', id: 'pool-1' }],
    })
    assert.equal(checks.vmsNotMigratable.result, 'info')
    // a pinned VM may hide behind the error code of HA
    assert.equal(checks.pinnedVms, undefined)
  })

  it('still reports under HA a VM XAPI knows as pinned', async function () {
    const xapi = new FakeXapi([[10], [10]])
    xapi.pool.ha_enabled = true
    blockHostA(xapi, { 'OpaqueRef:vm-a1': ['VM_HAS_PCI_ATTACHED', 'OpaqueRef:vm-a1'] })

    assert.equal((await precheck(xapi)).pinnedVms.result, 'blocking')
  })

  it('reports a blocking VM which is not in the cache yet by its ref', async function () {
    const xapi = new FakeXapi([[10], [10]])
    blockHostA(xapi, { 'OpaqueRef:vm-new': ['HOST_NOT_ENOUGH_FREE_MEMORY'] })

    assert.deepEqual((await precheck(xapi)).vmsNotMigratable.objects, [
      { type: 'VM', id: 'OpaqueRef:vm-new', reason: 'HOST_NOT_ENOUGH_FREE_MEMORY' },
    ])
  })
})
