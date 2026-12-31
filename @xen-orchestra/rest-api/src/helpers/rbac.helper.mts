import type { XapiXoRecord } from '@vates/types'
import type { SupportedResource } from '@xen-orchestra/acl'
import type { NonXapiListenerType, XoListenerType } from '../events/event.type.mjs'

export const XAPI_TYPE_BY_RBAC_RESOURCE: Partial<Record<SupportedResource, XapiXoRecord['type']>> = {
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
}

// non-XAPI resources are listed explicitly instead of assuming they have the name of their listener type
const NON_XAPI_LISTENER_TYPE_BY_RBAC_RESOURCE = {
  'acl-privilege': 'acl-privilege',
  'acl-role': 'acl-role',
  alarm: 'alarm',
  'backup-archive': 'backup-archive',
  'backup-job': 'backup-job',
  'backup-log': 'backup-log',
  'backup-repository': 'backup-repository',
  group: 'group',
  plugin: 'plugin',
  proxy: 'proxy',
  schedule: 'schedule',
  server: 'server',
  task: 'task',
  user: 'user',
} satisfies Record<Exclude<NonXapiListenerType, 'authentication_token'>, SupportedResource>

const LISTENER_TYPE_BY_RBAC_RESOURCE: Partial<Record<SupportedResource, XoListenerType>> = {
  ...XAPI_TYPE_BY_RBAC_RESOURCE,
  ...NON_XAPI_LISTENER_TYPE_BY_RBAC_RESOURCE,
}

const RBAC_RESOURCE_BY_LISTENER_TYPE = Object.fromEntries(
  Object.entries(LISTENER_TYPE_BY_RBAC_RESOURCE).map(([resource, type]) => [type, resource])
) as Partial<Record<XoListenerType, SupportedResource>>

// some resources have no listener (e.g. `restore-log`)
export function getListenerType(resource: SupportedResource): XoListenerType | undefined {
  return LISTENER_TYPE_BY_RBAC_RESOURCE[resource]
}

export function getRbacResource(type: XoListenerType): SupportedResource {
  const resource = RBAC_RESOURCE_BY_LISTENER_TYPE[type]

  if (resource === undefined) {
    throw new Error(`no resource found for ${type} listener type`)
  }

  return resource
}

/**
 * `sr` and `virtual_size` are deprecated, but still exposed for existing selectors.
 * They must hold the same values as `srId` and `size`: the ones which are really used.
 */
export function normalizeCreateVdiForRbac<
  T extends { size?: number; sr?: string; srId?: string; virtual_size?: number },
>(vdi: T) {
  const size = vdi.size ?? vdi.virtual_size
  const srId = vdi.srId ?? vdi.sr
  return { ...vdi, size, sr: srId, srId, virtual_size: size }
}
