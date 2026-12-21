import { useXoKubernetesClusterDeleteJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-delete.job.ts'
import type { KubernetesClusterPhase, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

// `user-1` is the user `currentUserMock.logInUser` logs in
const OWN_CLUSTERS_DELETE_PRIVILEGE = createPrivilege({
  resource: 'kubernetes-cluster',
  action: 'delete',
  selector: 'created_by_xo_user_id:user-1',
})

function mountDeleteJob(clusters: XoKubernetesCluster[]) {
  return mountComposable(() => useXoKubernetesClusterDeleteJob(clusters)).wrapper.vm
}

describe('validate', () => {
  itCanRun(
    (['Provisioned', 'Running', 'Updating', 'Failed'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `can run on a ${phase} cluster`,
      mountJob: () => mountDeleteJob([createKubernetesCluster({ phase })]),
    }))
  )

  itCannotRun([
    {
      name: 'cannot run without clusters',
      mountJob: () => mountDeleteJob([]),
      errorMessage: t('job:cluster-delete:missing-cluster'),
    },
    {
      name: 'cannot run when a cluster is being deleted',
      mountJob: () =>
        mountDeleteJob([createKubernetesCluster(), createKubernetesCluster({ id: 'cluster-2', is_deleting: true })]),
      errorMessage: t('cluster-being-deleted'),
    },
    {
      name: 'cannot run on a Deleting cluster',
      mountJob: () => mountDeleteJob([createKubernetesCluster({ phase: 'Deleting' })]),
      errorMessage: t('cluster-being-deleted'),
    },
    {
      name: 'cannot run when a cluster is being upgraded, which CAPI refuses to delete',
      mountJob: () =>
        mountDeleteJob([createKubernetesCluster(), createKubernetesCluster({ id: 'cluster-2', is_upgrading: true })]),
      errorMessage: t('cluster-being-upgraded'),
    },
    {
      name: 'cannot run when a cluster has a phase which cannot be deleted',
      mountJob: () =>
        mountDeleteJob([createKubernetesCluster(), createKubernetesCluster({ id: 'cluster-2', phase: 'Pending' })]),
      errorMessage: t('cluster:bad-phase'),
    },
    ...(['Pending', 'Provisioning', 'Deleted', 'Unknown'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `cannot run on a ${phase} cluster`,
      mountJob: () => mountDeleteJob([createKubernetesCluster({ phase })]),
      errorMessage: t('cluster:bad-phase'),
    })),
  ])
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to delete the cluster', () => {
    currentUserMock.logInUser()

    const job = mountDeleteJob([createKubernetesCluster()])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to delete the cluster', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'kubernetes-cluster', action: 'delete' })])

    const job = mountDeleteJob([createKubernetesCluster()])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set as soon as the user is not allowed to delete one of the clusters', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: 'delete', selector: 'id:cluster-1' }),
    ])

    const job = mountDeleteJob([createKubernetesCluster(), createKubernetesCluster({ id: 'cluster-2' })])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a cluster the user created, when they may only delete their own clusters', () => {
    currentUserMock.logInUser([OWN_CLUSTERS_DELETE_PRIVILEGE])

    const job = mountDeleteJob([createKubernetesCluster({ created_by_xo_user_id: 'user-1' })])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a cluster created outside XO, when the user may only delete their own clusters', () => {
    currentUserMock.logInUser([OWN_CLUSTERS_DELETE_PRIVILEGE])

    const job = mountDeleteJob([createKubernetesCluster()])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set before the state of the clusters is checked', () => {
    currentUserMock.logInUser()

    const job = mountDeleteJob([createKubernetesCluster({ is_deleting: true })])

    expect(job.isRestricted).toBe(true)
  })

  it('is not set without any cluster to delete', () => {
    currentUserMock.logInUser()

    const job = mountDeleteJob([])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
