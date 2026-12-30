import { defineColumns } from '@core/packages/table/define-columns.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useAddressColumn } from '@core/tables/column-definitions/address-column.ts'
import { useCheckboxColumn } from '@core/tables/column-definitions/checkbox-column.ts'
import { useDateColumn } from '@core/tables/column-definitions/date-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { useI18n } from 'vue-i18n'

export const useAuthenticationTokenColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    checkbox: useCheckboxColumn(),
    token: useTextColumn({ headerLabel: () => t('token') }),
    description: useTextColumn({ headerLabel: () => t('description'), flexible: true }),
    lastUse: useDateColumn({ headerLabel: () => t('last-use') }),
    ipAddress: useAddressColumn({ headerLabel: () => t('ip-address') }),
    expiration: useDateColumn({ headerLabel: () => t('expiration-date') }),
    actions: useActionColumn({}),
  }
})
