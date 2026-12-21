import { useXoKubernetesClusterDeleteJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-delete.job.ts'
import type { KubernetesClusterPhase, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'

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
