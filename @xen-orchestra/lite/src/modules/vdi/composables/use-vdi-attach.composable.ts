import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { type NewVbdPayload, useVbdCreateJob } from '@/modules/vbd/jobs/vbd-create.job.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useVdiAttach(rawVm: MaybeRefOrGetter<XenApiVm>) {
  const vm = toComputed(rawVm)
  const payload = ref<NewVbdPayload>()

  const { run, isRunning: isAttachingVdi } = useVbdCreateJob(payload)

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/VdiAttachDrawer.vue'),
    events: {
      onConfirm: (newPayload: NewVbdPayload) => {
        payload.value = newPayload
        run({ detached: true })
      },
      onCancel: true,
    },
  })

  const openVdiAttachDrawer = () => open({ props: { vm: vm.value } })

  return { openVdiAttachDrawer, isAttachingVdi }
}
