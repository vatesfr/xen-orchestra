import { useXoKubernetesClusterUpgradeJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-upgrade.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountUpgradeJob(cluster: XoKubernetesCluster | undefined) {
  return mountComposable(() => useXoKubernetesClusterUpgradeJob(() => cluster, undefined)).wrapper.vm
}

describe('validate', () => {
  itCanRun([{ name: 'can run on a running cluster', mountJob: () => mountUpgradeJob(createKubernetesCluster()) }])

  itCannotRun([
    {
      name: 'cannot run without a cluster',
      mountJob: () => mountUpgradeJob(undefined),
      errorMessage: t('job:cluster-upgrade:missing-cluster'),
    },
    ...(
      [
        { case: 'on a paused cluster', cluster: createKubernetesCluster({ is_reconciliation_paused: true }) },
        { case: 'on a cluster being upgraded', cluster: createKubernetesCluster({ is_upgrading: true }) },
        { case: 'on a cluster being deleted', cluster: createKubernetesCluster({ is_deleting: true }) },
        { case: 'on a Failed cluster', cluster: createKubernetesCluster({ phase: 'Failed' }) },
      ] as const
    ).map(({ case: name, cluster }) => ({
      name: `cannot run ${name}`,
      mountJob: () => mountUpgradeJob(cluster),
      errorMessage: t('job:cluster-upgrade:not-upgradable'),
    })),
  ])
})

describe('isRestricted', () => {
  it('is set for a user who is not an admin, even with every Kubernetes privilege', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'kubernetes-cluster', action: '*' })])

    const job = mountUpgradeJob(createKubernetesCluster())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an admin', () => {
    const job = mountUpgradeJob(createKubernetesCluster())

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the cluster is checked', () => {
    currentUserMock.logInUser()

    expect(mountUpgradeJob(createKubernetesCluster({ is_reconciliation_paused: true })).isRestricted).toBe(true)
  })
})
