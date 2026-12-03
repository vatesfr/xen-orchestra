import { useXoKubernetesClusterReconciliationPauseJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-reconciliation-pause.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { isClusterReconciliationToggleable } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useKubernetesClusterReconciliationPause(rawCluster: MaybeRefOrGetter<XoKubernetesCluster>) {
  const cluster = toComputed(rawCluster)

  const { run, canRun, isRunning: isPausingReconciliation } = useXoKubernetesClusterReconciliationPauseJob(cluster)

  const canPauseReconciliation = computed(() => canRun.value && isClusterReconciliationToggleable(cluster.value))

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

  return { pauseReconciliation, canPauseReconciliation, isPausingReconciliation }
}
