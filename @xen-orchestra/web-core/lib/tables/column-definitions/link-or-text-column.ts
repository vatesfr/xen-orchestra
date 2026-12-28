import VtsMiddleEllipsis from '@core/components/middle-ellipsis/VtsMiddleEllipsis.vue'
import VtsLinkCell, { type VtsLinkCellProps } from '@core/components/table/cells/VtsLinkCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import { defineColumn } from '@core/packages/table'
import { renderHeadCell } from '@core/tables/helpers/render-head-cell.ts'
import type { FlexibleColumnConfig } from '@core/tables/types.ts'
import { h } from 'vue'

export const useLinkOrTextColumn = defineColumn((config?: FlexibleColumnConfig) => ({
  label: config?.headerLabel,
  renderHead: () => renderHeadCell(config?.headerLabel),
  renderBody: (link: { label: string; suffix?: string } & VtsLinkCellProps) => {
    const { label, suffix, ...linkCellProps } = link

    const renderLabel = () => (config?.flexible ? h(VtsMiddleEllipsis, { text: label }) : label)

    if (!linkCellProps.href && !linkCellProps.to) {
      return h(
        VtsTextCell,
        {
          leftIcon: linkCellProps.icon ? { icon: linkCellProps.icon } : undefined,
          extraCount: linkCellProps.extraCount,
          flexible: config?.flexible,
        },
        renderLabel
      )
    }

    return h(
      VtsLinkCell,
      { ...linkCellProps, flexible: config?.flexible },
      {
        default: renderLabel,
        suffix: suffix ? () => h('span', suffix) : undefined,
      }
    )
  },
}))
