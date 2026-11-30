import {
  buildV2vMigrationList,
  findV2vMigrationListVm,
  getV2vMigrationListStorageKey,
  isV2vMigrationListOfNewerVersion,
  parseV2vMigrationList,
} from '@/modules/v2v/utils/v2v-migration-list.util.ts'
import {
  createNewerV2vMigrationList,
  createV2vMigrationList,
  createV2vMigrationListVm,
} from '@/test/create-v2v-migration-list.ts'
import {
  V2V_DATA_DISK,
  V2V_DEBIAN_TEMPLATE,
  V2V_DISK_OVERRIDES,
  V2V_NIC_OVERRIDES,
  V2V_VLAN_NETWORK,
  V2V_VLAN_NIC,
} from '@/test/v2v-mapping-fixtures.ts'
import { V2V_LIST_WITH_VMS } from '@/test/v2v-wizard-fixtures.ts'
import type { XoV2vVm } from '@vates/types'

const KEY = { sourceId: V2V_LIST_WITH_VMS.sourceId, poolId: V2V_LIST_WITH_VMS.poolId }

const OVERRIDDEN_VM = createV2vMigrationListVm({
  disks: V2V_DISK_OVERRIDES,
  nics: V2V_NIC_OVERRIDES,
  template: V2V_DEBIAN_TEMPLATE.id,
  keepMac: false,
  tags: ['migrated-from:vmware', 'web'],
})

function parse(raw: unknown) {
  return parseV2vMigrationList(raw, KEY)
}

describe('getV2vMigrationListStorageKey', () => {
  it('identifies a list by its source and its pool', () => {
    expect(getV2vMigrationListStorageKey(KEY)).toBe(`v2v:migration-list:${KEY.sourceId}:${KEY.poolId}`)
  })
})

describe('buildV2vMigrationList', () => {
  it('creates a list with the defaults and the VMs', () => {
    expect(buildV2vMigrationList(KEY, V2V_LIST_WITH_VMS.defaults, V2V_LIST_WITH_VMS.vms)).toEqual(V2V_LIST_WITH_VMS)
  })
})

describe('findV2vMigrationListVm', () => {
  it('finds the VM of the list with its overrides', () => {
    const list = createV2vMigrationList({
      vms: [createV2vMigrationListVm({ id: 'vm-2' as XoV2vVm['id'] }), OVERRIDDEN_VM],
    })

    expect(findV2vMigrationListVm(list, OVERRIDDEN_VM.id)).toBe(OVERRIDDEN_VM)
  })

  it('reads a VM missing from the list as without override', () => {
    const vmId = 'vm-gone' as XoV2vVm['id']

    expect(findV2vMigrationListVm(V2V_LIST_WITH_VMS, vmId)).toEqual({ id: vmId })
  })
})

describe('parseV2vMigrationList', () => {
  it('keeps a valid list', () => {
    expect(parse(V2V_LIST_WITH_VMS)).toEqual(V2V_LIST_WITH_VMS)
  })

  it('keeps the overrides of a VM', () => {
    const list = { ...V2V_LIST_WITH_VMS, vms: [OVERRIDDEN_VM] }

    expect(parse(list)).toEqual(list)
  })

  it.each([undefined, null, 'a string', 42, []])('returns no list for a value that is no list (%j)', raw => {
    expect(parse(raw)).toBeUndefined()
  })

  it.each([
    ['an unknown version', { version: 2 }],
    ['another source', { sourceId: 'vcenter-uuid-2' }],
    ['another pool', { poolId: 'pool-2' }],
    ['defaults that are no object', { defaults: null }],
    ['defaults missing the template', { defaults: { sr: 'sr-123', network: 'network-123' } }],
    ['VMs that are no array', { vms: {} }],
    ['a VM that is no object', { vms: [null] }],
    ['a VM without id', { vms: [{}] }],
  ])('returns no list for %s', (_, overrides) => {
    expect(parse({ ...V2V_LIST_WITH_VMS, ...overrides })).toBeUndefined()
  })

  it.each([
    ['disk overrides that are no object', { disks: [] }],
    ['a disk override that is no SR id', { disks: { [V2V_DATA_DISK.key]: 42 } }],
    ['NIC overrides that are no object', { nics: V2V_VLAN_NETWORK.id }],
    ['a NIC override that is no network id', { nics: { [V2V_VLAN_NIC.key]: null } }],
    ['a template override that is no template id', { template: 42 }],
    ['a keep MAC override that is no boolean', { keepMac: 'yes' }],
    ['tags that are no array', { tags: 'web' }],
    ['a tag that is no string', { tags: ['web', 42] }],
  ])('returns no list for a VM with %s', (_, overrides) => {
    expect(parse({ ...V2V_LIST_WITH_VMS, vms: [{ ...OVERRIDDEN_VM, ...overrides }] })).toBeUndefined()
  })
})

describe('isV2vMigrationListOfNewerVersion', () => {
  it('is true for a list stored by a newer version', () => {
    expect(isV2vMigrationListOfNewerVersion(createNewerV2vMigrationList())).toBe(true)
  })

  it.each([
    ['a list of this version', V2V_LIST_WITH_VMS],
    ['a list of an older version', { ...V2V_LIST_WITH_VMS, version: 0 }],
    ['a version that is no number', { ...V2V_LIST_WITH_VMS, version: '2' }],
    ['an object without version', {}],
    ['a value that is no object', '{not json'],
    ['no value', undefined],
  ])('is false for %s', (_, raw) => {
    expect(isV2vMigrationListOfNewerVersion(raw)).toBe(false)
  })
})
