import type { XenApiVif, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { isTxChecksummingEnabled } from '@/modules/vif/utils/vif-tx-checksumming.util.ts'
import { getVifRateLimit } from '@/modules/vif/utils/vif.util.ts'
import { useNetworkStore } from '@/stores/xen-api/network.store.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { getUniqueIpAddressesForDevice } from '@core/utils/ip-address.utils.ts'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { VIF_LOCKING_MODE } from '@vates/types'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export type VifFilterableData = XenApiVif & {
  networkName: string
  ipAddresses: string[]
  deviceLabel: string
  allowedIps: string[]
  rateLimit: number | undefined
  txChecksumming: boolean
}

export function useVifQueryBuilder(
  id: string,
  rawVifs: MaybeRefOrGetter<XenApiVif[]>,
  { vm: rawVm, ...filterOptions }: Parameters<typeof useQueryBuilderFilter>[2] & { vm: MaybeRefOrGetter<XenApiVm> }
) {
  const { t } = useI18n()

  const { getByOpaqueRef: getNetworkByOpaqueRef } = useNetworkStore().subscribe()
  const { getByOpaqueRef: getGuestMetricsByOpaqueRef } = useVmGuestMetricsStore().subscribe()

  const vifs = toComputed(rawVifs)
  const vm = toComputed(rawVm)

  const guestNetworks = computed(() => getGuestMetricsByOpaqueRef(vm.value.guest_metrics)?.networks)

  const filterableVifs = computed(() =>
    vifs.value.map(vif => {
      const kbps = getVifRateLimit(vif)

      return {
        ...vif,
        networkName: getNetworkByOpaqueRef(vif.network)?.name_label ?? '',
        ipAddresses: getUniqueIpAddressesForDevice(guestNetworks.value, vif.device),
        deviceLabel: t('vif-device', { device: vif.device }),
        allowedIps: [...vif.ipv4_allowed, ...vif.ipv6_allowed],
        rateLimit: kbps !== undefined ? Number(kbps) : undefined,
        txChecksumming: isTxChecksummingEnabled(vif),
      } satisfies VifFilterableData
    })
  )

  const { items, filter } = useQueryBuilderFilter(id, filterableVifs, filterOptions)

  const schema = useQueryBuilderSchema<VifFilterableData>({
    '': useStringSchema(t('any-property')),
    networkName: useStringSchema(t('network')),
    deviceLabel: useStringSchema(t('device')),
    currently_attached: useBooleanSchema(t('status'), {
      true: t('connected'),
      false: t('disconnected'),
    }),
    ipAddresses: useStringSchema(t('ip-addresses')),
    MAC: useStringSchema(t('mac-addresses')),
    MTU: useNumberSchema(t('mtu')),
    locking_mode: useStringSchema(t('locking-mode'), {
      [VIF_LOCKING_MODE.NETWORK_DEFAULT]: t('network-default'),
      [VIF_LOCKING_MODE.LOCKED]: t('locked'),
      [VIF_LOCKING_MODE.UNLOCKED]: t('unlocked'),
      [VIF_LOCKING_MODE.DISABLED]: t('disabled'),
    } satisfies Record<VIF_LOCKING_MODE, string>),
    allowedIps: useStringSchema(t('allowed-ips')),
    rateLimit: useNumberSchema(t('rate-limit')),
    txChecksumming: useBooleanSchema(t('check-summing'), {
      true: t('enabled'),
      false: t('disabled'),
    }),
    uuid: useStringSchema(t('uuid')),
  })

  return { items, filter, schema }
}
