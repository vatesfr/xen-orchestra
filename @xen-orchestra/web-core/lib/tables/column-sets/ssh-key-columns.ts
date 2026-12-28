import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionsMenuColumn } from '@core/tables/column-definitions/actions-menu-column.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useTruncatedTextColumn } from '@core/tables/column-definitions/truncated-text-column.ts'
import { useI18n } from 'vue-i18n'

export const useSshKeyColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    title: useTextColumn({ headerLabel: () => t('title') }),
    key: useTruncatedTextColumn({ headerLabel: () => t('key') }),
    actions: useActionsMenuColumn(),
  }
})
