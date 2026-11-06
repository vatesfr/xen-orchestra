import type { XenApiVif } from '@/libs/xen-api/xen-api.types.ts'
import { useVifForm } from '@/modules/vif/form/use-vif-form-base.ts'
import { isTxChecksummingEnabled } from '@/modules/vif/utils/vif-tx-checksumming.util.ts'
import { useI18n } from 'vue-i18n'

export function useEditVifForm(vif: XenApiVif) {
  const { t } = useI18n()

  const kbps = getVifRateLimit(vif)

  const { kbps } = vif.qos_algorithm_params

  return useVifForm(
    {
      network: vif.network,
      mac: vif.MAC,
      rateLimit: getVifRateLimit(vif),
      rateLimit: kbps !== undefined ? Number(kbps) : undefined,
      rateLimit: vif.qos_algorithm_type === 'ratelimit' && kbps !== undefined ? Number(kbps) : undefined,
      allowedIps: [...vif.ipv4_allowed, ...vif.ipv6_allowed].join('; '),
      txChecksumming: isTxChecksummingEnabled(vif),
    },
    { isMacRequired: true, macInfo: t('mac-address-change-cut-connection') }
  )
}
