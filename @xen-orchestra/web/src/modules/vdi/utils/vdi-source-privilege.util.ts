import { type FrontXoSr, srFields } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { PrivilegeRequest } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import type { SupportedResource } from '@xen-orchestra/acl'

type PrivilegeCheck<TResult> = <TResource extends SupportedResource, TObject extends object>(
  request: Required<PrivilegeRequest<TResource, TObject>>
) => TResult

function getEmptyVdiPrivilegeRequest(srId: FrontXoSr['id']) {
  return {
    resource: 'vdi',
    action: 'create',
    objects: { srId },
    knownFields: ['srId'],
  } satisfies PrivilegeRequest<'vdi', { srId: FrontXoSr['id'] }>
}

function getVdiFileImportPrivilegeRequest(sr: FrontXoSr) {
  return {
    resource: 'sr',
    action: 'import:vdi:upload',
    objects: sr,
    knownFields: srFields,
  } satisfies PrivilegeRequest<'sr', FrontXoSr>
}

function getVdiUrlImportPrivilegeRequest(sr: FrontXoSr) {
  return {
    resource: 'sr',
    action: 'import:vdi:url',
    objects: sr,
    knownFields: srFields,
  } satisfies PrivilegeRequest<'sr', FrontXoSr>
}

// Takes the check as a callback: the requests of the sources have different types, so no single type holds them
export function checkVdiSourcePrivilege<TResult>(source: VdiFormSource, sr: FrontXoSr, check: PrivilegeCheck<TResult>) {
  const sourceChecks: Record<VdiFormSource, () => TResult> = {
    [VDI_SOURCE.EMPTY]: () => check(getEmptyVdiPrivilegeRequest(sr.id)),
    [VDI_SOURCE.FILE]: () => check(getVdiFileImportPrivilegeRequest(sr)),
    [VDI_SOURCE.URL]: () => check(getVdiUrlImportPrivilegeRequest(sr)),
  }

  return sourceChecks[source]()
}

export function getVdiAttachPrivilegeRequest(vmId: FrontXoVm['id']) {
  return {
    resource: 'vbd',
    action: 'create',
    objects: { VM: vmId },
    knownFields: ['VM'],
  } satisfies PrivilegeRequest<'vbd', { VM: FrontXoVm['id'] }>
}
