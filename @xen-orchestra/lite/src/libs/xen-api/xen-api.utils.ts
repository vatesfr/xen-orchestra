import { TASK_STATUS_TYPE } from '@/libs/xen-api/xen-api.enums.ts'
import type {
  ObjectType,
  RawObjectType,
  RawTypeToType,
  RawXenApiRecord,
  TypeToRawType,
  XenApiRecord,
  XenApiTask,
} from '@/libs/xen-api/xen-api.types.ts'

export const XEN_API_OBJECT_TYPES = {
  bond: 'Bond',
  certificate: 'Certificate',
  cluster: 'Cluster',
  cluster_host: 'Cluster_host',
  dr_task: 'DR_task',
  feature: 'Feature',
  gpu_group: 'GPU_group',
  pbd: 'PBD',
  pci: 'PCI',
  pgpu: 'PGPU',
  pif: 'PIF',
  pif_metrics: 'PIF_metrics',
  pusb: 'PUSB',
  pvs_cache_storage: 'PVS_cache_storage',
  pvs_proxy: 'PVS_proxy',
  pvs_server: 'PVS_server',
  pvs_site: 'PVS_site',
  sdn_controller: 'SDN_controller',
  sm: 'SM',
  sr: 'SR',
  usb_group: 'USB_group',
  vbd: 'VBD',
  vbd_metrics: 'VBD_metrics',
  vdi: 'VDI',
  vgpu: 'VGPU',
  vgpu_type: 'VGPU_type',
  vif: 'VIF',
  vif_metrics: 'VIF_metrics',
  vlan: 'VLAN',
  vm: 'VM',
  vmpp: 'VMPP',
  vmss: 'VMSS',
  vm_appliance: 'VM_appliance',
  vm_guest_metrics: 'VM_guest_metrics',
  vm_metrics: 'VM_metrics',
  vusb: 'VUSB',
  blob: 'blob',
  console: 'console',
  crashdump: 'crashdump',
  host: 'host',
  host_cpu: 'host_cpu',
  host_crashdump: 'host_crashdump',
  host_metrics: 'host_metrics',
  host_patch: 'host_patch',
  message: 'message',
  network: 'network',
  network_sriov: 'network_sriov',
  pool: 'pool',
  pool_patch: 'pool_patch',
  pool_update: 'pool_update',
  role: 'role',
  secret: 'secret',
  subject: 'subject',
  task: 'task',
  tunnel: 'tunnel',
  vtpm: 'VTPM',
} as const

export const rawTypeToType = <RawType extends RawObjectType>(rawType: RawType): RawTypeToType<RawType> =>
  rawType.toLowerCase() as Lowercase<RawType>

export const typeToRawType = <Type extends ObjectType>(type: Type): TypeToRawType<Type> => XEN_API_OBJECT_TYPES[type]

export const buildXoObject = <T extends XenApiRecord<ObjectType>>(
  record: RawXenApiRecord<T>,
  params: { opaqueRef: T['$ref'] }
) => {
  return {
    ...record,
    $ref: params.opaqueRef,
  } as T
}

const parseXmlRpcValue = (value: Element): unknown => {
  const typedValue = value.firstElementChild

  if (typedValue === null) {
    return value.textContent
  }

  switch (typedValue.tagName) {
    case 'array':
      return Array.from(typedValue.querySelectorAll(':scope > data > value'), parseXmlRpcValue)
    case 'boolean':
      return typedValue.textContent === '1'
    case 'double':
    case 'i4':
    case 'int':
      return Number(typedValue.textContent)
    case 'struct':
      return Object.fromEntries(
        Array.from(typedValue.children, ({ children: [name, memberValue] }) => [
          name.textContent,
          parseXmlRpcValue(memberValue),
        ])
      )
    default:
      return typedValue.textContent
  }
}

export const getTaskResult = ({ status, result, error_info }: Pick<XenApiTask, 'status' | 'result' | 'error_info'>) => {
  if (status === TASK_STATUS_TYPE.FAILURE) {
    const [code, ...params] = error_info
    throw Object.assign(new Error(code), { data: params })
  }

  if (status === TASK_STATUS_TYPE.CANCELLED) {
    throw new Error('task cancelled')
  }

  if (result === '') {
    return result
  }

  const document = new DOMParser().parseFromString(result, 'text/xml')

  if (document.querySelector('parsererror') !== null) {
    throw new Error(`cannot parse task result: ${result}`)
  }

  return parseXmlRpcValue(document.documentElement)
}
