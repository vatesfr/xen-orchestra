import { createMapper } from '@core/packages/mapper'
import { VIF_LOCKING_MODE } from '@vates/types'
import { useI18n } from 'vue-i18n'

export function useVifLockingModeLabel() {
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

  return { getLockingModeLabel }
}
