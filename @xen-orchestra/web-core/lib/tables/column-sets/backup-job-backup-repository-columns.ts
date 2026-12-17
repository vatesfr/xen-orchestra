import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useI18n } from 'vue-i18n'

export const useBackupJobBackupRepositoryColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    backupRepository: useLinkColumn({ headerLabel: () => t('backup-repository'), flexible: true }),
    usedSpace: useNumberColumn({ headerLabel: () => t('used-space') }),
    remainingSpace: useNumberColumn({ headerLabel: () => t('remaining-space') }),
    totalCapacity: useNumberColumn({ headerLabel: () => t('total-capacity') }),
  }
})
