import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsActionCell from '@core/components/table/cells/VtsActionCell.vue'
import VtsActionHeaderCell from '@core/components/table/cells/VtsActionHeaderCell.vue'
import { defineColumn } from '@core/packages/table/define-column.ts'
import type { ButtonIconConfig } from '@core/tables/column-definitions/button-icon-column.ts'
import type { HeaderConfig } from '@core/tables/types.ts'
import { type Component, h, toValue } from 'vue'

export type { ActionItem }

const COLUMN_STYLE = { width: '1%', minWidth: '8rem' }

export const useActionColumn = defineColumn((config: HeaderConfig & Partial<ButtonIconConfig>) => ({
  renderHead: () => h(VtsActionHeaderCell, { style: COLUMN_STYLE }, () => toValue(config.headerLabel)),
  renderBody: (params: {
    onClick: (() => void) | undefined
    actions?: ActionItem[]
    component?: Component
    props?: Record<string, unknown>
  }) => {
    const { component, props } = params

    return h(
      VtsActionCell,
      {
        buttonIcon: params.onClick === undefined ? undefined : toValue(config.buttonIcon ?? 'fa:eye'),
        buttonAccent: toValue(config.buttonAccent),
        buttonSize: toValue(config.buttonSize),
        actions: params.actions,
        onClick: params.onClick,
        style: COLUMN_STYLE,
      },
      component ? () => h(component, props) : undefined
    )
  },
}))
