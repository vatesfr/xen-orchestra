import {
  type NewInternalNetworkPayload,
  useXoInternalNetworkCreateJob,
} from '@/modules/network/jobs/xo-internal-network-create.job.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useNewInternalNetwork(rawPool: MaybeRefOrGetter<FrontXoPool>) {
  const pool = toComputed(rawPool)

  const payload = ref<NewInternalNetworkPayload>()

  const { run, isRunning: isCreatingInternalNetwork } = useXoInternalNetworkCreateJob(payload)

  const { maybeCan } = useCurrentUserPrivileges()

  const isCreateInternalNetworkRestricted = computed(
    () =>
      !maybeCan({ resource: 'pool', action: 'create:network', objects: pool.value, knownFields: poolFields }) ||
      !maybeCan({ resource: 'network', action: 'create', objects: {} })
  )

  const { open } = useOverlay({
    component: () => import('@/modules/network/components/drawer/NewInternalNetworkDrawer.vue'),
    events: {
      onConfirm: (newPayload: NewInternalNetworkPayload) => {
        payload.value = newPayload

        run({
          detached: true,
          onSuccess: ([result]) => {
            if (result.status === 'rejected') {
              console.error('Failed to create internal network', result.reason)
            }
          },
        })
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    poolId: pool.value.id,
  }))

  function openNewInternalNetworkDrawer() {
    return open({ props })
  }

  return {
    openNewInternalNetworkDrawer,
    isCreatingInternalNetwork,
    isCreateInternalNetworkRestricted,
  }
}
