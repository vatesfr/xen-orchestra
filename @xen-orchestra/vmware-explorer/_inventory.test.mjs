import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildInventory,
  countSnapshots,
  findDatacenter,
  parseDevices,
  parseGuestNics,
  parseVlan,
} from './_inventory.mjs'

// shaped as the SOAP library returns them: the nested references and types are not normalized
const typed = (type, value) => ({ attributes: { 'xsi:type': type }, ...value })
const ref = (type, value) => ({ attributes: { type }, $value: value })

const DEVICES = {
  VirtualDevice: [
    typed('VirtualLsiLogicController', { key: '1000', busNumber: '0', deviceInfo: { label: 'SCSI controller 0' } }),
    typed('VirtualAHCIController', { key: '15000', busNumber: '1' }),
    typed('VirtualDisk', {
      key: '2000',
      controllerKey: '1000',
      unitNumber: '1',
      capacityInBytes: '10737418240',
      deviceInfo: { label: 'Hard disk 1' },
      backing: typed('VirtualDiskFlatVer2BackingInfo', {
        fileName: '[ds1] vm/vm-000002.vmdk',
        datastore: ref('Datastore', 'datastore-11'),
        diskMode: 'persistent',
        thinProvisioned: 'true',
        parent: typed('VirtualDiskFlatVer2BackingInfo', {
          fileName: '[ds1] vm/vm-000001.vmdk',
          parent: typed('VirtualDiskFlatVer2BackingInfo', { fileName: '[ds2] base/vm.vmdk' }),
        }),
      }),
    }),
    typed('VirtualDisk', {
      key: '16000',
      controllerKey: '15000',
      unitNumber: '0',
      capacityInKB: '1024',
      backing: typed('VirtualDiskRawDiskMappingVer1BackingInfo', { fileName: '[ds1] vm/rdm.vmdk', keyId: {} }),
    }),
    typed('VirtualVmxnet3', {
      key: '4000',
      macAddress: '00:50:56:aa:bb:cc',
      addressType: 'assigned',
      slotInfo: typed('VirtualDevicePciBusSlotInfo', { pciSlotNumber: '192' }),
      backing: typed('VirtualEthernetCardNetworkBackingInfo', { network: ref('Network', 'network-13') }),
    }),
    typed('VirtualE1000e', {
      key: '4001',
      macAddress: '00:50:56:aa:bb:cd',
      addressType: 'generated',
      backing: typed('VirtualEthernetCardDistributedVirtualPortBackingInfo', { port: { portgroupKey: 'dvpg-key' } }),
    }),
    typed('VirtualCdrom', { key: '3000', controllerKey: '200', unitNumber: '0' }),
  ],
}

describe('parseDevices', function () {
  it('names the disks as the vmx does, whatever their controller', function () {
    const { disks } = parseDevices(DEVICES)
    assert.deepEqual(
      disks.map(({ key }) => key),
      ['scsi0:1', 'sata1:0']
    )
  })

  it('reports the properties of a disk', function () {
    const [disk, rdm] = parseDevices(DEVICES).disks
    assert.deepEqual(disk, {
      key: 'scsi0:1',
      label: 'Hard disk 1',
      capacity: 10737418240,
      datastore: 'datastore-11',
      diskMode: 'persistent',
      rdm: false,
      encrypted: false,
      chainPaths: ['base/vm.vmdk', 'vm/vm-000001.vmdk', 'vm/vm-000002.vmdk'],
    })
    assert.deepEqual(rdm.chainPaths, ['vm/rdm.vmdk'])
    assert.equal(rdm.capacity, 1024 * 1024)
    assert.equal(rdm.rdm, true)
    assert.equal(rdm.encrypted, true)
  })

  it('resolves the network of a card, distributed or not', function () {
    const { nics } = parseDevices(DEVICES, { 'dvpg-key': 'dvportgroup-5' })
    assert.deepEqual(
      nics.map(({ key, network, macAddress }) => ({ key, network, macAddress })),
      [
        { key: '4000', network: 'network-13', macAddress: '00:50:56:aa:bb:cc' },
        { key: '4001', network: 'dvportgroup-5', macAddress: '00:50:56:aa:bb:cd' },
      ]
    )
  })

  it('reports the PCI slot of a card, when the host assigned one', function () {
    const { nics } = parseDevices(DEVICES)
    assert.deepEqual(
      nics.map(({ pciSlotNumber }) => pciSlotNumber),
      [192, undefined]
    )
  })

  it('does not fail on a VM without devices', function () {
    assert.deepEqual(parseDevices(undefined), { disks: [], nics: [] })
  })

  it('keeps a disk on an unknown controller, under its device key', function () {
    const { disks } = parseDevices({
      VirtualDevice: typed('VirtualDisk', { key: '2001', controllerKey: '999', unitNumber: '0', capacityInKB: '1' }),
    })
    assert.equal(disks[0].key, 'device-2001')
  })
})

