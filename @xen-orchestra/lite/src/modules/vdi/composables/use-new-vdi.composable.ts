import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { type NewVdiPayload, useVdiCreateJob } from '@/modules/vdi/jobs/vdi-create.job.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useNewVdi(rawVm: MaybeRefOrGetter<XenApiVm>) {
  const vm = toComputed(rawVm)
  const payload = ref<NewVdiPayload>()

  const { run, isRunning: isCreatingVdi } = useVdiCreateJob(payload)

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/NewVdiDrawer.vue'),
    events: {
      onConfirm: (newPayload: NewVdiPayload) => {
        payload.value = newPayload
        run({ detached: true })
      },
      onCancel: true,
    },
  })

  const openNewVdiDrawer = () => open({ props: { vm: vm.value } })

  return { openNewVdiDrawer, isCreatingVdi }
}
