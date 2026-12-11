import { usePoolServerStatus } from '@/modules/pool/composables/use-pool-server-status.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmContainerVmsRoute } from '@/modules/vm/utils/xo-vm.util.ts'
import { useRedirectAfterDelete } from '@core/composables/redirect-after-delete.composable.ts'
import { useTimeoutFn } from '@vueuse/core'
import { type MaybeRefOrGetter, toValue, watch } from 'vue'
import { useRoute } from 'vue-router'

export const VM_REMOVAL_REDIRECT_DELAY = 2000

export function useVmRemovalRedirect(vm: MaybeRefOrGetter<FrontXoVm | undefined>) {
  const route = useRoute<'/vm/[id]'>()

  const { isPoolConnected } = usePoolServerStatus()

  let removedVm: FrontXoVm | undefined

  const { redirect } = useRedirectAfterDelete({
    isOnObjectPage: () =>
      removedVm !== undefined &&
      route.params.id === removedVm.id &&
      toValue(vm) === undefined &&
      isPoolConnected(removedVm.$pool),
    redirectTo: () => (removedVm === undefined ? undefined : getVmContainerVmsRoute(removedVm)),
  })

  const { start } = useTimeoutFn(redirect, VM_REMOVAL_REDIRECT_DELAY, { immediate: false })

  watch(
    () => toValue(vm),
    (newVm, oldVm) => {
      if (newVm === undefined && oldVm !== undefined) {
        removedVm = oldVm
        start()
      }
    }
  )
}
