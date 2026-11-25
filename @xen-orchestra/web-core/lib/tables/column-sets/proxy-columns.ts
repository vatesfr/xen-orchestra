import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useInfoColumn } from '@core/tables/column-definitions/info-column.ts'
import { useLinkOrTextColumn } from '@core/tables/column-definitions/link-or-text-column.ts'
import { useTagColumn } from '@core/tables/column-definitions/tag-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

export const useProxyColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    proxy: useTextColumn({ headerLabel: () => t('name'), flexible: true }),
    address: useTextColumn({ headerLabel: () => t('address') }),
    vm: useLinkOrTextColumn({ headerLabel: () => t('vm') }),
    version: useTextColumn({ headerLabel: () => t('version') }),
    status: useInfoColumn({ headerLabel: () => t('status') }),
    updates: useTagColumn({ headerLabel: () => t('updates') }),
    actions: useActionColumn({}),
  }
})
