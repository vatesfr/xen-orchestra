import {
  V2V_DISK_MODE,
  V2V_FIRMWARE,
  V2V_VM_POWER_STATE,
  type HypervInventory,
  type HypervVm,
  type HypervVmDisk,
  type HypervVmNic,
  type VmwareCluster,
  type VmwareDatastore,
  type VmwareHost,
  type VmwareInventory,
  type VmwareNetwork,
  type VmwareVm,
  type VmwareVmDisk,
  type VmwareVmNic,
  type XoV2vCluster,
  type XoV2vDatacenter,
  type XoV2vDatastore,
  type XoV2vDisk,
  type XoV2vHost,
  type XoV2vInventory,
  type XoV2vNic,
  type XoV2vPortGroup,
  type XoV2vVm,
} from '@vates/types'

// The raw inventory of `@xen-orchestra/vmware-explorer` is shaped after the VMware API: the contract of the wizard
// only keeps what it shows, with relations pointing up (host → cluster → datacenter) instead of down

type LocatedCluster = VmwareCluster & { datacenter: string }
type LocatedHost = VmwareHost & { datacenter: string }
type MigratableVm = VmwareVm & { isTemplate: false }

// a cluster or a host outside of any datacenter cannot be shown in the tree of the source
const isLocatedCluster = (cluster: VmwareCluster): cluster is LocatedCluster => cluster.datacenter !== undefined
const isLocatedHost = (host: VmwareHost): host is LocatedHost => host.datacenter !== undefined

// a VMware template cannot be powered on, so it is not a VM to migrate
const isMigratableVm = (vm: VmwareVm): vm is MigratableVm => !vm.isTemplate

const DISK_MODES = new Set<string>(Object.values(V2V_DISK_MODE))

function toDiskMode(diskMode: string | undefined): V2V_DISK_MODE {
  // `persistent` is the default mode of vSphere when the backing does not say
  return diskMode !== undefined && DISK_MODES.has(diskMode) ? (diskMode as V2V_DISK_MODE) : V2V_DISK_MODE.PERSISTENT
}

function toCluster({ id, name, datacenter }: LocatedCluster): XoV2vCluster {
  return { id: id as XoV2vCluster['id'], name, datacenterId: datacenter as XoV2vDatacenter['id'] }
}

function toHost({ id, name, parent, datacenter }: LocatedHost, clusterIds: ReadonlySet<string>): XoV2vHost {
  // the parent of a standalone host is its own compute resource, not a cluster
  const clusterId = parent !== undefined && clusterIds.has(parent) ? (parent as XoV2vCluster['id']) : undefined
  return { id: id as XoV2vHost['id'], name, clusterId, datacenterId: datacenter as XoV2vDatacenter['id'] }
}

function toDatastore({ id, name, type, capacity, freeSpace, hosts }: VmwareDatastore): XoV2vDatastore {
  return {
    id: id as XoV2vDatastore['id'],
    // an inaccessible datastore can come without its summary
    name: name ?? id,
    type: type ?? '',
    capacity: capacity ?? 0,
    free: freeSpace ?? 0,
    hostIds: hosts as XoV2vHost['id'][],
  }
}

function toPortGroup(network: VmwareNetwork): XoV2vPortGroup {
  // a trunk carries VLAN ranges, which is not a VLAN of the network
  const vlan = network.distributed && typeof network.vlan === 'number' ? network.vlan : undefined
  return { id: network.id as XoV2vPortGroup['id'], name: network.name, vlan }
}

function toDisk({
  key,
  label,
  datastore,
  datastoreUrl,
  capacity,
  diskMode,
  rdm,
  encrypted,
  chainPaths,
}: VmwareVmDisk): XoV2vDisk {
  return {
    key: key as XoV2vDisk['key'],
    label,
    // a disk is always kept, even without a datastore: dropping it would hide it from the import
    datastoreId: (datastore ?? '') as XoV2vDatastore['id'],
    datastoreUrl,
    capacity,
    mode: toDiskMode(diskMode),
    isRdm: rdm,
    isEncrypted: encrypted,
    chainPaths,
  }
}

function toNic({ key, label, network, macAddress }: VmwareVmNic): XoV2vNic {
  return {
    key: key as XoV2vNic['key'],
    label,
    // undefined for an opaque (NSX) network, which is not listed as a port group
    portGroupId: network as XoV2vPortGroup['id'] | undefined,
    macAddress: macAddress ?? '',
  }
}

function toVm(vm: MigratableVm): XoV2vVm {
  return {
    id: vm.id as XoV2vVm['id'],
    instanceUuid: vm.instanceUuid ?? '',
    name: vm.name ?? vm.id,
    description: vm.annotation ?? '',
    powerState: vm.powerState ?? V2V_VM_POWER_STATE.POWERED_OFF,
    hostId: (vm.host ?? '') as XoV2vHost['id'],
    nCpus: vm.cpus ?? 0,
    memory: vm.memory ?? 0,
    firmware: vm.firmware === V2V_FIRMWARE.UEFI ? V2V_FIRMWARE.UEFI : V2V_FIRMWARE.BIOS,
    secureBoot: vm.secureBoot,
    datastoreIds: vm.datastores as XoV2vDatastore['id'][],
    snapshotCount: vm.snapshotCount,
    currentSnapshotId: vm.currentSnapshot,
    disks: vm.disks.map(toDisk),
    nics: vm.nics.map(toNic),
  }
}

