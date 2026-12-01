import { getInputWrapper } from '@/test/find-input-labels.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'

// A drawer form confirms once its validation, which is async, has run
export async function submitDrawer(wrapper: VueWrapper) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

export async function cancelDrawer(wrapper: VueWrapper) {
  await wrapper.getComponent(VtsOverlayCancelButton).trigger('click')
}

export function findDrawerButtonLabels(wrapper: VueWrapper) {
  return wrapper.findAll('.ui-drawer .buttons button').map(button => button.text())
}

export function getDrawerConfirmButton(wrapper: VueWrapper) {
  return wrapper.getComponent(VtsOverlayConfirmButton)
}

// Blur-triggered warnings only show once the field has been left
export async function setDrawerFieldAndBlur(wrapper: VueWrapper, label: string, value: string) {
  const input = getInputWrapper(wrapper, label).get('input')

  await input.setValue(value)
  await input.trigger('blur')
  await flushPromises()
}
