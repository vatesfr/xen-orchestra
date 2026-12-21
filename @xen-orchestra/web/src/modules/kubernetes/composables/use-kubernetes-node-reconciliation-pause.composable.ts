import { useXoKubernetesNodeReconciliationPauseJob } from '@/modules/kubernetes/jobs/xo-kubernetes-node-reconciliation-pause.job.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'

export function useKubernetesNodeReconciliationPause(rawNode: MaybeRefOrGetter<XoKubernetesNode>) {
  const node = toComputed(rawNode)

  const {
    run,
    canRun: canPauseReconciliation,
    isRunning: isPausingReconciliation,
    errorMessage: pauseReconciliationErrorMessage,
    isRestricted: isPauseReconciliationRestricted,
  } = useXoKubernetesNodeReconciliationPauseJob(node)

  const { open } = useOverlay({
    component: () => import('@/modules/kubernetes/components/modal/KubernetesReconciliationPauseModal.vue'),
    events: {
      onConfirm: () => run({ detached: true }),
      onCancel: true,
    },
  })

  function pauseReconciliation() {
    return open({
      props: { object: 'node', name: node.value.name },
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
