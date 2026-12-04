import { createMapper } from '@core/packages/mapper'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import { VIF_LOCKING_MODE } from '@vates/types'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVifLockingModeLabels() {
  const { t } = useI18n()

  const getLockingModeLabel = createMapper<VIF_LOCKING_MODE, string>(
    () => ({
      [VIF_LOCKING_MODE.DISABLED]: t('disabled'),
      [VIF_LOCKING_MODE.LOCKED]: t('locked'),
      [VIF_LOCKING_MODE.NETWORK_DEFAULT]: t('network-default'),
      [VIF_LOCKING_MODE.UNLOCKED]: t('unlocked'),
    }),
    VIF_LOCKING_MODE.NETWORK_DEFAULT
  )

  function compareLockingModes(lockingMode1: VIF_LOCKING_MODE, lockingMode2: VIF_LOCKING_MODE) {
    return compareStrings(getLockingModeLabel(lockingMode1), getLockingModeLabel(lockingMode2))
  }

  return { getLockingModeLabel, compareLockingModes }
}

export function useVifLockingModeLabel(lockingMode: MaybeRefOrGetter<VIF_LOCKING_MODE | undefined>) {
  const { getLockingModeLabel } = useVifLockingModeLabels()

  return computed(() => getLockingModeLabel(toValue(lockingMode)))
}
