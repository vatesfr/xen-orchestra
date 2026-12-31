import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyEdit } from '@/modules/proxy/composables/use-xo-proxy-edit.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useXoProxyActions(rawProxy: MaybeRefOrGetter<FrontXoProxy>) {
  const proxy = toComputed(rawProxy)

  const proxies = computed(() => [proxy.value])

  const { isUpgradeAvailable } = useXoProxyStatus(proxy)

  const { editAction } = useXoProxyEdit(proxy)

  const { upgradeAction } = useXoProxyUpgrade(proxies)

  const { forceUpgradeAction } = useXoProxyForceUpgrade(proxies)

  const { deleteAction } = useXoProxyDelete(proxies)

  const moreActions = computed(() => [forceUpgradeAction.value, deleteAction.value])

  return {
    isUpgradeAvailable,
    editAction,
    upgradeAction,
    moreActions,
  }
}
