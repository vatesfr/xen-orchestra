import VtsTagCell from '@core/components/table/cells/VtsTagCell.vue'
import type { TagAccent } from '@core/components/ui/tag/UiTag.vue'
import type { IconName } from '@core/icons'
import { defineColumn } from '@core/packages/table/define-column.ts'
import { renderHeadCell } from '@core/tables/helpers/render-head-cell.ts'
import type { FixedWidthColumnConfig } from '@core/tables/types.ts'
import type { MaybeArray } from '@core/types/utility.type.ts'
import { h } from 'vue'

export const useTagColumn = defineColumn((config?: FixedWidthColumnConfig) => ({
  label: config?.headerLabel,
  renderHead: () => renderHeadCell(config?.headerLabel),
  renderBody: (tag: MaybeArray<string>, accent: TagAccent = 'info', icon?: IconName) =>
    h(VtsTagCell, { tag, accent, icon, fixedWidth: config?.fixedWidth }),
}))
