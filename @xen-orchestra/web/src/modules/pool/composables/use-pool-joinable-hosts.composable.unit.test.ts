import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { usePoolJoinableHosts } from '@/modules/pool/composables/use-pool-joinable-hosts.composable.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createServer } from '@/test/create-server.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoCollections('host')

mockXoServerCollection()

const POOL_ID = 'pool-1' as FrontXoPool['id']
const STANDALONE_POOL_ID = 'pool-2' as FrontXoPool['id']
const OTHER_STANDALONE_POOL_ID = 'pool-3' as FrontXoPool['id']
const CLUSTERED_POOL_ID = 'pool-4' as FrontXoPool['id']

const poolHost = createHost({ id: 'pool-host' as FrontXoHost['id'], $pool: POOL_ID })

const standaloneHost = createHost({ id: 'standalone-host' as FrontXoHost['id'], $pool: STANDALONE_POOL_ID })

const otherStandaloneHost = createHost({
  id: 'other-standalone-host' as FrontXoHost['id'],
  $pool: OTHER_STANDALONE_POOL_ID,
})

const clusteredHosts = [
  createHost({ id: 'clustered-host-1' as FrontXoHost['id'], $pool: CLUSTERED_POOL_ID }),
  createHost({ id: 'clustered-host-2' as FrontXoHost['id'], $pool: CLUSTERED_POOL_ID }),
]

const standaloneServer = createServer({ id: 'server-2' as FrontXoServer['id'], poolId: STANDALONE_POOL_ID })

const otherStandaloneServer = createServer({
  id: 'server-3' as FrontXoServer['id'],
  poolId: OTHER_STANDALONE_POOL_ID,
})

const joinPoolPrivilege = createPrivilege({ resource: 'host', action: 'join-pool' })

const deleteServerPrivilege = createPrivilege({ resource: 'server', action: 'delete' })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.hosts.value = [poolHost, standaloneHost, otherStandaloneHost, ...clusteredHosts]
  serverCollectionMock.reset()
  serverCollectionMock.servers.value = [standaloneServer, otherStandaloneServer]
})

function mountJoinableHosts() {
  return mountComposable(() => usePoolJoinableHosts()).wrapper.vm
}

describe('getJoinableHosts', () => {
  it('returns the hosts alone in another pool', () => {
    expect(mountJoinableHosts().getJoinableHosts(POOL_ID)).toEqual([standaloneHost, otherStandaloneHost])
  })
})

describe('getSourceServer', () => {
  it('returns the server of the pool of the host', () => {
    expect(mountJoinableHosts().getSourceServer(standaloneHost)).toEqual(standaloneServer)
  })

  it('returns nothing for a host whose server is unknown', () => {
    serverCollectionMock.servers.value = []

    expect(mountJoinableHosts().getSourceServer(standaloneHost)).toBeUndefined()
  })
})

describe('isJoinableHostRestricted', () => {
  it('is false for an admin', () => {
    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(false)
  })

  it('is false for a user allowed to make the host join a pool and to forget its server', () => {
    currentUserMock.logInUser([joinPoolPrivilege, deleteServerPrivilege])

    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(false)
  })

  it('is true for a user allowed to make another host only join a pool', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'host', action: 'join-pool', selector: `id:${otherStandaloneHost.id}` }),
      deleteServerPrivilege,
    ])

    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(true)
  })

  it('is true for a user not allowed to forget the server of the host', () => {
    currentUserMock.logInUser([
      joinPoolPrivilege,
      createPrivilege({ resource: 'server', action: 'delete', selector: `id:${otherStandaloneServer.id}` }),
    ])

    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(true)
  })

  it('is true for a user who cannot see the server of the host', () => {
    currentUserMock.logInUser([joinPoolPrivilege, deleteServerPrivilege])
    serverCollectionMock.servers.value = []

    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(true)
  })

  it('is false for an admin, even when the server of the host is unknown', () => {
    serverCollectionMock.servers.value = []

    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(false)
  })

  it('is true while the privileges of the user are loading', () => {
    currentUserMock.logInUser([joinPoolPrivilege, deleteServerPrivilege])
    currentUserMock.arePrivilegesReady.value = false

    expect(mountJoinableHosts().isJoinableHostRestricted(standaloneHost)).toBe(true)
  })
})

describe('areJoinableHostsRestricted', () => {
  it('is true when the user can make none of the joinable hosts join the pool', () => {
    currentUserMock.logInUser([deleteServerPrivilege])

    expect(mountJoinableHosts().areJoinableHostsRestricted(POOL_ID)).toBe(true)
  })

  it('is false when the user can make one of the joinable hosts join the pool', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'host', action: 'join-pool', selector: `id:${otherStandaloneHost.id}` }),
      deleteServerPrivilege,
    ])

    expect(mountJoinableHosts().areJoinableHostsRestricted(POOL_ID)).toBe(false)
  })

  it('is false without any joinable host', () => {
    currentUserMock.logInUser()
    xoCollectionsMock.hosts.value = [poolHost, ...clusteredHosts]

    expect(mountJoinableHosts().areJoinableHostsRestricted(POOL_ID)).toBe(false)
  })
})
