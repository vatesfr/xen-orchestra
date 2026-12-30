import { useVifEditPrivileges } from '@/modules/vif/composables/use-vif-edit-privileges.composable.ts'
import { type EditVifPayload, useXoVifEditJob } from '@/modules/vif/jobs/xo-vif-edit.job.ts'
import { type FrontXoVif, useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useVifEdit(rawVif: MaybeRefOrGetter<FrontXoVif>) {
  const vif = toComputed(rawVif)

  const payload = ref<EditVifPayload>()

  const {
    run,
    canRun: canEditVif,
    isRunning: isEditingVif,
    errorMessage: editVifErrorMessage,
  } = useXoVifEditJob(vif, payload)

  const { isEditVifRestricted } = useVifEditPrivileges(vif)

  const { getVifById } = useXoVifCollection()

  const { open } = useOverlay({
    component: () => import('@/modules/vif/components/drawer/EditVifDrawer.vue'),
    events: {
      onConfirm: async (newPayload: EditVifPayload) => {
        const vifId = vif.value.id

        payload.value = newPayload

        try {
          await run()
        } catch (error) {
          console.error('Error when editing VIF', error)

          // changing the MAC address recreates the VIF with a new ID: the drawer cannot be retried on the old one
          return getVifById(vifId) === undefined ? undefined : KEEP_OVERLAY_OPEN
        } finally {
          payload.value = undefined
        }
      },
      onCancel: true,
    },
  })

  function editVif() {
    return open({ props: { vif: vif.value } })
  }

  return {
    editVif,
    canEditVif,
    isEditingVif,
    editVifErrorMessage,
    isEditVifRestricted,
  }
}
