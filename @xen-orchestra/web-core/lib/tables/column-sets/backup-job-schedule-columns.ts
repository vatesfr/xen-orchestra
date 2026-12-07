import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useDateColumn } from '@core/tables/column-definitions/date-column.ts'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useStatusColumn } from '@core/tables/column-definitions/status-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

export const useBackupJobScheduleColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    schedule: useLinkColumn({ headerLabel: () => t('schedule'), flexible: true }),
    id: useTextColumn({ headerLabel: () => t('id') }),
    status: useStatusColumn({ headerLabel: () => t('status') }),
    cronPattern: useTextColumn({ headerLabel: () => t('cron-pattern') }),
    lastRuns: useStatusColumn({
      headerLabel: () => t('last-n-runs', { n: 3 }),
      iconOnly: true,
      progressiveSize: true,
    }),
    nextRun: useDateColumn({ headerLabel: () => t('next-run') }),
  }
})
