import type { XenApiVif } from '@/libs/xen-api/xen-api.types.ts'
import { isTxChecksummingEnabled } from '@/modules/vif/utils/vif-tx-checksumming.util.ts'
import { getVifRateLimit } from '@/modules/vif/utils/vif.util.ts'
import { useVifLockingModeLabel } from '@core/composables/vif-locking-mode-label.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useVifUtils(rawVif: MaybeRefOrGetter<XenApiVif | undefined>) {
  const vif = toComputed(rawVif)

  const { getLockingModeLabel } = useVifLockingModeLabel()

  const lockingModeLabel = computed(() => getLockingModeLabel(vif.value?.locking_mode))

  const rateLimit = computed(() => (vif.value !== undefined ? getVifRateLimit(vif.value) : undefined))

  const txChecksumming = computed(() => vif.value !== undefined && isTxChecksummingEnabled(vif.value))

  return {
    lockingModeLabel,
    rateLimit,
    txChecksumming,
  }
}
