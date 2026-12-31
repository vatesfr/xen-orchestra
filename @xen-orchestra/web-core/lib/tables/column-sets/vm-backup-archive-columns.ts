import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useDateColumn } from '@core/tables/column-definitions/date-column.ts'
import { useLinkOrTextColumn } from '@core/tables/column-definitions/link-or-text-column.ts'
import { useTagColumn } from '@core/tables/column-definitions/tag-column.ts'
import { useI18n } from 'vue-i18n'

export const useVmBackupArchiveColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    date: useDateColumn({ headerLabel: () => t('date') }),
    vm: useLinkOrTextColumn({ headerLabel: () => t('vm'), flexible: true }),
    backupRepository: useLinkOrTextColumn({ headerLabel: () => t('br') }),
    tags: useTagColumn({ headerLabel: () => t('tags'), fixedWidth: true }),
    actions: useActionColumn({}),
  }
})
