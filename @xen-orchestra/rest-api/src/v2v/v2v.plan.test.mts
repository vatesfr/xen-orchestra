import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  HypervVm,
  HypervVmDisk,
  VmwareVm,
  XoV2vInventoryPayload,
  XoV2vStartPayload,
  XoV2vStartPayloadVm,
} from '@vates/types'

import { planMigration, toPlannableHypervVm } from './v2v.plan.mjs'
import type { V2vInventoryBody, V2vStartBody, V2vStartVm } from './v2v.type.mjs'

// The front builds its request as `XoV2vStartPayload`, which cannot be the body of the route itself: its ids are
// branded, which tsoa would validate as objects. Checked here at build time instead: the payload must be accepted,
// and must not carry a key the route refuses (`throw-on-extras`)
const frontPayload = {} as XoV2vStartPayload
export const acceptedFrontPayload: V2vStartBody = frontPayload
type ExtraKeys =
  | Exclude<keyof XoV2vStartPayload, keyof V2vStartBody>
  | Exclude<keyof XoV2vStartPayloadVm, keyof V2vStartVm>
export const noExtraKeyInFrontPayload: [ExtraKeys] extends [never] ? true : false = true
// same for the platforms the front can ask the inventory of: each one must be accepted by the route
const frontInventoryPayload = {} as XoV2vInventoryPayload
export const acceptedFrontInventoryPayload: V2vInventoryBody = frontInventoryPayload

const sourceVm = (id: string, { disks = ['scsi0:0'], nics = ['4000'] } = {}): VmwareVm => ({
  id,
  name: `name of ${id}`,
  secureBoot: false,
  isTemplate: false,
  datastores: [],
  snapshotCount: 0,
  disks: disks.map(key => ({ key, label: key, capacity: 1, rdm: false, encrypted: false, chainPaths: [] })),
  nics: nics.map(key => ({ key, label: key })),
})

const makeContext = ({ vms = [sourceVm('vm-1')] }: { vms?: VmwareVm[] } = {}) => new Map(vms.map(vm => [vm.id, vm]))

const makeBody = (body: Partial<V2vStartBody> = {}): V2vStartBody => ({
  connection: { host: 'vcenter', username: 'user', password: 'password' },
  defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1' },
  vms: [{ id: 'vm-1' }],
  ...body,
})

const messagesOf = ({ problems }: ReturnType<typeof planMigration>) => problems.map(({ message }) => message)

