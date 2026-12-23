import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useDateColumn } from '@core/tables/column-definitions/date-column.ts'
import { useLinkOrTextColumn } from '@core/tables/column-definitions/link-or-text-column.ts'
import { useI18n } from 'vue-i18n'

export const useConfigBackupArchiveColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    date: useDateColumn({ headerLabel: () => t('date') }),
    job: useLinkOrTextColumn({ headerLabel: () => t('job'), flexible: true }),
    backupRepository: useLinkOrTextColumn({ headerLabel: () => t('br') }),
    actions: useActionColumn({}),
  }
})
