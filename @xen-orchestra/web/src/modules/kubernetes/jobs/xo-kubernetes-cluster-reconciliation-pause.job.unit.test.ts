import { useXoKubernetesClusterReconciliationPauseJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-reconciliation-pause.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountPauseJob(cluster: XoKubernetesCluster) {
  return mountComposable(() => useXoKubernetesClusterReconciliationPauseJob(cluster)).wrapper.vm
}

describe('validate', () => {
  itCanRun([{ name: 'can run on a reconciled cluster', mountJob: () => mountPauseJob(createKubernetesCluster()) }])

  itCannotRun(
    (
      [
        {
          case: 'on a cluster being deleted',
          cluster: createKubernetesCluster({ is_deleting: true }),
          key: 'cluster-being-deleted',
        },
        {
          case: 'on a deleted cluster',
          cluster: createKubernetesCluster({ phase: 'Deleted' }),
          key: 'cluster-being-deleted',
        },
        {
          case: 'on a cluster being upgraded, which CAPI refuses to pause',
          cluster: createKubernetesCluster({ is_upgrading: true }),
          key: 'cluster-being-upgraded',
        },
        {
          case: 'on a paused cluster',
          cluster: createKubernetesCluster({ is_reconciliation_paused: true }),
          key: 'job:cluster-pause-reconciliation:already-paused',
        },
      ] as const
    ).map(({ case: name, cluster, key }) => ({
      name: `cannot run ${name}`,
      mountJob: () => mountPauseJob(cluster),
      errorMessage: t(key),
    }))
  )
})
