import {
  type NewBondedNetworkPayload,
  useXoBondedNetworkCreateJob,
} from '@/modules/network/jobs/xo-bonded-network-create.job.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useNewBondedNetwork(rawPool: MaybeRefOrGetter<FrontXoPool>) {
  const pool = toComputed(rawPool)

  const payload = ref<NewBondedNetworkPayload>()

  const { run, isRunning: isCreatingBondedNetwork } = useXoBondedNetworkCreateJob(payload)

  const { maybeCan } = useCurrentUserPrivileges()

  const isCreateBondedNetworkRestricted = computed(
    () =>
      !maybeCan({ resource: 'pool', action: 'create:network', objects: pool.value, knownFields: poolFields }) ||
      !maybeCan({ resource: 'network', action: 'create', objects: {} })
  )

  const { open } = useOverlay({
    component: () => import('@/modules/network/components/drawer/NewBondedNetworkDrawer.vue'),
    events: {
      onConfirm: (newPayload: NewBondedNetworkPayload) => {
        payload.value = newPayload

        run({
          detached: true,
          onSuccess: ([result]) => {
            if (result.status === 'rejected') {
              console.error('Failed to create bonded network', result.reason)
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

  function openNewBondedNetworkDrawer() {
    return open({ props })
  }

  return {
    openNewBondedNetworkDrawer,
    isCreatingBondedNetwork,
    isCreateBondedNetworkRestricted,
  }
}
