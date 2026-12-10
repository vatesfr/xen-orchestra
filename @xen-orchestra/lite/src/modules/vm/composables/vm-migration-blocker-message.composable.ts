import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { getVmMigrationBlocker, type VmMigrationBlocker } from '@/modules/vm/utils/vm.util.ts'
import { useI18n } from 'vue-i18n'

export function useVmMigrationBlockerMessage() {
  const { t } = useI18n()

  function getMigrationBlockerMessage(blocker: VmMigrationBlocker) {
    switch (blocker) {
      case 'in-progress':
        return t('job:vm-migrate:in-progress')
      case 'blocked-operation':
        return t('job:vm-migrate:blocked-operation')
      case 'bad-power-state':
        return t('job:vm-migrate:bad-power-state')
      case 'not-allowed':
        return t('job:vm-migrate:not-allowed')
    }
  }

  function getVmMigrationBlockerMessage(vm: XenApiVm) {
    const blocker = getVmMigrationBlocker(vm)

    return blocker === undefined ? undefined : getMigrationBlockerMessage(blocker)
  }

  return { getMigrationBlockerMessage, getVmMigrationBlockerMessage }
}
