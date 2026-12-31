import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { HypervInventory, HypervVm, HypervVmDisk, VmwareInventory, VmwareVm } from '@vates/types'

import { hypervToXoV2vInventory, toXoV2vInventory } from './v2v.inventory.mjs'

const sourceVm = (vm: Partial<VmwareVm> = {}): VmwareVm => ({
  id: 'vm-1',
  secureBoot: false,
  isTemplate: false,
  datastores: [],
  snapshotCount: 0,
  disks: [],
  nics: [],
  ...vm,
})

const sourceInventory = (inventory: Partial<VmwareInventory> = {}): VmwareInventory => ({
  datacenters: [],
  clusters: [],
  hosts: [],
  datastores: [],
  networks: [],
  vms: [],
  ...inventory,
})

describe('toXoV2vInventory', function () {
  it('keeps the identity of the source', function () {
    const inventory = toXoV2vInventory(
      sourceInventory({
        product: 'VMware vCenter Server',
        version: '8.0.2',
        instanceUuid: 'vc-1',
      })
    )

    assert.deepEqual(
      { product: inventory.product, version: inventory.version, instanceUuid: inventory.instanceUuid },
      { product: 'VMware vCenter Server', version: '8.0.2', instanceUuid: 'vc-1' }
    )
  })

  it('points the hosts and the clusters up to their cluster and datacenter', function () {
    const inventory = toXoV2vInventory(
      sourceInventory({
        datacenters: [{ id: 'datacenter-1', name: 'DC' }],
        clusters: [{ id: 'domain-c7', name: 'Cluster', datacenter: 'datacenter-1' }],
        hosts: [
          { id: 'host-10', name: 'esx1', parent: 'domain-c7', datacenter: 'datacenter-1' },
          // a standalone host: its parent is its own compute resource
          { id: 'host-11', name: 'esx2', parent: 'domain-s9', datacenter: 'datacenter-1' },
        ],
      })
    )

    assert.deepEqual(inventory.datacenters, [{ id: 'datacenter-1', name: 'DC' }])
    assert.deepEqual(inventory.clusters, [{ id: 'domain-c7', name: 'Cluster', datacenterId: 'datacenter-1' }])
    assert.deepEqual(inventory.hosts, [
      { id: 'host-10', name: 'esx1', clusterId: 'domain-c7', datacenterId: 'datacenter-1' },
      { id: 'host-11', name: 'esx2', clusterId: undefined, datacenterId: 'datacenter-1' },
    ])
  })

  it('leaves out the hosts and the clusters outside of any datacenter', function () {
    const inventory = toXoV2vInventory(
      sourceInventory({
        clusters: [{ id: 'domain-c7', name: 'Cluster' }],
        hosts: [{ id: 'host-10', name: 'esx1', parent: 'domain-c7' }],
      })
    )

    assert.deepEqual({ clusters: inventory.clusters, hosts: inventory.hosts }, { clusters: [], hosts: [] })
  })

  it('renames the space of the datastores, and names an inaccessible one after its id', function () {
    const inventory = toXoV2vInventory(
      sourceInventory({
        datastores: [
          {
            id: 'datastore-1',
            name: 'ds1',
            type: 'VMFS',
            capacity: 1000,
            freeSpace: 400,
            hosts: ['host-10'],
          },
          { id: 'datastore-2', hosts: [] },
        ],
      })
    )

    assert.deepEqual(inventory.datastores, [
      { id: 'datastore-1', name: 'ds1', type: 'VMFS', capacity: 1000, free: 400, hostIds: ['host-10'] },
      { id: 'datastore-2', name: 'datastore-2', type: '', capacity: 0, free: 0, hostIds: [] },
    ])
  })

  it('lists the networks as port groups, with a VLAN only when it is a single one', function () {
    const inventory = toXoV2vInventory(
      sourceInventory({
        networks: [
          { id: 'network-1', name: 'VM Network', distributed: false },
          { id: 'dvportgroup-2', name: 'prod', distributed: true, vlan: 12 },
          { id: 'dvportgroup-3', name: 'trunk', distributed: true, vlan: [{ start: 1, end: 4094 }] },
        ],
      })
    )

    assert.deepEqual(inventory.portGroups, [
      { id: 'network-1', name: 'VM Network', vlan: undefined },
      { id: 'dvportgroup-2', name: 'prod', vlan: 12 },
      { id: 'dvportgroup-3', name: 'trunk', vlan: undefined },
    ])
  })

  it('describes a VM as the wizard shows it', function () {
    const {
      vms: [vm],
    } = toXoV2vInventory(
      sourceInventory({
        vms: [
          sourceVm({
            name: 'web',
            annotation: 'front',
            instanceUuid: 'uuid-1',
            firmware: 'uefi',
            secureBoot: true,
            cpus: 2,
            memory: 4096,
            powerState: 'poweredOn',
            host: 'host-10',
            datastores: ['datastore-1'],
            currentSnapshot: 'snapshot-2',
            snapshotCount: 2,
          }),
        ],
      })
    )

    assert.deepEqual(vm, {
      id: 'vm-1',
      instanceUuid: 'uuid-1',
      name: 'web',
      description: 'front',
      powerState: 'poweredOn',
      hostId: 'host-10',
      nCpus: 2,
      memory: 4096,
      firmware: 'uefi',
      secureBoot: true,
      datastoreIds: ['datastore-1'],
      snapshotCount: 2,
      currentSnapshotId: 'snapshot-2',
      disks: [],
      nics: [],
    })
  })

  it('keeps the keys of the disks and of the network cards, which the start maps are indexed by', function () {
    const {
      vms: [vm],
    } = toXoV2vInventory(
      sourceInventory({
        vms: [
          sourceVm({
            disks: [
              {
                key: 'scsi0:0',
                label: 'Hard disk 1',
                capacity: 1024,
                datastore: 'datastore-1',
                datastoreUrl: '/vmfs/volumes/uuid-1',
                diskMode: 'independent_persistent',
                rdm: true,
                encrypted: true,
                chainPaths: ['vm/vm.vmdk', 'vm/vm-000001.vmdk'],
              },
            ],
            nics: [
              { key: '4000', label: 'Network adapter 1', macAddress: '00:50:56:aa:bb:cc', network: 'dvportgroup-2' },
              // an NSX opaque network is not a port group
              { key: '4001', label: 'Network adapter 2' },
            ],
          }),
        ],
      })
    )

    assert.deepEqual(vm.disks, [
      {
        key: 'scsi0:0',
        label: 'Hard disk 1',
        datastoreId: 'datastore-1',
        datastoreUrl: '/vmfs/volumes/uuid-1',
        capacity: 1024,
        mode: 'independent_persistent',
        isRdm: true,
        isEncrypted: true,
        chainPaths: ['vm/vm.vmdk', 'vm/vm-000001.vmdk'],
      },
    ])
    assert.deepEqual(vm.nics, [
      { key: '4000', label: 'Network adapter 1', portGroupId: 'dvportgroup-2', macAddress: '00:50:56:aa:bb:cc' },
      { key: '4001', label: 'Network adapter 2', portGroupId: undefined, macAddress: '' },
    ])
  })

  it('falls back to the defaults of vSphere when the source does not tell', function () {
    const {
      vms: [vm],
    } = toXoV2vInventory(
      sourceInventory({
        vms: [
          sourceVm({
            disks: [
              {
                key: 'scsi0:0',
                label: 'Hard disk 1',
                capacity: 1024,
                rdm: false,
                encrypted: false,
                chainPaths: [],
              },
            ],
          }),
        ],
      })
    )

    assert.deepEqual(
      { name: vm.name, powerState: vm.powerState, firmware: vm.firmware, mode: vm.disks[0].mode },
      { name: 'vm-1', powerState: 'poweredOff', firmware: 'bios', mode: 'persistent' }
    )
  })

  it('leaves out the templates, which cannot be migrated', function () {
    const inventory = toXoV2vInventory(
      sourceInventory({ vms: [sourceVm({ id: 'vm-1' }), sourceVm({ id: 'vm-2', isTemplate: true })] })
    )

    assert.deepEqual(
      inventory.vms.map(vm => vm.id),
      ['vm-1']
    )
  })
})

