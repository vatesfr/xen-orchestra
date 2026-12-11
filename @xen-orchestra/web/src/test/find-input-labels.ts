import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'

export function findInputLabels(wrapper: VueWrapper) {
  return wrapper.findAllComponents(VtsInputWrapper).map(field => field.props('label'))
}

export function getInputWrapper(wrapper: VueWrapper, label: string) {
  const field = wrapper.findAllComponents(VtsInputWrapper).find(field => field.props('label') === label)

  if (field === undefined) {
    throw new Error(`No field labelled "${label}"`)
  }

  return field
}

export function getInputMessage(wrapper: VueWrapper, label: string) {
  return getInputWrapper(wrapper, label).props('message')
}

// A changed value is validated at once, warnings included, but asynchronously
export async function setInputValue(wrapper: VueWrapper, label: string, value: string) {
  await getInputWrapper(wrapper, label).get('input').setValue(value)
  await flushPromises()
}
