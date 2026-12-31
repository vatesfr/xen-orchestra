import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useDateColumn } from '@core/tables/column-definitions/date-column.ts'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useSelectItemColumn } from '@core/tables/column-definitions/select-item-column.ts'
import { useStatusColumn } from '@core/tables/column-definitions/status-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

export const useBackupJobLogColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    startDate: useLinkColumn({ headerLabel: () => t('start-date'), flexible: true }),
    endDate: useDateColumn({ headerLabel: () => t('end-date') }),
    duration: useTextColumn({ headerLabel: () => t('duration') }),
    status: useStatusColumn(),
    transferSize: useNumberColumn({ headerLabel: () => t('transfer-size') }),
    selectItem: useSelectItemColumn(),
  }
})
