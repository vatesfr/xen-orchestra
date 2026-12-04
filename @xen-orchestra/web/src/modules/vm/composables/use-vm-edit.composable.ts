import { type EditVmPayload, useXoVmEditJob } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useVmEdit(rawVm: MaybeRefOrGetter<FrontXoVm>) {
  const vm = toComputed(rawVm)

  const payload = ref<EditVmPayload>()

  const {
    run,
    canRun: canEditVm,
    isRunning: isEditingVm,
    errorMessage: editVmErrorMessage,
  } = useXoVmEditJob(vm, payload)

  const { open } = useOverlay({
    component: () => import('@/modules/vm/components/drawer/VmEditDrawer.vue'),
    events: {
      onConfirm: async (newPayload: EditVmPayload) => {
        payload.value = newPayload

        try {
          await run()
        } catch (error) {
          console.error('Error when editing VM', error)
          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    vm: vm.value,
  }))

  function editVm() {
    return open({ props })
  }

  return {
    editVm,
    canEditVm,
    isEditingVm,
    editVmErrorMessage,
  }
}
