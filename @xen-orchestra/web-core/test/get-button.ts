import UiButton from '@core/components/ui/button/UiButton.vue'
import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'

// Its text, or its `aria-label` for an icon button, which has no text
function readAccessibleName(button: DOMWrapper<Element>) {
  return button.text() || (button.attributes('aria-label') ?? '')
}

export function findButton(wrapper: Pick<VueWrapper, 'findAll'>, label: string) {
  return wrapper.findAll('button').find(button => readAccessibleName(button) === label)
}

export function getButton(wrapper: Pick<VueWrapper, 'findAll'>, label: string) {
  return getComponentByLabel(wrapper.findAll('button'), label, readAccessibleName)
}

export function getUiButton(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  return getComponentByLabel(wrapper.findAllComponents(UiButton), label)
}
