import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { VueWrapper } from '@vue/test-utils'
import type { Component } from 'vue'

// The `label` prop each `component` of the wrapper is handed, in order: typed as any component, its props are not known
export function findComponentLabels(wrapper: Pick<VueWrapper, 'findAllComponents'>, component: Component) {
  return wrapper.findAllComponents(component).map(input => (input.props() as { label?: string }).label)
}

export function findInputLabels(wrapper: VueWrapper) {
  return findComponentLabels(wrapper, VtsInputWrapper)
}

export function getInputWrapper(wrapper: VueWrapper, label: string) {
  const field = wrapper.findAllComponents(VtsInputWrapper).find(field => field.props('label') === label)

  if (field === undefined) {
    throw new Error(`No field labelled "${label}"`)
  }

  return field
}

export async function fillField(wrapper: VueWrapper, label: string, value: string) {
  await getInputWrapper(wrapper, label).get('input').setValue(value)
}

export function getFieldMessage(wrapper: VueWrapper, label: string) {
  return getInputWrapper(wrapper, label).props('message')
}

export function getFieldValue(wrapper: VueWrapper, label: string) {
  return getInputWrapper(wrapper, label).get('input').element.value
}
