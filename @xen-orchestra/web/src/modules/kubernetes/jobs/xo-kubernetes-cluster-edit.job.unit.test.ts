import { useXoKubernetesClusterEditJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-edit.job.ts'
import type { KubernetesClusterPhase, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountEditJob(cluster: XoKubernetesCluster) {
  return mountComposable(() => useXoKubernetesClusterEditJob(cluster, undefined)).wrapper.vm
}

describe('validate', () => {
  itCanRun(
    (['Provisioned', 'Running', 'Updating'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `can run on a ${phase} cluster`,
      mountJob: () => mountEditJob(createKubernetesCluster({ phase })),
    }))
  )

  itCannotRun([
    {
      name: 'cannot run on a cluster being deleted',
      mountJob: () => mountEditJob(createKubernetesCluster({ is_deleting: true })),
      errorMessage: t('cluster-being-deleted'),
    },
    {
      name: 'cannot run on a Deleting cluster',
      mountJob: () => mountEditJob(createKubernetesCluster({ phase: 'Deleting' })),
      errorMessage: t('cluster-being-deleted'),
    },
    ...(['Pending', 'Provisioning', 'Failed', 'Deleted'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `cannot run on a ${phase} cluster`,
      mountJob: () => mountEditJob(createKubernetesCluster({ phase })),
      errorMessage: t('cluster:bad-phase'),
    })),
  ])
})
