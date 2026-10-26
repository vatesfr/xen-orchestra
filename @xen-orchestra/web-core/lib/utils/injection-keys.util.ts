import type { InputWrapperController } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { MobileMenuController } from '@core/components/menu/VtsMobileMenu.vue'
import type { PanelActionsGroup } from '@core/components/panel/PanelActions.vue'
import type { TaskListContext } from '@core/components/task/VtsTaskList.vue'
import type { InfoSize } from '@core/components/ui/info/UiInfo.vue'
import type { UiAccordionController } from '@core/components/ui/accordion/UiAccordionList.vue'
import type { AccordionItemContext } from '@core/components/ui/accordion/accordion-item/UiAccordionItem.vue'
import type { AccordionController } from '@core/components/ui/accordion/UiAccordion.vue'
import type { AccordionItemContext } from '@core/components/ui/accordion-item/UiAccordionItem.vue'
import type { ModalAccent } from '@core/components/ui/modal/UiModal.vue'
import type { TreeItemLabelSize } from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import type { MenuLevel } from '@core/composables/menu-level.composable.ts'
import type { ValueFormatter } from '@core/types/chart.ts'
import type { ComputedRef, InjectionKey, Ref } from 'vue'

export const IK_CHART_VALUE_FORMATTER = Symbol('IK_CHART_VALUE_FORMATTER') as InjectionKey<ComputedRef<ValueFormatter>>

export const IK_TREE_ITEM_HAS_CHILDREN = Symbol('IK_TREE_ITEM_HAS_CHILDREN') as InjectionKey<Ref<boolean>>

export const IK_TREE_ITEM_TOGGLE = Symbol('IK_TREE_ITEM_TOGGLE') as InjectionKey<(force?: boolean) => void>

export const IK_TREE_ITEM_EXPANDED = Symbol('IK_TREE_ITEM_EXPANDED') as InjectionKey<Ref<boolean>>

export const IK_TREE_LIST_DEPTH = Symbol('IK_TREE_LIST_DEPTH') as InjectionKey<Ref<number>>

export const IK_TASK_LIST_CONTEXT = Symbol('IK_TASK_LIST_CONTEXT') as InjectionKey<TaskListContext>

export const IK_TREE_ITEM_LABEL_SIZE = Symbol('IK_TREE_ITEM_LABEL_SIZE') as InjectionKey<TreeItemLabelSize>

export const IK_MENU_HORIZONTAL = Symbol('IK_MENU_HORIZONTAL') as InjectionKey<ComputedRef<boolean>>

export const IK_CLOSE_MENU = Symbol('IK_CLOSE_MENU') as InjectionKey<(restoreFocus?: boolean) => void>

export const IK_MENU_LEVEL = Symbol('IK_MENU_LEVEL') as InjectionKey<MenuLevel>

export const IK_IN_MENU = Symbol('IK_IN_MENU') as InjectionKey<boolean>

export const IK_HIDE_ACTION_BUTTON_BUSY = Symbol('IK_HIDE_ACTION_BUTTON_BUSY') as InjectionKey<boolean>

export const IK_MENU_PLACEMENT_SIDE = Symbol('IK_MENU_PLACEMENT_SIDE') as InjectionKey<Ref<string | undefined>>

export const IK_MOBILE_MENU = Symbol('IK_MOBILE_MENU') as InjectionKey<MobileMenuController>

export const IK_MENU_ACTION_HANDLER = Symbol('IK_MENU_ACTION_HANDLER') as InjectionKey<() => void>

export const IK_PANEL_ACTIONS_COMPACT = Symbol('IK_PANEL_ACTIONS_COMPACT') as InjectionKey<ComputedRef<boolean>>

export const IK_PANEL_ACTIONS = Symbol('IK_PANEL_ACTIONS') as InjectionKey<PanelActionsGroup>

export const IK_DISABLED = Symbol('IK_DISABLED') as InjectionKey<ComputedRef<boolean>>

export const IK_INPUT_WRAPPER_CONTROLLER = Symbol('IK_INPUT_WRAPPER_CONTROLLER') as InjectionKey<InputWrapperController>

export const IK_OVERLAY_ACCENT = Symbol('IK_OVERLAY_ACCENT') as InjectionKey<ComputedRef<ModalAccent>>

export const IK_INFO_SIZE = Symbol('IK_INFO_SIZE') as InjectionKey<InfoSize>

export type UiAccordionController = {
  readonly expandedKey: string | null
  toggle: (key: string) => void
}

export const IK_ACCORDION = Symbol('IK_ACCORDION') as InjectionKey<ComputedRef<UiAccordionController | undefined>>

export const IK_ACCORDION_CONTROLLER = Symbol('IK_ACCORDION_CONTROLLER') as InjectionKey<AccordionController>

export const IK_ACCORDION_ITEM = Symbol('IK_ACCORDION_ITEM') as InjectionKey<AccordionItemContext>
