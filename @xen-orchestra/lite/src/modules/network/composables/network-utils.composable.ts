import type { XenApiNetwork } from '@/libs/xen-api/xen-api.types.ts'
import { usePifMetricsStore } from '@/stores/xen-api/pif-metrics.store.ts'
import { usePifStore } from '@/stores/xen-api/pif.store.ts'
import { getConnectionStatus } from '@core/utils/connection.util.ts'
import { useI18n } from 'vue-i18n'

export function useNetworkUtils() {
  const { t } = useI18n()

  const { records: pifs, getPifsByNetworkRef } = usePifStore().subscribe()
  const { getPifCarrier } = usePifMetricsStore().subscribe()

  function getNetworkStatus(network: XenApiNetwork) {
    const networkPifs = pifs.value.filter(pif => network.PIFs.includes(pif.$ref))

    return getConnectionStatus(networkPifs.map(pif => pif.currently_attached && getPifCarrier(pif)))
  }

  function getNetworkVlan(network: XenApiNetwork) {
    const networkPifs = getPifsByNetworkRef(network.$ref)

    if (networkPifs.length === 0) {
      return
    }

    return networkPifs[0].VLAN !== -1 ? networkPifs[0].VLAN.toString() : t('none')
  }

  return { getNetworkStatus, getNetworkVlan }
}
