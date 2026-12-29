import type { V2vUnsupportedReason } from '@/modules/v2v/types/v2v-vm-row.type.ts'
import { getV2vUnsupportedReason, getV2vVmChecks } from '@/modules/v2v/utils/v2v-vm-checks.util.ts'
import {
  createV2vHypervDisk,
  createV2vHypervVm,
  createV2vVm,
  createV2vVmWithDisks,
} from '@/test/create-v2v-inventory.ts'
import { createV2vUnsupportedCheck, V2V_VM_CHECK } from '@/test/v2v-selected-vm-checks.ts'
import { V2V_DISK_MODE, V2V_PLATFORM, type XoV2vDisk } from '@vates/types'

describe('getV2vUnsupportedReason', () => {
  it.each<[string, Partial<XoV2vDisk>, V2vUnsupportedReason]>([
    ['an RDM disk', { isRdm: true }, 'rdm'],
    ['an independent persistent disk', { mode: V2V_DISK_MODE.INDEPENDENT_PERSISTENT }, 'independent'],
    ['an independent non-persistent disk', { mode: V2V_DISK_MODE.INDEPENDENT_NON_PERSISTENT }, 'independent'],
    ['an encrypted disk', { isEncrypted: true }, 'encrypted'],
  ])('rejects a VM with %s among its disks', (_, disk, reason) => {
    expect(getV2vUnsupportedReason(createV2vVmWithDisks([{}, disk]), V2V_PLATFORM.VMWARE)).toBe(reason)
  })

  it('reports an RDM disk before an independent or encrypted one, whatever the disk order', () => {
    const vm = createV2vVmWithDisks([
      { isEncrypted: true },
      { mode: V2V_DISK_MODE.INDEPENDENT_PERSISTENT },
      { isRdm: true },
    ])

    expect(getV2vUnsupportedReason(vm, V2V_PLATFORM.VMWARE)).toBe('rdm')
  })

  it('reports an independent disk before an encrypted one, whatever the disk order', () => {
    const vm = createV2vVmWithDisks([{ isEncrypted: true }, { mode: V2V_DISK_MODE.INDEPENDENT_NON_PERSISTENT }])

    expect(getV2vUnsupportedReason(vm, V2V_PLATFORM.VMWARE)).toBe('independent')
  })

  it.each([
    ['whose disks are all supported', [{}, { mode: V2V_DISK_MODE.NON_PERSISTENT }]],
    ['without disks', []],
  ])('accepts a VM %s', (_, disks) => {
    expect(getV2vUnsupportedReason(createV2vVmWithDisks(disks), V2V_PLATFORM.VMWARE)).toBeUndefined()
  })

  it('rejects a Hyper-V VM with a pass-through disk among its disks, as such', () => {
    const vm = createV2vHypervVm({ disks: [createV2vHypervDisk(), createV2vHypervDisk({ isRdm: true })] })

    expect(getV2vUnsupportedReason(vm, V2V_PLATFORM.HYPERV)).toBe('pass-through')
  })

  it('accepts a Hyper-V VM whose disks are all files', () => {
    expect(getV2vUnsupportedReason(createV2vHypervVm(), V2V_PLATFORM.HYPERV)).toBeUndefined()
  })

  it('reads the disks as those of VMware while no source is connected', () => {
    expect(getV2vUnsupportedReason(createV2vVmWithDisks([{ isRdm: true }]), undefined)).toBe('rdm')
  })
})

describe('getV2vVmChecks', () => {
  it('tells a VM without unsupported disk nor snapshot ready', () => {
    expect(getV2vVmChecks(createV2vVm({ snapshotCount: 0 }), V2V_PLATFORM.VMWARE)).toEqual([
      V2V_VM_CHECK.noUnsupportedDisk,
      V2V_VM_CHECK.noSnapshot,
    ])
  })

  // Each reason and their precedence are those of `getV2vUnsupportedReason`, tested above
  it('blocks a VM with an unsupported disk, with its reason', () => {
    expect(getV2vVmChecks(createV2vVmWithDisks([{}, { isEncrypted: true }]), V2V_PLATFORM.VMWARE)[0]).toEqual(
      createV2vUnsupportedCheck('encrypted')
    )
  })

  it('tells a Hyper-V VM without pass-through disk ready, the only disk its inventory lets check', () => {
    expect(getV2vVmChecks(createV2vHypervVm({ snapshotCount: 0 }), V2V_PLATFORM.HYPERV)).toEqual([
      V2V_VM_CHECK.noPassThroughDisk,
      V2V_VM_CHECK.noSnapshot,
    ])
  })

  it('blocks a Hyper-V VM with a pass-through disk', () => {
    const vm = createV2vHypervVm({ disks: [createV2vHypervDisk({ isRdm: true })] })

    expect(getV2vVmChecks(vm, V2V_PLATFORM.HYPERV)[0]).toEqual(createV2vUnsupportedCheck('pass-through'))
  })

  it('warns about the snapshots of the source VM, with their count', () => {
    expect(getV2vVmChecks(createV2vVm({ snapshotCount: 3 }), V2V_PLATFORM.VMWARE)[1]).toEqual({
      type: 'snapshots',
      level: 'warning',
      count: 3,
    })
  })
})
