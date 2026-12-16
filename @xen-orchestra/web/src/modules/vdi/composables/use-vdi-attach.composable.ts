import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type NewVbdPayload, useXoVbdCreateJob } from '@/modules/vbd/jobs/xo-vbd-create.job.ts'
import { getVdiAttachPrivilegeRequest } from '@/modules/vdi/utils/vdi-source-privilege.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useVdiAttach(rawVm: MaybeRefOrGetter<FrontXoVm>) {
  const vm = toComputed(rawVm)

  const payload = ref<NewVbdPayload>()

  const { run, isRunning: isAttachingVdi } = useXoVbdCreateJob(payload)

  const { cannot } = useCurrentUserPrivileges()

  const isAttachVdiRestricted = computed(() => cannot(getVdiAttachPrivilegeRequest(vm.value.id)))

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/VdiAttachDrawer.vue'),
    events: {
      onConfirm: (newPayload: NewVbdPayload) => {
        payload.value = newPayload

        run({
          detached: true,
          onSuccess: ([result]) => {
            if (result.status === 'rejected') {
              console.error('Failed to attach VDI', result.reason)
            }
          },
        })
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    vm: vm.value,
  }))

  function openVdiAttachDrawer() {
    return open({ props })
  }

  return {
    openVdiAttachDrawer,
    isAttachingVdi,
    isAttachVdiRestricted,
  }
}
