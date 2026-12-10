import type { XenApiVbd } from '@/libs/xen-api/xen-api.types.ts'
import { useVbdDetachJob } from '@/modules/vbd/jobs/vbd-detach.job.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'

export function useVbdDetach(rawVbds: MaybeRefOrGetter<XenApiVbd[]>) {
  const vbds = toComputed(rawVbds)

  const selectedVdiId = useRouteQuery('id')
  const { getByOpaqueRef: getVdi } = useVdiStore().subscribe()

  const {
    run,
    canRun: canDetachVbds,
    isRunning: isDetachingVbds,
    errorMessage: detachVbdsErrorMessage,
  } = useVbdDetachJob(vbds)

  const { open } = useOverlay({
    component: () => import('@core/components/vbd-detach-modal/VtsVbdDetachModal.vue'),
    events: {
      onConfirm: () => {
        const isSelectedVdiDetached = vbds.value.some(vbd => getVdi(vbd.VDI)?.uuid === selectedVdiId.value)

        return run({
          detached: true,
          onSuccess: () => {
            if (isSelectedVdiDetached) {
              selectedVdiId.value = ''
            }
          },
        })
      },
      onCancel: true,
    },
  })

  const detachVbds = () => open({ props: { count: vbds.value.length } })

  return { detachVbds, canDetachVbds, isDetachingVbds, detachVbdsErrorMessage }
}
