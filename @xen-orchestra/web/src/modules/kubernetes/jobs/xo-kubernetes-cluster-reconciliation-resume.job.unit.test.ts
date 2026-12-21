import { useXoKubernetesClusterReconciliationResumeJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-reconciliation-resume.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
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
