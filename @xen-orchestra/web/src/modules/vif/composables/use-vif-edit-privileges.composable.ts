import {
  type FrontXoNetwork,
  networkFields,
  useXoNetworkCollection,
} from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type FrontXoVif, vifFields } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { SupportedActions } from '@xen-orchestra/acl'
import { computed, type MaybeRefOrGetter } from 'vue'

export type VifEditField = 'network' | 'mac' | 'rateLimit' | 'allowedIps' | 'txChecksumming'

export const MOVE_VIF_ACTIONS: SupportedActions<'vif'>[] = [
  'update:allowedIpv4Addresses',
  'update:allowedIpv6Addresses',
  'update:lockingMode',
]

const VIF_EDIT_ACTIONS: Record<VifEditField, SupportedActions<'vif'>[]> = {
  network: ['update:networkId', ...MOVE_VIF_ACTIONS],
  mac: ['change-mac'],
  rateLimit: ['update:rateLimit'],
  allowedIps: ['update:allowedIpv4Addresses', 'update:allowedIpv6Addresses'],
  txChecksumming: ['update:txChecksumming'],
}

const VIF_EDIT_FIELDS = Object.keys(VIF_EDIT_ACTIONS) as VifEditField[]

export function useVifEditPrivileges(rawVif: MaybeRefOrGetter<FrontXoVif | undefined>) {
  const vif = toComputed(rawVif)

  const { cannot } = useCurrentUserPrivileges()
  const { getNetworkById } = useXoNetworkCollection()

  function isNetworkRestricted(network: FrontXoNetwork | undefined) {
    return (
      network !== undefined &&
      cannot({ resource: 'network', action: 'allow-vif', objects: network, knownFields: networkFields })
    )
  }

  function isFieldRestricted(field: VifEditField) {
    const currentVif = vif.value

    if (currentVif === undefined) {
      return false
    }

    if (
      VIF_EDIT_ACTIONS[field].some(action =>
        cannot({ resource: 'vif', action, objects: currentVif, knownFields: vifFields })
      )
    ) {
      return true
    }

    return field === 'mac' && isNetworkRestricted(getNetworkById(currentVif.$network))
  }

  const restrictedFields = computed(() => VIF_EDIT_FIELDS.filter(field => isFieldRestricted(field)))

  const isEditVifRestricted = computed(() => restrictedFields.value.length === VIF_EDIT_FIELDS.length)

  return { restrictedFields, isEditVifRestricted, isNetworkRestricted }
}
