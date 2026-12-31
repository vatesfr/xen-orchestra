import {
  type FrontXoHost,
  hostFields,
  useXoHostCollection,
} from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

export function useVmMigrationHosts() {
  const { hosts } = useXoHostCollection()

  const { cannot } = useCurrentUserPrivileges()

  function getMigrationHosts(vm: FrontXoVm) {
    return hosts.value.filter(host => host.id !== vm.$container)
  }

  function isMigrationHostRestricted(host: FrontXoHost) {
    return cannot({ resource: 'host', action: 'migrate-receive', objects: host, knownFields: hostFields })
  }

  function areMigrationHostsRestricted(vm: FrontXoVm) {
    const migrationHosts = getMigrationHosts(vm)

    return migrationHosts.length > 0 && migrationHosts.every(host => isMigrationHostRestricted(host))
  }

  return { getMigrationHosts, isMigrationHostRestricted, areMigrationHostsRestricted }
}
