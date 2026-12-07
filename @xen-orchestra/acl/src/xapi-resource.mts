import type { XapiXoRecord } from '@vates/types/xo'

import type { SupportedResource } from './class/privilege.mjs'

/**
 * The XAPI type of each ACL resource which has one.
 */
export const XAPI_TYPE_BY_ACL_RESOURCE = {
  message: 'message',
  gpuGroup: 'gpuGroup',
  host: 'host',
  network: 'network',
  pbd: 'PBD',
  pci: 'PCI',
  pgpu: 'PGPU',
  pif: 'PIF',
  pool: 'pool',
  sr: 'SR',
  vbd: 'VBD',
  vdi: 'VDI',
  'vdi-snapshot': 'VDI-snapshot',
  'vdi-unmanaged': 'VDI-unmanaged',
  vgpu: 'vgpu',
  vgpuType: 'vgpuType',
  vif: 'VIF',
  vm: 'VM',
  'vm-controller': 'VM-controller',
  'vm-snapshot': 'VM-snapshot',
  'vm-template': 'VM-template',
  vtpm: 'VTPM',
  sm: 'SM',
} satisfies Partial<Record<SupportedResource, XapiXoRecord['type']>>

export type XapiAclResource = keyof typeof XAPI_TYPE_BY_ACL_RESOURCE

/**
 * The ACL resource of a XAPI type, `undefined` when that type has none (e.g.
 * `host_patch`).
 */
export const ACL_RESOURCE_BY_XAPI_TYPE = Object.fromEntries(
  Object.entries(XAPI_TYPE_BY_ACL_RESOURCE).map(([resource, xapiType]) => [xapiType, resource])
) as Partial<Record<XapiXoRecord['type'], XapiAclResource>>
