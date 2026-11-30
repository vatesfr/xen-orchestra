import UiPanel from '@core/components/ui/panel/UiPanel.vue'
import { findElementById } from '@core-test/find-element-by-id.ts'
import type { VueWrapper } from '@vue/test-utils'

// The panel of an open `VtsMobileMenu`, missing while it is closed
export function findMobileMenuPanel(wrapper: Pick<VueWrapper, 'findComponent'>) {
  return wrapper.findComponent(UiPanel)
}

// The title the dialog of an open `VtsMobileMenu` is named after: its own, or the one of the submenu shown
export function findMobileMenuTitle(wrapper: Pick<VueWrapper, 'findComponent'>) {
  const panel = findMobileMenuPanel(wrapper)

  return findElementById(panel, panel.attributes('aria-labelledby') ?? '').text()
}