// shaped after the inventory of a Windows Server 2022 host, as `@xen-orchestra/hyperv-explorer` returns it
const SWITCH_ID = '5d745ecf-993d-4e6c-93c9-e65b704c3ccb'

const hypervDisk = (disk: Partial<HypervVmDisk> = {}): HypervVmDisk => ({
  key: 'scsi0:0',
  label: 'Hard Drive on SCSI controller number 0 at location 0',
  controllerType: 'SCSI',
  controllerNumber: 0,
  controllerLocation: 0,
  capacity: 8589934592,
  chainPaths: ['C:\\HyperV\\xo-hv-linux\\xo-hv-linux-os.vhdx'],
  format: 'vhdx',
  isPassThrough: false,
  isShared: false,
  ...disk,
})

const hypervVm = (vm: Partial<HypervVm> = {}): HypervVm => ({
  id: '1e8398fc-336c-4f87-a41a-287049c48c5f',
  name: 'xo-hv-linux',
  notes: '',
  state: 'Running',
  powerState: 'poweredOn',
  generation: 2,
  firmware: 'uefi',
  secureBoot: true,
  cpus: 2,
  memory: 1073741824,
  checkpointCount: 0,
  disks: [hypervDisk()],
  nics: [],
  ...vm,
})

const hypervInventory = (inventory: Partial<HypervInventory> = {}): HypervInventory => ({
  host: {
    computerName: 'XO-HYPERV-01',
    caption: 'Microsoft Windows Server 2022 Datacenter Evaluation',
    version: '10.0.20348',
    build: '20348',
    isClusterNode: false,
  },
  switches: [{ id: SWITCH_ID, name: 'xo-external', type: 'External' }],
  vms: [],
  ...inventory,
})

