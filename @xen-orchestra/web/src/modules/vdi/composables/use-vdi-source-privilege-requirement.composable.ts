import {
  type FrontXoSr,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import {
  getEmptyVdiPrivilegeRequest,
  getVdiAttachPrivilegeRequest,
  getVdiFileImportPrivilegeRequest,
  getVdiUrlImportPrivilegeRequest,
} from '@/modules/vdi/utils/vdi-source-privilege.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'

// For the `validate` of the jobs creating or importing a VDI: what the server will require of the user
export function useVdiSourcePrivilegeRequirement() {
  const { requirePrivilege } = useJobPrivilegeRequirement()

  const { getSrById } = useXoSrCollection()

  const requireSourcePrivilegeOnSr: Record<VdiFormSource, (sr: FrontXoSr) => void> = {
    [VDI_SOURCE.EMPTY]: sr => requirePrivilege(getEmptyVdiPrivilegeRequest(sr.id)),
    [VDI_SOURCE.FILE]: sr => requirePrivilege(getVdiFileImportPrivilegeRequest(sr)),
    [VDI_SOURCE.URL]: sr => requirePrivilege(getVdiUrlImportPrivilegeRequest(sr)),
  }

  function requireSourcePrivilege(source: VdiFormSource, { srId, vm }: Pick<VdiBasePayload, 'srId' | 'vm'>) {
    const sr = getSrById(srId)

    // An SR the collection does not hold cannot be checked here: the server decides
    if (sr !== undefined) {
      requireSourcePrivilegeOnSr[source](sr)
    }

    if (vm !== undefined) {
      requirePrivilege(getVdiAttachPrivilegeRequest(vm))
    }
  }

  return { requireSourcePrivilege }
}
