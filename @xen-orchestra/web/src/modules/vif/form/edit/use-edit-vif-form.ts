import { useVifEditPrivileges } from '@/modules/vif/composables/use-vif-edit-privileges.composable.ts'
import { useVifForm } from '@/modules/vif/form/use-vif-form-base.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useI18n } from 'vue-i18n'

export function useEditVifForm(vif: FrontXoVif) {
  const { t } = useI18n()

  const { restrictedFields, isNetworkRestricted } = useVifEditPrivileges(vif)

  return useVifForm(
    {
      network: vif.$network,
      mac: vif.MAC,
      rateLimit: vif.rateLimit,
      allowedIps: [...vif.allowedIpv4Addresses, ...vif.allowedIpv6Addresses].join('; '),
      txChecksumming: vif.txChecksumming,
    },
    vif.$pool,
    {
      isMacRequired: true,
      macInfo: t('mac-address-change-cut-connection'),
      isFieldRestricted: field => restrictedFields.value.includes(field),
      isNetworkRestricted,
    }
  )
}