describe('hypervToXoV2vInventory', function () {
  it('shows the host as a standalone one, identified by its address', function () {
    const inventory = hypervToXoV2vInventory(hypervInventory())

    assert.deepEqual(inventory, {
      product: 'Microsoft Windows Server 2022 Datacenter Evaluation',
      version: '10.0.20348',
      datacenters: [],
      clusters: [],
      hosts: [{ id: 'XO-HYPERV-01', name: 'XO-HYPERV-01' }],
      datastores: [],
      portGroups: [{ id: SWITCH_ID, name: 'xo-external' }],
      vms: [],
    })
  })

  it('maps a VM, its checkpoints, its disks and its network cards', function () {
    const {
      vms: [vm],
    } = hypervToXoV2vInventory(
      hypervInventory({
        vms: [
          hypervVm({
            id: '8084f4a1-fc2f-47ad-beed-f6cedb79365a',
            name: 'xo-hvx-gen2',
            notes: 'line one\nline "two"',
            state: 'Off',
            powerState: 'poweredOff',
            memory: 67108864,
            checkpointCount: 2,
            currentCheckpointId: 'd7e2688f-a055-41ba-bda8-05edc3c1f97e',
            disks: [
              hypervDisk({
                capacity: 1073741824,
                chainPaths: [
                  'C:\\xo-hvx\\gen2-os.vhdx',
                  'C:\\xo-hvx\\gen2-os_39EDED0D-E942-459B-9C37-6A880154B882.avhdx',
                  'C:\\xo-hvx\\gen2-os_04EE9BB8-9893-40B3-892B-47EBF0253221.avhdx',
                ],
              }),
            ],
            nics: [
              {
                key: '034E22FB-2B6B-403F-A70C-ACED5CEC5955',
                label: 'Network Adapter',
                macAddress: '00:15:5d:01:42:01',
                isDynamicMac: true,
                switchId: SWITCH_ID,
                switchName: 'xo-external',
                ipAddresses: ['192.168.1.10'],
              },
              // never started, and not connected: neither address nor switch
              { key: 'A652516D-B9D9-4246-8065-7415F5F5C11A', label: 'spare', isDynamicMac: true, ipAddresses: [] },
            ],
          }),
        ],
      })
    )

    assert.deepEqual(vm, {
      id: '8084f4a1-fc2f-47ad-beed-f6cedb79365a',
      instanceUuid: '8084f4a1-fc2f-47ad-beed-f6cedb79365a',
      name: 'xo-hvx-gen2',
      description: 'line one\nline "two"',
      powerState: 'poweredOff',
      hostId: 'XO-HYPERV-01',
      nCpus: 2,
      memory: 67108864,
      firmware: 'uefi',
      secureBoot: true,
      datastoreIds: ['C:'],
      snapshotCount: 2,
      currentSnapshotId: 'd7e2688f-a055-41ba-bda8-05edc3c1f97e',
      disks: [
        {
          key: 'scsi0:0',
          label: 'Hard Drive on SCSI controller number 0 at location 0',
          datastoreId: 'C:',
          capacity: 1073741824,
          mode: 'persistent',
          isRdm: false,
          isEncrypted: false,
          chainPaths: [
            'C:\\xo-hvx\\gen2-os.vhdx',
            'C:\\xo-hvx\\gen2-os_39EDED0D-E942-459B-9C37-6A880154B882.avhdx',
            'C:\\xo-hvx\\gen2-os_04EE9BB8-9893-40B3-892B-47EBF0253221.avhdx',
          ],
        },
      ],
      nics: [
        {
          key: '034E22FB-2B6B-403F-A70C-ACED5CEC5955',
          label: 'Network Adapter',
          portGroupId: SWITCH_ID,
          macAddress: '00:15:5d:01:42:01',
        },
        { key: 'A652516D-B9D9-4246-8065-7415F5F5C11A', label: 'spare', portGroupId: undefined, macAddress: '' },
      ],
    })
  })

  it('lists as datastores the volumes holding the files of the disks, without their sizes', function () {
    const inventory = hypervToXoV2vInventory(
      hypervInventory({
        vms: [
          hypervVm({ id: 'vm-1' }),
          hypervVm({
            id: 'vm-2',
            disks: [
              // the drive letter is case-insensitive
              hypervDisk({ chainPaths: ['c:\\xo-hvx\\data.vhdx'] }),
              // a parent on a drive, the attached file on a SMB share
              hypervDisk({
                key: 'scsi0:1',
                chainPaths: ['D:\\templates\\base.vhdx', '\\\\NAS01\\VMs\\vm-2\\child.avhdx'],
              }),
            ],
          }),
        ],
      })
    )

    assert.deepEqual(inventory.datastores, [
      { id: 'C:', name: 'C:', type: '', capacity: 0, free: 0, hostIds: ['XO-HYPERV-01'] },
      { id: 'D:', name: 'D:', type: '', capacity: 0, free: 0, hostIds: ['XO-HYPERV-01'] },
      { id: '\\\\nas01\\vms', name: '\\\\nas01\\vms', type: '', capacity: 0, free: 0, hostIds: ['XO-HYPERV-01'] },
    ])
    assert.deepEqual(
      inventory.vms.map(vm => vm.datastoreIds),
      [['C:'], ['C:', 'D:', '\\\\nas01\\vms']]
    )
    assert.deepEqual(
      inventory.vms[1].disks.map(disk => disk.datastoreId),
      ['C:', '\\\\nas01\\vms']
    )
  })

  it('keeps a pass-through disk, as a raw device mapping without datastore', function () {
    const {
      datastores,
      vms: [vm],
    } = hypervToXoV2vInventory(
      hypervInventory({
        vms: [
          hypervVm({
            disks: [hypervDisk({ capacity: undefined, chainPaths: [], format: undefined, isPassThrough: true })],
          }),
        ],
      })
    )

    assert.deepEqual(datastores, [])
    assert.deepEqual(
      { datastoreId: vm.disks[0].datastoreId, capacity: vm.disks[0].capacity, isRdm: vm.disks[0].isRdm },
      { datastoreId: '', capacity: 0, isRdm: true }
    )
  })

  it('gives a port group of its own to each access VLAN used on a switch', function () {
    const nic = (key: string, vlan?: number) => ({
      key,
      label: 'Network Adapter',
      macAddress: '00:15:5d:aa:bb:01',
      isDynamicMac: false,
      switchId: SWITCH_ID,
      switchName: 'xo-external',
      vlan,
      ipAddresses: [],
    })
    const inventory = hypervToXoV2vInventory(
      hypervInventory({
        vms: [hypervVm({ nics: [nic('nic-1'), nic('nic-2', 42)] }), hypervVm({ id: 'vm-2', nics: [nic('nic-3', 42)] })],
      })
    )

    assert.deepEqual(inventory.portGroups, [
      { id: SWITCH_ID, name: 'xo-external' },
      { id: `${SWITCH_ID}/vlan-42`, name: 'xo-external', vlan: 42 },
    ])
    assert.deepEqual(
      inventory.vms.flatMap(vm => vm.nics.map(({ portGroupId }) => portGroupId)),
      [SWITCH_ID, `${SWITCH_ID}/vlan-42`, `${SWITCH_ID}/vlan-42`]
    )
  })
})
