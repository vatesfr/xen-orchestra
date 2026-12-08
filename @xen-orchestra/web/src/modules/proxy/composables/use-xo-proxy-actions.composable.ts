import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyEdit } from '@/modules/proxy/composables/use-xo-proxy-edit.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

export function useXoProxyActions(
  rawProxy: MaybeRefOrGetter<FrontXoProxy>,
  isUpgradeAvailable: MaybeRefOrGetter<boolean>
) {
  const proxy = toComputed(rawProxy)

  const proxies = computed(() => [proxy.value])

  const { editAction } = useXoProxyEdit(proxy)

  const { upgradeAction } = useXoProxyUpgrade(proxies)

  const { forceUpgradeAction } = useXoProxyForceUpgrade(proxies)

  const { deleteAction } = useXoProxyDelete(proxies)

  const rowActions = computed(() => [
    editAction.value,
    ...(toValue(isUpgradeAvailable) ? [upgradeAction.value] : []),
    forceUpgradeAction.value,
    deleteAction.value,
  ])

  return {
    rowActions,
  }
}
