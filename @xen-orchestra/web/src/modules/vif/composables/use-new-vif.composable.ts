import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type NewVifPayload, useXoVifCreateJob } from '@/modules/vif/jobs/xo-vif-create.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useNewVif(rawVm: MaybeRefOrGetter<FrontXoVm>) {
  const vm = toComputed(rawVm)

  const payload = ref<NewVifPayload>()

  const { run, isRunning: isCreatingVif } = useXoVifCreateJob(payload)

  const { maybeCan } = useCurrentUserPrivileges()

  const isCreateVifRestricted = computed(
    () => !maybeCan({ resource: 'vif', action: 'create', objects: { vmId: vm.value.id }, knownFields: ['vmId'] })
  )

  const { open } = useOverlay({
    component: () => import('@/modules/vif/components/drawer/NewVifDrawer.vue'),
    events: {
      onConfirm: (newPayload: NewVifPayload) => {
        payload.value = newPayload

        run({
          detached: true,
          onSuccess: ([result]) => {
            if (result.status === 'rejected') {
              console.error('Failed to create VIF', result.reason)
            }
          },
        })
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    vmId: vm.value.id,
    poolId: vm.value.$pool,
  }))

  function openNewVifDrawer() {
    return open({ props })
  }

  return {
    openNewVifDrawer,
    isCreatingVif,
    isCreateVifRestricted,
  }
}
