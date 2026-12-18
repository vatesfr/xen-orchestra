import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useTagColumn } from '@core/tables/column-definitions/tag-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useTruncatedTextColumn } from '@core/tables/column-definitions/truncated-text-column.ts'
import { useI18n } from 'vue-i18n'

export const useUpgradablePackageColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    name: useTextColumn({ headerLabel: () => t('package') }),
    version: useTruncatedTextColumn({ headerLabel: () => t('version') }),
    release: useTagColumn({ headerLabel: () => t('release') }),
    description: useTruncatedTextColumn({ headerLabel: () => t('description') }),
  }
})
