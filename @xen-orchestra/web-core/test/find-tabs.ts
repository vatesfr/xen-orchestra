import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import type { VueWrapper } from '@vue/test-utils'

// Every `UiTabItem` of a wrapper, in order: its `active` prop, and the `href` of a tab rendered as a link
export function findTabs(wrapper: Pick<VueWrapper, 'findAllComponents'>) {
  return wrapper.findAllComponents(UiTabItem)
}
