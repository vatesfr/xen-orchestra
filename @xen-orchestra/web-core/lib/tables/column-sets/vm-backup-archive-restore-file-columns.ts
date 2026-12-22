import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useLiteralColumn } from '@core/tables/column-definitions/literal-column.ts'
import { useI18n } from 'vue-i18n'

export const useVmBackupArchiveRestoreFileColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    name: useLiteralColumn({ headerLabel: () => t('name') }),
  }
})
