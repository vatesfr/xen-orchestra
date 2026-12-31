import { type FrontXoHost, hostFields } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type FrontXoVdi, vdiFields } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import {
  type FrontXoVmTemplate,
  vmTemplateFields,
} from '@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'

export function useNewVmRestrictions() {
  const { cannot } = useCurrentUserPrivileges()

  function isNewVmPoolRestricted(pool: FrontXoPool) {
    return cannot({ resource: 'pool', action: 'create:vm', objects: pool, knownFields: poolFields })
  }

  function isNewVmTemplateRestricted(template: FrontXoVmTemplate) {
    return cannot({ resource: 'vm-template', action: 'instantiate', objects: template, knownFields: vmTemplateFields })
  }

  function isNewVmIsoRestricted(iso: FrontXoVdi) {
    return cannot({ resource: 'vdi', action: 'boot', objects: iso, knownFields: vdiFields })
  }

  function isNewVmAffinityHostRestricted(host: FrontXoHost) {
    return cannot({ resource: 'host', action: 'allow-vm', objects: host, knownFields: hostFields })
  }

  return { isNewVmPoolRestricted, isNewVmTemplateRestricted, isNewVmIsoRestricted, isNewVmAffinityHostRestricted }
}
