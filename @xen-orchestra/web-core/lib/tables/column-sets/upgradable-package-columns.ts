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
    // the name is what the user reads first: it keeps the room, the other columns truncate
    name: useTextColumn({ headerLabel: () => t('package'), flexible: true }),
    currentVersion: useTruncatedTextColumn({ headerLabel: () => t('os-updates:current-version') }),
    newVersion: useTruncatedTextColumn({ headerLabel: () => t('os-updates:new-version') }),
    release: useTagColumn({ headerLabel: () => t('release') }),
    description: useTruncatedTextColumn({ headerLabel: () => t('description') }),
  }
})
