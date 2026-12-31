import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useLinkOrTextColumn } from '@core/tables/column-definitions/link-or-text-column.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useSelectItemColumn } from '@core/tables/column-definitions/select-item-column.ts'
import { useStatusColumn } from '@core/tables/column-definitions/status-column.ts'
import { useI18n } from 'vue-i18n'

export const useBackupArchiveVdiSnapshotColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    name: useLinkOrTextColumn({ headerLabel: () => t('name') }),
    sizeOnDisk: useNumberColumn({ headerLabel: () => t('size-on-disk') }),
    delta: useStatusColumn({ headerLabel: () => t('delta') }),
    selectItem: useSelectItemColumn(),
  }
})
