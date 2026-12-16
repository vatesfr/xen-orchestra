import { type FrontXoSr, srFields } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { PrivilegeRequest } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

export function getEmptyVdiPrivilegeRequest(srId: FrontXoSr['id']) {
  return {
    resource: 'vdi',
    action: 'create',
    objects: { srId },
    knownFields: ['srId'],
  } satisfies PrivilegeRequest<'vdi', { srId: FrontXoSr['id'] }>
}

export function getVdiFileImportPrivilegeRequest(sr: FrontXoSr) {
  return {
    resource: 'sr',
    action: 'import:vdi:upload',
    objects: sr,
    knownFields: srFields,
  } satisfies PrivilegeRequest<'sr', FrontXoSr>
}

export function getVdiUrlImportPrivilegeRequest(sr: FrontXoSr) {
  return {
    resource: 'sr',
    action: 'import:vdi:url',
    objects: sr,
    knownFields: srFields,
  } satisfies PrivilegeRequest<'sr', FrontXoSr>
}

export function getVdiAttachPrivilegeRequest(vmId: FrontXoVm['id']) {
  return {
    resource: 'vbd',
    action: 'create',
    objects: { VM: vmId },
    knownFields: ['VM'],
  } satisfies PrivilegeRequest<'vbd', { VM: FrontXoVm['id'] }>
}
