import { useXoKubernetesClusterReconciliationResumeJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-reconciliation-resume.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountResumeJob(cluster: XoKubernetesCluster) {
  return mountComposable(() => useXoKubernetesClusterReconciliationResumeJob(cluster)).wrapper.vm
}

describe('validate', () => {
  itCanRun([
    {
      name: 'can run on a paused cluster',
      mountJob: () => mountResumeJob(createKubernetesCluster({ is_reconciliation_paused: true })),
    },
  ])

  itCannotRun(
    (
      [
        {
          case: 'on a cluster being deleted',
          cluster: createKubernetesCluster({ is_reconciliation_paused: true, is_deleting: true }),
          key: 'cluster-being-deleted',
        },
        {
          case: 'on a deleted cluster',
          cluster: createKubernetesCluster({ is_reconciliation_paused: true, phase: 'Deleted' }),
          key: 'cluster-being-deleted',
        },
        {
          case: 'on a cluster being upgraded, which CAPI refuses to resume',
          cluster: createKubernetesCluster({ is_reconciliation_paused: true, is_upgrading: true }),
          key: 'cluster-being-upgraded',
        },
        {
          case: 'on a reconciled cluster',
          cluster: createKubernetesCluster(),
          key: 'job:cluster-resume-reconciliation:not-paused',
        },
      ] as const
    ).map(({ case: name, cluster, key }) => ({
      name: `cannot run ${name}`,
      mountJob: () => mountResumeJob(cluster),
      errorMessage: t(key),
    }))
  )
})

describe('isRestricted', () => {
  it('is set for a user who is not an admin, even with every Kubernetes privilege', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'kubernetes-cluster', action: '*' })])

    const job = mountResumeJob(createKubernetesCluster({ is_reconciliation_paused: true }))

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an admin', () => {
    const job = mountResumeJob(createKubernetesCluster({ is_reconciliation_paused: true }))

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the cluster is checked', () => {
    currentUserMock.logInUser()

    expect(mountResumeJob(createKubernetesCluster()).isRestricted).toBe(true)
  })
})
