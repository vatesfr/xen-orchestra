import { type FrontXoSr, srFields } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { PrivilegeRequest } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

// What the server requires to create an empty VDI on an SR
export function getEmptyVdiPrivilegeRequest(srId: FrontXoSr['id']) {
  return {
    resource: 'vdi',
    action: 'create',
    objects: { srId },
    knownFields: ['srId'],
  } satisfies PrivilegeRequest<'vdi', { srId: FrontXoSr['id'] }>
}

// What the server requires to import a file as a VDI of an SR
export function getVdiFileImportPrivilegeRequest(sr: FrontXoSr) {
  return {
    resource: 'sr',
    action: 'import:vdi:upload',
    objects: sr,
    knownFields: srFields,
  } satisfies PrivilegeRequest<'sr', FrontXoSr>
}

// What the server requires to download a URL as a VDI of an SR
export function getVdiUrlImportPrivilegeRequest(sr: FrontXoSr) {
  return {
    resource: 'sr',
    action: 'import:vdi:url',
    objects: sr,
    knownFields: srFields,
  } satisfies PrivilegeRequest<'sr', FrontXoSr>
}

// What the server requires to attach a VDI to a VM
export function getVdiAttachPrivilegeRequest(vmId: FrontXoVm['id']) {
  return {
    resource: 'vbd',
    action: 'create',
    objects: { VM: vmId },
    knownFields: ['VM'],
  } satisfies PrivilegeRequest<'vbd', { VM: FrontXoVm['id'] }>
}