describe('parseGuestNics', function () {
  it('reports the addresses of each card, by device key', function () {
    const nics = parseGuestNics({
      GuestNicInfo: [
        typed('GuestNicInfo', {
          macAddress: '00:50:56:aa:bb:cc',
          deviceConfigId: '4000',
          ipAddress: ['10.0.0.5'],
          ipConfig: {
            ipAddress: [
              { ipAddress: '10.0.0.5', prefixLength: '24' },
              { ipAddress: 'fe80::1', prefixLength: '64' },
            ],
          },
        }),
        // older tools only fill the deprecated list
        typed('GuestNicInfo', { macAddress: '00:50:56:aa:bb:cd', deviceConfigId: '4001', ipAddress: '10.0.1.5' }),
        // a card of the guest only
        typed('GuestNicInfo', { macAddress: '02:00:00:00:00:01', deviceConfigId: '-1' }),
      ],
    })
    assert.deepEqual(nics, [
      { key: '4000', macAddress: '00:50:56:aa:bb:cc', addresses: ['10.0.0.5', 'fe80::1'] },
      { key: '4001', macAddress: '00:50:56:aa:bb:cd', addresses: ['10.0.1.5'] },
      { key: undefined, macAddress: '02:00:00:00:00:01', addresses: [] },
    ])
  })

  it('does not fail without tools', function () {
    assert.deepEqual(parseGuestNics(undefined), [])
  })
})

describe('countSnapshots', function () {
  it('counts the snapshots at every depth of the tree', function () {
    const count = countSnapshots({
      snapshot: ref('VirtualMachineSnapshot', 'snapshot-1'),
      childSnapshotList: [
        { snapshot: ref('VirtualMachineSnapshot', 'snapshot-2') },
        {
          snapshot: ref('VirtualMachineSnapshot', 'snapshot-3'),
          childSnapshotList: { snapshot: ref('VirtualMachineSnapshot', 'snapshot-4') },
        },
      ],
    })
    assert.equal(count, 4)
  })

  it('is zero without snapshot', function () {
    assert.equal(countSnapshots(undefined), 0)
  })
})

describe('parseVlan', function () {
  it('reads a single VLAN id', function () {
    assert.equal(parseVlan({ vlan: { vlanId: '42' } }), 42)
    assert.equal(parseVlan({ vlan: { vlanId: { $value: '0', attributes: {} } } }), 0)
  })

  it('reads the ranges of a trunk', function () {
    assert.deepEqual(parseVlan({ vlan: { vlanId: { start: '1', end: '4094' } } }), [{ start: 1, end: 4094 }])
  })

  it('returns undefined without VLAN', function () {
    assert.equal(parseVlan(undefined), undefined)
  })
})

describe('findDatacenter', function () {
  const datacenterIds = new Set(['datacenter-1'])

  it('walks up the nested folders', function () {
    const parents = new Map([
      ['host-10', 'domain-s9'],
      ['domain-s9', 'group-h20'],
      ['group-h20', 'group-h4'],
      ['group-h4', 'datacenter-1'],
    ])

    assert.equal(findDatacenter('host-10', parents, datacenterIds), 'datacenter-1')
  })

  it('is undefined for an object outside of any datacenter, or a parent loop', function () {
    assert.equal(findDatacenter('host-10', new Map([['host-10', 'group-d1']]), datacenterIds), undefined)
    assert.equal(findDatacenter(undefined, new Map(), datacenterIds), undefined)
    const loop = new Map([
      ['group-a', 'group-b'],
      ['group-b', 'group-a'],
    ])
    assert.equal(findDatacenter('group-a', loop, datacenterIds), undefined)
  })
})

describe('buildInventory', function () {
  const EMPTY = {
    about: {},
    datacenters: {},
    clusters: {},
    hosts: {},
    datastores: {},
    networks: {},
    portgroups: {},
    folders: {},
    computeResources: {},
  }

  it('reads secure boot from the boot options, absent before vSphere 6.5', function () {
    const { vms } = buildInventory({
      ...EMPTY,
      vms: {
        'vm-65': { 'config.bootOptions': { efiSecureBootEnabled: 'true' } },
        // ESXi 6.0: the boot options have no `efiSecureBootEnabled`
        'vm-60': { 'config.bootOptions': { bootDelay: '0' } },
        'vm-none': {},
      },
    })
    assert.deepEqual(
      vms.map(({ id, secureBoot }) => ({ id, secureBoot })),
      [
        { id: 'vm-65', secureBoot: true },
        { id: 'vm-60', secureBoot: false },
        { id: 'vm-none', secureBoot: false },
      ]
    )
  })

  it('gives each disk the url of its datastore, as the import records it on a VDI', function () {
    const disk = (key, unitNumber, datastore) => ({
      attributes: { 'xsi:type': 'VirtualDisk' },
      key,
      unitNumber,
      capacityInBytes: '1024',
      backing: { fileName: '[ds] vm/vm.vmdk', datastore },
    })
    const { vms } = buildInventory({
      ...EMPTY,
      datastores: {
        // a vCenter and an ESXi do not write the url the same way
        'datastore-1': { summary: { url: 'ds:///vmfs/volumes/uuid-1/' } },
        'datastore-2': { summary: { url: '/vmfs/volumes/uuid-2' } },
        // an inaccessible datastore can come without its summary
        'datastore-3': {},
      },
      vms: {
        'vm-1': {
          'config.hardware.device': {
            VirtualDevice: [
              disk('2000', '0', 'datastore-1'),
              disk('2001', '1', 'datastore-2'),
              disk('2002', '2', 'datastore-3'),
            ],
          },
        },
      },
    })
    assert.deepEqual(
      vms[0].disks.map(({ datastoreUrl }) => datastoreUrl),
      ['/vmfs/volumes/uuid-1', '/vmfs/volumes/uuid-2', undefined]
    )
  })
})
