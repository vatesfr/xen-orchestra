import {
  V2V_PLATFORM,
  type XoV2vConnection,
  type XoV2vDisk,
  type XoV2vInventory,
  type XoV2vNic,
  type XoV2vVm,
} from '@vates/types'

// HTTPS for vSphere, WinRM over HTTP for Hyper-V
export const V2V_DEFAULT_PORTS: Record<V2V_PLATFORM, number> = {
  [V2V_PLATFORM.VMWARE]: 443,
  [V2V_PLATFORM.HYPERV]: 5985,
}

export function normalizeV2vHost(host: string): string {
  return host.trim().toLowerCase()
}

export function getV2vAddress({ host, port }: Pick<XoV2vConnection, 'host' | 'port'>): `${string}:${number}` {
  return `${normalizeV2vHost(host)}:${port}`
}

export function isV2vVcenter(product: string | undefined): boolean {
  return product !== undefined && /vcenter/i.test(product)
}

// A standalone ESXi or a Hyper-V host has no instance UUID: its identity is the address it is reached at (spec,
// accepted limitation)
export function getV2vSourceId(
  connection: Pick<XoV2vConnection, 'host' | 'port'>,
  instanceUuid: string | undefined
): string {
  if (instanceUuid) {
    return instanceUuid
  }

  return getV2vAddress(connection)
}

// Without inventory (no source connected), a VM has no host to find
export function findV2vVmHost(inventory: Pick<XoV2vInventory, 'hosts'> | undefined, vm: Pick<XoV2vVm, 'hostId'>) {
  return inventory?.hosts.find(host => host.id === vm.hostId)
}

// Without inventory (no source connected) or missing from it, a datastore is named by its id rather than not at all
export function getV2vDatastoreName(
  inventory: Pick<XoV2vInventory, 'datastores'> | undefined,
  id: XoV2vDisk['datastoreId']
): string {
  return inventory?.datastores.find(datastore => datastore.id === id)?.name ?? id
}

export function findV2vPortGroup(
  inventory: Pick<XoV2vInventory, 'portGroups'> | undefined,
  id: XoV2vNic['portGroupId']
) {
  return inventory?.portGroups.find(portGroup => portGroup.id === id)
}

export function getV2vVmDatacenterName(
  inventory: Pick<XoV2vInventory, 'hosts' | 'datacenters'> | undefined,
  vm: Pick<XoV2vVm, 'hostId'>
): string | undefined {
  const datacenterId = findV2vVmHost(inventory, vm)?.datacenterId

  return inventory?.datacenters.find(datacenter => datacenter.id === datacenterId)?.name
}
