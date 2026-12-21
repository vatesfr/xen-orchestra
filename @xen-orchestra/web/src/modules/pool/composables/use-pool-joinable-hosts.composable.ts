import {
  type FrontXoHost,
  hostFields,
  useXoHostCollection,
} from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { serverFields, useXoServerCollection } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'

export function usePoolJoinableHosts() {
  const { hosts, hostsByPool } = useXoHostCollection()

  const { serverByPool } = useXoServerCollection()

  const { cannot, isAdmin } = useCurrentUserPrivileges()

  function getJoinableHosts(poolId: FrontXoPool['id']) {
    return hosts.value.filter(host => host.$pool !== poolId && hostsByPool.value.get(host.$pool)?.length === 1)
  }

  function getSourceServer(host: FrontXoHost) {
    return serverByPool.value.get(host.$pool)?.[0]
  }

  function isJoinableHostRestricted(host: FrontXoHost) {
    if (cannot({ resource: 'host', action: 'join-pool', objects: host, knownFields: hostFields })) {
      return true
    }

    const sourceServer = getSourceServer(host)

    if (sourceServer === undefined) {
      return !isAdmin.value
    }

    return cannot({ resource: 'server', action: 'delete', objects: sourceServer, knownFields: serverFields })
  }

  function areJoinableHostsRestricted(poolId: FrontXoPool['id']) {
    const joinableHosts = getJoinableHosts(poolId)

    return joinableHosts.length > 0 && joinableHosts.every(host => isJoinableHostRestricted(host))
  }

  return { getJoinableHosts, getSourceServer, isJoinableHostRestricted, areJoinableHostsRestricted }
}
