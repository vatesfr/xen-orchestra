import { networkFields, useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import {
  type TrafficRulePayload,
  useXoTrafficRuleCreateJob,
} from '@/modules/traffic-rules/jobs/xo-traffic-rule-create.job.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type FrontXoVif, useXoVifCollection, vifFields } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref, toValue } from 'vue'

export function useNewTrafficRule(
  rawPoolId: MaybeRefOrGetter<FrontXoPool['id']>,
  rawVifId?: MaybeRefOrGetter<FrontXoVif['id'] | undefined>
) {
  const payload = ref<TrafficRulePayload>()

  const { run, isRunning: isCreatingTrafficRule } = useXoTrafficRuleCreateJob(payload)

  const { maybeCan } = useCurrentUserPrivileges()

  const { getVifById } = useXoVifCollection()

  const { getNetworkById } = useXoNetworkCollection()

  const isCreateTrafficRuleRestricted = computed(() => {
    const vif = getVifById(toValue(rawVifId))

    if (vif === undefined) {
      const canUpdateSomeNetwork = maybeCan({ resource: 'network', action: 'update:other_config', objects: {} })

      const canUpdateSomeVif = maybeCan({ resource: 'vif', action: 'update:other_config', objects: {} })

      return !canUpdateSomeNetwork && !canUpdateSomeVif
    }

    const canUpdateVif = maybeCan({
      resource: 'vif',
      action: 'update:other_config',
      objects: vif,
      knownFields: vifFields,
    })

    const network = getNetworkById(vif.$network)

    if (network === undefined) {
      return !canUpdateVif
    }

    const canUpdateNetwork = maybeCan({
      resource: 'network',
      action: 'update:other_config',
      objects: network,
      knownFields: networkFields,
    })

    return !canUpdateVif && !canUpdateNetwork
  })

  const { open } = useOverlay({
    component: () => import('@/modules/traffic-rules/components/drawer/NewTrafficRuleDrawer.vue'),
    events: {
      onConfirm: (newPayload: TrafficRulePayload) => {
        payload.value = newPayload

        run({
          detached: true,
          onSuccess: ([result]) => {
            if (result.status === 'rejected') {
              console.error('Failed to create traffic rule', result.reason)
            }
          },
        })
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    poolId: toValue(rawPoolId),
    vifId: toValue(rawVifId),
  }))

  function openNewTrafficRuleDrawer() {
    return open({ props })
  }

  return {
    openNewTrafficRuleDrawer,
    isCreatingTrafficRule,
    isCreateTrafficRuleRestricted,
  }
}
