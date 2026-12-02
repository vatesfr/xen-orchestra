import type { XenApiVbd } from '@/libs/xen-api/xen-api.types.ts'
import { useVbdDetachJob } from '@/modules/vbd/jobs/vbd-detach.job.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'

export function useVbdDetach(rawVbds: MaybeRefOrGetter<XenApiVbd[]>) {
  const vbds = toComputed(rawVbds)

  const {
    run,
    canRun: canDetachVbds,
    isRunning: isDetachingVbds,
    errorMessage: detachVbdsErrorMessage,
  } = useVbdDetachJob(vbds)

  const { open } = useOverlay({
    component: () => import('@core/components/vbd-detach-modal/VtsVbdDetachModal.vue'),
    events: { onConfirm: () => run({ detached: true }), onCancel: true },
  })

  const detachVbds = () => open({ props: { count: vbds.value.length } })

  return { detachVbds, canDetachVbds, isDetachingVbds, detachVbdsErrorMessage }
}
