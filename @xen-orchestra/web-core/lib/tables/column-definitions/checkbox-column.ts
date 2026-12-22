import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import { defineColumn } from '@core/packages/table/define-column.ts'
import { h, type Ref } from 'vue'

const COLUMN_WIDTH = '4rem'

const CHECKBOX_TARGET_SCALE = 2.1

export type CheckboxCellBindings = {
  selected: boolean
  disabled?: boolean
  onToggle: () => void
}

export type CheckboxHeadCellOptions = {
  disabled?: boolean
}

function renderHeadCheckbox(model: Ref<boolean | undefined>, options?: CheckboxHeadCellOptions) {
  return h(UiCheckbox, {
    accent: 'brand',
    disabled: options?.disabled,
    targetScale: CHECKBOX_TARGET_SCALE,
    modelValue: model.value,
    'onUpdate:modelValue': (value: boolean | undefined | string[]) => {
      model.value = value === true
    },
  })
}

function renderBodyCheckbox({ selected, disabled, onToggle }: CheckboxCellBindings) {
  return h(UiCheckbox, {
    accent: 'brand',
    disabled,
    targetScale: CHECKBOX_TARGET_SCALE,
    modelValue: selected,
    'onUpdate:modelValue': onToggle,
  })
}

export const useCheckboxColumn = defineColumn(() => ({
  renderHead: (model?: Ref<boolean | undefined>, options?: CheckboxHeadCellOptions) =>
    h(VtsHeaderCell, { style: { width: COLUMN_WIDTH } }, () =>
      model === undefined ? undefined : renderHeadCheckbox(model, options)
    ),
  renderBody: (bindings?: CheckboxCellBindings) =>
    h(UiTableCell, { style: { width: COLUMN_WIDTH } }, () =>
      bindings === undefined ? undefined : renderBodyCheckbox(bindings)
    ),
}))
