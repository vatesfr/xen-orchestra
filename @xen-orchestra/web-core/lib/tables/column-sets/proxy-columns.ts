import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useInfoColumn } from '@core/tables/column-definitions/info-column.ts'
import { useLinkOrTextColumn } from '@core/tables/column-definitions/link-or-text-column.ts'
import { useTagColumn } from '@core/tables/column-definitions/tag-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

export const useProxyColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    proxy: useTextColumn({ headerLabel: () => t('name'), flexible: true }),
    version: useTextColumn({ headerLabel: () => t('version') }),
    updates: useTagColumn({ headerLabel: () => t('updates') }),
    status: useInfoColumn({ headerLabel: () => t('status') }),
    address: useTextColumn({ headerLabel: () => t('address') }),
    vm: useLinkOrTextColumn({ headerLabel: () => t('vm') }),
    actions: useActionColumn({}),
  }
})
