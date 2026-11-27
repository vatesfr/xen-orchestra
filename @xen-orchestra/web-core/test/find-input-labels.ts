import VtsInputWrapper, { type InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { toArray } from '@core/utils/to-array.utils.ts'
import { chooseSelectOption } from '@core-test/select.ts'
import type { VueWrapper } from '@vue/test-utils'
import { isEqual } from 'lodash-es'
import type { Component } from 'vue'

// The `label` prop each `component` of the wrapper is handed, in order: typed as any component, its props are not known
export function findComponentLabels(wrapper: Pick<VueWrapper, 'findAllComponents'>, component: Component) {
  return wrapper.findAllComponents(component).map(input => (input.props() as { label?: string }).label)
}

export function findInputLabels(wrapper: VueWrapper) {
  return findComponentLabels(wrapper, VtsInputWrapper)
}

// The labels of the fields showing `message`, alone or among their other messages, in order
export function findLabelsOfFieldsWithMessage(wrapper: VueWrapper, message: InputWrapperMessage) {
  return wrapper
    .findAllComponents(VtsInputWrapper)
    .filter(field => toArray(field.props('message')).some(fieldMessage => isEqual(fieldMessage, message)))
    .map(field => field.props('label'))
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

// Opens the select of the field labelled `label`, then picks its option labelled `option`
export async function chooseFieldOption(
  wrapper: VueWrapper,
  label: string,
  option: string,
  { detailed = false }: { detailed?: boolean } = {}
) {
  await chooseSelectOption(wrapper, option, { container: getInputWrapper(wrapper, label), detailed })
}

export function getFieldMessage(wrapper: VueWrapper, label: string) {
  return getInputWrapper(wrapper, label).props('message')
}

export function getFieldValue(wrapper: VueWrapper, label: string) {
  return getInputWrapper(wrapper, label).get('input').element.value
}
