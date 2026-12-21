import { useKubernetesClusterCreator } from '@/modules/kubernetes/composables/use-kubernetes-cluster-creator.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createUser } from '@/test/create-user.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoUser, userResourceMock } from '@/test/mock-xo-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'

mockXoUser()

const useXoUserResourceMock = mockedExport(useXoUserResource)

const CREATOR_ID = 'user-creator' as XoUser['id']

const clusterWithCreator = createKubernetesCluster({ created_by_xo_user_id: CREATOR_ID })

const readCreatorPrivilege = createPrivilege({ resource: 'user', action: 'read', selector: `id:${CREATOR_ID}` })

function mountClusterCreator(cluster: XoKubernetesCluster = clusterWithCreator) {
  return mountComposableWithI18n(() => useKubernetesClusterCreator(cluster))
}

beforeEach(() => {
  userResourceMock.reset()
})

describe('useKubernetesClusterCreator', () => {
  it('reads the creator of the cluster for an admin', () => {
    userResourceMock.user.value = createUser({ id: CREATOR_ID, username: 'alice' })

    const result = mountClusterCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
    expect(result.creatorLabel).toBe('alice')
  })

  it('labels a creator without a username with their email', () => {
    userResourceMock.user.value = createUser({ id: CREATOR_ID, email: 'alice@example.com' })

    expect(mountClusterCreator().creatorLabel).toBe('alice@example.com')
  })

  it('labels a creator the current user cannot read as unknown, without fetching it', () => {
    currentUserMock.setAdmin(false)

    const result = mountClusterCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(false)
    expect(result.creatorLabel).toBe(result.t('unknown'))
  })

  it('reads a creator the privileges of the current user allow to read', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [readCreatorPrivilege]

    mountClusterCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
  })

  it('reads a creator that a privilege may allow to read, depending on a field only the server knows', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [{ ...readCreatorPrivilege, selector: 'permission:none' }]

    mountClusterCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
  })

  it('reads the creator when the current user created the cluster', () => {
    currentUserMock.currentUser.value = createUser({ id: CREATOR_ID, permission: 'none' })

    mountClusterCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
  })

  it('labels the creator of a cluster created outside XO as unknown, without fetching anything', () => {
    const result = mountClusterCreator(createKubernetesCluster())

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(false)
    expect(result.creatorLabel).toBe(result.t('unknown'))
  })
})