export function toXoV2vInventory(inventory: Readonly<VmwareInventory>): XoV2vInventory {
  const clusters = inventory.clusters.filter(isLocatedCluster)
  const clusterIds = new Set(clusters.map(cluster => cluster.id))

  return {
    product: inventory.product ?? '',
    version: inventory.version ?? '',
    instanceUuid: inventory.instanceUuid,
    datacenters: inventory.datacenters.map(({ id, name }) => ({ id: id as XoV2vDatacenter['id'], name })),
    clusters: clusters.map(toCluster),
    hosts: inventory.hosts.filter(isLocatedHost).map(host => toHost(host, clusterIds)),
    datastores: inventory.datastores.map(toDatastore),
    portGroups: inventory.networks.map(toPortGroup),
    vms: inventory.vms.filter(isMigratableVm).map(toVm),
  }
}

// A Hyper-V host has neither datacenter nor datastore, and sets the VLAN on the network cards: its inventory is
// fitted to the same contract, so that the wizard shows it as it shows a standalone ESXi

// the disks are files on a drive of the host (`C:`) or on a SMB share (`\\server\share`): this volume stands for the
// datastore of VMware
const WINDOWS_VOLUME_RE = /^(?:[A-Za-z]:|\\\\[^\\]+\\[^\\]+)/

function toVolumeId(windowsPath: string | undefined): XoV2vDatastore['id'] | undefined {
  const volume = windowsPath === undefined ? undefined : WINDOWS_VOLUME_RE.exec(windowsPath)?.[0]
  // Windows paths are case-insensitive
  return (volume?.startsWith('\\') ? volume.toLowerCase() : volume?.toUpperCase()) as XoV2vDatastore['id'] | undefined
}

// a VMware port group is a switch and a VLAN: a card with an access VLAN is given a port group of its own on its
// switch, so that the VLAN is shown without anything specific to Hyper-V in the contract
function toHypervPortGroupId({ switchId, vlan }: HypervVmNic): XoV2vPortGroup['id'] | undefined {
  if (switchId === undefined) {
    return undefined
  }
  return (vlan === undefined ? switchId : `${switchId}/vlan-${vlan}`) as XoV2vPortGroup['id']
}

function toHypervDisk({ key, label, capacity, chainPaths, isPassThrough }: HypervVmDisk): XoV2vDisk {
  return {
    key: key as XoV2vDisk['key'],
    label,
    // the volume of the attached file. A pass-through disk has no file: it is kept without datastore, as for VMware
    datastoreId: toVolumeId(chainPaths.at(-1)) ?? ('' as XoV2vDatastore['id']),
    // unknown for a pass-through disk and for a chain the host cannot read
    capacity: capacity ?? 0,
    // Hyper-V has no disk mode: a checkpoint always covers every disk, as it does for persistent VMware disks
    mode: V2V_DISK_MODE.PERSISTENT,
    isRdm: isPassThrough,
    // Hyper-V does not encrypt the files of a disk
    isEncrypted: false,
    chainPaths,
  }
}

function toHypervNic(nic: HypervVmNic): XoV2vNic {
  return {
    key: nic.key as XoV2vNic['key'],
    label: nic.label,
    portGroupId: toHypervPortGroupId(nic),
    macAddress: nic.macAddress ?? '',
  }
}

function toHypervVm(vm: HypervVm, hostId: XoV2vHost['id']): XoV2vVm {
  // every volume the import reads: a parent file can be on another volume than the attached one
  const volumeIds = vm.disks.flatMap(disk => disk.chainPaths.map(toVolumeId)).filter(id => id !== undefined)
  return {
    id: vm.id as XoV2vVm['id'],
    // the id of a Hyper-V VM is already a GUID
    instanceUuid: vm.id,
    name: vm.name,
    description: vm.notes,
    powerState: vm.powerState,
    hostId,
    nCpus: vm.cpus,
    memory: vm.memory,
    firmware: vm.firmware,
    secureBoot: vm.secureBoot,
    datastoreIds: [...new Set(volumeIds)],
    snapshotCount: vm.checkpointCount,
    currentSnapshotId: vm.currentCheckpointId,
    disks: vm.disks.map(toHypervDisk),
    nics: vm.nics.map(toHypervNic),
  }
}

export function hypervToXoV2vInventory({ host, switches, vms }: Readonly<HypervInventory>): XoV2vInventory {
  // only the VMs of the host itself are listed, even when it is a node of a cluster: it is shown as a standalone host
  const hostId = host.computerName as XoV2vHost['id']
  const xoVms = vms.map(vm => toHypervVm(vm, hostId))

  const portGroups = new Map<XoV2vPortGroup['id'], XoV2vPortGroup>()
  for (const { id, name } of switches) {
    portGroups.set(id as XoV2vPortGroup['id'], { id: id as XoV2vPortGroup['id'], name })
  }
  for (const nic of vms.flatMap(vm => vm.nics)) {
    const id = toHypervPortGroupId(nic)
    if (id !== undefined && !portGroups.has(id)) {
      portGroups.set(id, { id, name: nic.switchName ?? id, vlan: nic.vlan })
    }
  }

  return {
    product: host.caption,
    version: host.version,
    // no `instanceUuid`: as a standalone ESXi, the host is identified by its connection address
    datacenters: [],
    clusters: [],
    hosts: [{ id: hostId, name: host.computerName }],
    // the host does not report the size of its volumes: 0, as for a VMware datastore without summary
    datastores: [...new Set(xoVms.flatMap(vm => vm.datastoreIds))].map(id => ({
      id,
      name: id,
      type: '',
      capacity: 0,
      free: 0,
      hostIds: [hostId],
    })),
    portGroups: [...portGroups.values()],
    vms: xoVms,
  }
}
