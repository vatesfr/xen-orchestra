import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useAddressColumn } from '@core/tables/column-definitions/address-column.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useSelectItemColumn } from '@core/tables/column-definitions/select-item-column.ts'
import { useStatusColumn } from '@core/tables/column-definitions/status-column.ts'
import { useTagColumn } from '@core/tables/column-definitions/tag-column.ts'
import { useTruncatedTextColumn } from '@core/tables/column-definitions/truncated-text-column.ts'
import { useI18n } from 'vue-i18n'

export const useHostColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    host: useLinkColumn({ headerLabel: () => t('host'), flexible: true }),
    description: useTruncatedTextColumn({ headerLabel: () => t('description') }),
    ipAddresses: useAddressColumn({ headerLabel: () => t('management-ip') }),
    tags: useTagColumn({ headerLabel: () => t('tags'), fixedWidth: true }),
    srStatus: useStatusColumn({ headerLabel: () => t('status') }),
    selectItem: useSelectItemColumn(),
    actions: useActionColumn({}),
  }
})
