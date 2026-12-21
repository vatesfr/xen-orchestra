import { useXoKubernetesClusterReconciliationPauseJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-reconciliation-pause.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'

export function useKubernetesClusterReconciliationPause(rawCluster: MaybeRefOrGetter<XoKubernetesCluster>) {
  const cluster = toComputed(rawCluster)

  const {
    run,
    canRun: canPauseReconciliation,
    isRunning: isPausingReconciliation,
    errorMessage: pauseReconciliationErrorMessage,
    isRestricted: isPauseReconciliationRestricted,
  } = useXoKubernetesClusterReconciliationPauseJob(cluster)

  const { open } = useOverlay({
    component: () => import('@/modules/kubernetes/components/modal/KubernetesReconciliationPauseModal.vue'),
    events: {
      onConfirm: () => run({ detached: true }),
      onCancel: true,
    },
  })

  function pauseReconciliation() {
    return open({
      props: { object: 'cluster', name: cluster.value.name },
    })
  }

  return {
    pauseReconciliation,
    canPauseReconciliation,
    isPausingReconciliation,
    pauseReconciliationErrorMessage,
    isPauseReconciliationRestricted,
  }
}
