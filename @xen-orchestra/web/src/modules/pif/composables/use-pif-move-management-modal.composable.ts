import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useXoPifMoveManagementJob } from '@/modules/pif/jobs/xo-pif-move-management.job.ts'
import { useXoPifCollection, type FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function usePifMoveManagementModal(rawPif: MaybeRefOrGetter<FrontXoPif | undefined>) {
  const pif = toComputed(rawPif)
  const { getHostById } = useXoHostCollection()
  const { getManagementPifByHostId } = useXoPifCollection()
  const hostName = computed(() => getHostById(pif.value?.$host)?.name_label ?? '')

  const currentManagementIp = computed(() => {
    if (pif.value === undefined) {
      return ''
    }
    return getManagementPifByHostId(pif.value.$host)?.ip ?? ''
  })

  const { run, canRun, isRunning, errorMessage, isRestricted } = useXoPifMoveManagementJob(pif)

  const { open } = useOverlay({
    component: () => import('@/modules/pif/components/modal/PifMoveManagementModal.vue'),
    events: {
      onConfirm: true,
      onCancel: true,
    },
  })

  function openModal() {
    return open({
      props: {
        host: hostName.value,
        ip: currentManagementIp.value,
      },
      events: {
        onConfirm: () => run({ detached: true }),
      },
    })
  }
  return { openModal, canRun, isRunning, errorMessage, isRestricted }
}
