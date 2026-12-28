import VtsActionsMenu, { type ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import { defineColumn } from '@core/packages/table/define-column.ts'
import { h } from 'vue'

const COLUMN_STYLE = { width: '1%', minWidth: '8rem' }

export const useActionsMenuColumn = defineColumn(() => ({
  renderHead: () => h(VtsHeaderCell, { style: COLUMN_STYLE }),
  renderBody: (actions: ActionItem[]) =>
    h(UiTableCell, { align: 'center', style: COLUMN_STYLE }, () => h(VtsActionsMenu, { actions })),
}))
