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

// A changed value is validated at once, warnings included, but asynchronously
export async function setDrawerField(wrapper: VueWrapper, label: string, value: string) {
  await getInputWrapper(wrapper, label).get('input').setValue(value)
  await flushPromises()
}
