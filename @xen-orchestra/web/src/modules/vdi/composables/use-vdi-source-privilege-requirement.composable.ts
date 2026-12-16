import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { checkVdiSourcePrivilege, getVdiAttachPrivilegeRequest } from '@/modules/vdi/utils/vdi-source-privilege.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'

// For the `validate` of the jobs creating or importing a VDI: what the server will require of the user
export function useVdiSourcePrivilegeRequirement() {
  const { requirePrivilege } = useJobPrivilegeRequirement()

  const { getSrById } = useXoSrCollection()

  function requireSourcePrivilege(source: VdiFormSource, { srId, vm }: Pick<VdiBasePayload, 'srId' | 'vm'>) {
    const sr = getSrById(srId)

    // An SR the collection does not hold cannot be checked here: the server decides
    if (sr !== undefined) {
      checkVdiSourcePrivilege(source, sr, requirePrivilege)
    }

    if (vm !== undefined) {
      requirePrivilege(getVdiAttachPrivilegeRequest(vm))
    }
  }

  return { requireSourcePrivilege }
}
