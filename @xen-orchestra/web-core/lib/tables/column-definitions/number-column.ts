import VtsNumberCell from '@core/components/table/cells/VtsNumberCell.vue'
import { defineColumn } from '@core/packages/table/define-column.ts'
import { renderHeadCell } from '@core/tables/helpers/render-head-cell.ts'
import type { HeaderConfig } from '@core/tables/types.ts'
import { h } from 'vue'

export const useNumberColumn = defineColumn((headerConfig?: HeaderConfig) => ({
  label: headerConfig?.headerLabel,
  renderHead: () => renderHeadCell(headerConfig?.headerLabel),
  renderBody: (number?: number | string, unit?: string) => h(VtsNumberCell, { unit }, () => number),
}))