describe('planMigration', function () {
  it('applies the defaults', function () {
    const result = planMigration(makeBody(), makeContext())

    assert.deepEqual(result.problems, [])
    assert.deepEqual(result.plans, [
      {
        id: 'vm-1',
        name: 'name of vm-1',
        sr: 'sr-1',
        network: 'net-1',
        disks: {},
        nics: {},
        template: 'tpl-1',
        stopSource: false,
        docking: false,
        startVm: false,
      },
    ])
  })

  it('applies the options of a VM over the defaults', function () {
    const result = planMigration(
      makeBody({
        defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1', stopSource: true },
        vms: [
          { id: 'vm-1', disks: { 'scsi0:0': 'sr-2' }, nics: { '4000': 'net-2' }, template: 'tpl-2', stopSource: false },
        ],
      }),
      makeContext()
    )

    assert.deepEqual(result.problems, [])
    assert.deepEqual(result.plans[0], {
      id: 'vm-1',
      name: 'name of vm-1',
      sr: 'sr-1',
      network: 'net-1',
      disks: { 'scsi0:0': 'sr-2' },
      nics: { '4000': 'net-2' },
      template: 'tpl-2',
      stopSource: false,
      docking: false,
      startVm: false,
    })
  })

  it('docks the guest when asked, with the value of the VM over the defaults', function () {
    const stoppedVm = { ...sourceVm('vm-1'), powerState: 'poweredOff' as const }
    const result = planMigration(
      makeBody({
        defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1', docking: true },
        vms: [{ id: 'vm-1' }, { id: 'vm-2', docking: false }],
      }),
      makeContext({ vms: [stoppedVm, sourceVm('vm-2')] })
    )

    assert.deepEqual(result.problems, [])
    assert.deepEqual(
      result.plans.map(({ docking }) => docking),
      [true, false]
    )
  })

  it('refuses to dock a guest whose import would be partial', function () {
    const runningVm = { ...sourceVm('vm-1'), powerState: 'poweredOn' as const }
    const refused = planMigration(makeBody({ vms: [{ id: 'vm-1', docking: true }] }), makeContext({ vms: [runningVm] }))
    const accepted = planMigration(
      makeBody({ vms: [{ id: 'vm-1', docking: true, stopSource: true }] }),
      makeContext({ vms: [runningVm] })
    )

    assert.deepEqual(
      refused.problems.map(({ field }) => field),
      ['docking']
    )
    assert.deepEqual(accepted.problems, [])
  })

  it('starts the VM only after a complete import', function () {
    const runningVm = { ...sourceVm('vm-1'), powerState: 'poweredOn' as const }
    const refused = planMigration(makeBody({ vms: [{ id: 'vm-1', startVm: true }] }), makeContext({ vms: [runningVm] }))
    const accepted = planMigration(
      makeBody({ defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1', startVm: true, stopSource: true } }),
      makeContext({ vms: [runningVm] })
    )

    assert.deepEqual(
      refused.problems.map(({ field }) => field),
      ['startVm']
    )
    assert.deepEqual(accepted.problems, [])
    assert.equal(accepted.plans[0].startVm, true)
  })

  it('refuses the options the import does not support yet', function () {
    const result = planMigration(
      makeBody({ vms: [{ id: 'vm-1', tags: ['migrated-from:vmware'], keepMac: false }] }),
      makeContext()
    )

    assert.deepEqual(
      result.problems.map(({ field }) => field),
      ['tags', 'keepMac']
    )
  })

  it('accepts the unsupported options when they ask for nothing', function () {
    const result = planMigration(makeBody({ vms: [{ id: 'vm-1', tags: [], keepMac: true }] }), makeContext())

    assert.deepEqual(result.problems, [])
  })

  it('refuses unknown VMs and a VM listed twice', function () {
    const result = planMigration(
      makeBody({ vms: [{ id: 'vm-1' }, { id: 'vm-1' }, { id: 'vm-unknown' }] }),
      makeContext()
    )

    assert.deepEqual(messagesOf(result), ['the VM is listed more than once', 'no such VM on the source'])
  })

  it('refuses disks which cannot be read', function () {
    const vm = sourceVm('vm-1')
    vm.disks[0].rdm = true
    const result = planMigration(makeBody(), makeContext({ vms: [vm] }))

    assert.deepEqual(messagesOf(result), ['the disk scsi0:0 is a raw device mapping, which cannot be imported'])
  })

  it('reports the problems of every VM, and plans only the valid ones', function () {
    const vms = [sourceVm('vm-1'), sourceVm('vm-2')]
    const result = planMigration(
      makeBody({ vms: [{ id: 'vm-1', tags: ['migrated-from:vmware'] }, { id: 'vm-2' }] }),
      makeContext({ vms })
    )

    assert.equal(result.problems.length, 1)
    assert.deepEqual(
      result.plans.map(({ id }) => id),
      ['vm-2']
    )
  })
})

const hypervDisk = (disk: Partial<HypervVmDisk> = {}): HypervVmDisk => ({
  key: 'scsi0:0',
  label: 'Hard Drive',
  controllerType: 'SCSI',
  controllerNumber: 0,
  controllerLocation: 0,
  capacity: 1,
  chainPaths: ['C:\\vms\\disk.vhdx'],
  format: 'vhdx',
  isPassThrough: false,
  isShared: false,
  ...disk,
})

const hypervVm = (vm: Partial<HypervVm> = {}): HypervVm => ({
  id: 'vm-1',
  name: 'name of vm-1',
  notes: '',
  state: 'Off',
  powerState: 'poweredOff',
  generation: 2,
  firmware: 'uefi',
  secureBoot: false,
  cpus: 1,
  memory: 1,
  checkpointCount: 0,
  disks: [hypervDisk()],
  nics: [],
  ...vm,
})

const planHyperv = (vm: HypervVm, body: Partial<V2vStartBody> = {}) =>
  planMigration(makeBody(body), new Map([[vm.id, toPlannableHypervVm(vm)]]))

describe('planMigration of Hyper-V VMs', function () {
  it('plans a VM as it plans a VMware one', function () {
    const result = planHyperv(hypervVm({ state: 'Running', powerState: 'poweredOn' }), {
      vms: [{ id: 'vm-1', disks: { 'scsi0:0': 'sr-2' }, stopSource: true, startVm: true }],
    })

    assert.deepEqual(result.problems, [])
    assert.deepEqual(result.plans, [
      {
        id: 'vm-1',
        name: 'name of vm-1',
        sr: 'sr-1',
        network: 'net-1',
        disks: { 'scsi0:0': 'sr-2' },
        nics: {},
        template: 'tpl-1',
        stopSource: true,
        docking: false,
        startVm: true,
      },
    ])
  })

  it('keeps the checks which do not depend on the platform', function () {
    const result = planHyperv(hypervVm({ state: 'Running', powerState: 'poweredOn' }), {
      vms: [{ id: 'vm-1', tags: ['migrated-from:hyperv'], startVm: true }, { id: 'vm-1' }, { id: 'vm-unknown' }],
    })

    assert.deepEqual(result.problems, [
      { vm: 'vm-1', field: 'tags', message: 'setting tags is not supported yet' },
      {
        vm: 'vm-1',
        field: 'startVm',
        message: 'the VM can only be started after a complete import: stop the source, or use stopSource',
      },
      { vm: 'vm-1', field: undefined, message: 'the VM is listed more than once' },
      { vm: 'vm-unknown', field: undefined, message: 'no such VM on the source' },
    ])
  })

  it('refuses the disks which cannot be imported, with the first reason of each', function () {
    const result = planHyperv(
      hypervVm({
        disks: [
          hypervDisk({ key: 'scsi0:0', capacity: undefined, chainPaths: [], format: undefined, isPassThrough: true }),
          hypervDisk({ key: 'scsi0:1', format: 'vhdset', isShared: true }),
          hypervDisk({ key: 'scsi0:2', format: undefined, error: 'the file is missing' }),
          hypervDisk({ key: 'ide0:0', format: 'vhd' }),
          hypervDisk({ key: 'ide0:1' }),
        ],
      })
    )

    assert.deepEqual(result.plans, [])
    assert.deepEqual(
      result.problems.map(({ field }) => field),
      ['disks', 'disks', 'disks', 'disks']
    )
    assert.deepEqual(messagesOf(result), [
      'the disk scsi0:0 is a pass-through disk, which cannot be imported',
      'the disk scsi0:1 is shared, which cannot be imported',
      'the disk scsi0:2 cannot be read by the host: the file is missing',
      'the disk ide0:0 is not a VHDX file (vhd): convert it with Convert-VHD',
    ])
  })

  it('refuses a VM without any disk', function () {
    const result = planHyperv(hypervVm({ disks: [] }))

    assert.deepEqual(result.problems, [{ vm: 'vm-1', field: 'disks', message: 'the VM has no disk' }])
  })

  it('refuses a VM which is neither running nor stopped', function () {
    const result = planHyperv(hypervVm({ state: 'Saved', powerState: 'suspended' }), {
      vms: [{ id: 'vm-1', stopSource: true }],
    })

    assert.deepEqual(messagesOf(result), ['the VM is saved: start it or shut it down before importing it'])
  })

  it('refuses the docking, whatever the state of the VM', function () {
    const refused = planHyperv(hypervVm({ state: 'Running', powerState: 'poweredOn' }), {
      defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1', docking: true },
    })
    const accepted = planHyperv(hypervVm(), {
      defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1', docking: true },
      vms: [{ id: 'vm-1', docking: false }],
    })

    assert.deepEqual(refused.problems, [
      { vm: 'vm-1', field: 'docking', message: 'docking is not supported for a Hyper-V source yet' },
    ])
    assert.deepEqual(accepted.problems, [])
  })
})
