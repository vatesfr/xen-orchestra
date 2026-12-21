import { useXoKubernetesNodeReconciliationPauseJob } from '@/modules/kubernetes/jobs/xo-kubernetes-node-reconciliation-pause.job.ts'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import type { XoKubernetesCluster, XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { findById } from '@/test/find-by-id.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const useClusterCollection = mockedExport(useXoKubernetesClusterCollection)

function mountPauseJob(node: XoKubernetesNode, clusters: XoKubernetesCluster[] = [createKubernetesCluster()]) {
  useClusterCollection.mockReturnValue({
    getClusterById: (id: XoKubernetesCluster['id'] | undefined) => findById(clusters, id),
  })

  return mountComposable(() => useXoKubernetesNodeReconciliationPauseJob(node)).wrapper.vm
}

describe('validate', () => {
  itCanRun([
    { name: 'can run on a reconciled node', mountJob: () => mountPauseJob(createKubernetesNode()) },
    { name: 'can run while its cluster is not loaded', mountJob: () => mountPauseJob(createKubernetesNode(), []) },
  ])

  itCannotRun([
    {
      name: 'cannot run on a node of a cluster being upgraded, which CAPI refuses to pause',
      mountJob: () => mountPauseJob(createKubernetesNode(), [createKubernetesCluster({ is_upgrading: true })]),
      errorMessage: t('cluster-being-upgraded'),
    },
    {
      name: 'cannot run on a paused node',
      mountJob: () => mountPauseJob(createKubernetesNode({ is_reconciliation_paused: true })),
      errorMessage: t('job:node-pause-reconciliation:already-paused'),
    },
  ])
})
