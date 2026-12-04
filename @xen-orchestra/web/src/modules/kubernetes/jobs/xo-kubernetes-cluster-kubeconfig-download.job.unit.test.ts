import { useXoKubernetesClusterKubeconfigDownloadJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-kubeconfig-download.job.ts'
import type { KubernetesClusterPhase, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountDownloadJob(cluster: XoKubernetesCluster) {
  return mountComposable(() => useXoKubernetesClusterKubeconfigDownloadJob(cluster)).wrapper.vm
}

describe('validate', () => {
  itCanRun(
    (['Provisioned', 'Running'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `can run on a ${phase} cluster`,
      mountJob: () => mountDownloadJob(createKubernetesCluster({ phase })),
    }))
  )

  itCannotRun(
    (['Pending', 'Provisioning', 'Updating', 'Failed', 'Deleting'] as const satisfies KubernetesClusterPhase[]).map(
      phase => ({
        name: `cannot run on a ${phase} cluster`,
        mountJob: () => mountDownloadJob(createKubernetesCluster({ phase })),
        errorMessage: t('cluster:bad-phase'),
      })
    )
  )
})
