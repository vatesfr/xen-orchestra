import VtsFormErrorSummary from '@core/components/form-error-summary/VtsFormErrorSummary.vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'

// A validated form confirms once its validation, which is async, has run
export async function submitForm(wrapper: Pick<VueWrapper, 'get'>) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

// Submits the form, then reads the errors its `VtsFormErrorSummary` lists
export async function submitFormForErrors(wrapper: Pick<VueWrapper, 'get' | 'getComponent'>) {
  await submitForm(wrapper)

  return wrapper.getComponent(VtsFormErrorSummary).props('errors')
}
