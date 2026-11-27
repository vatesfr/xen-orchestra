import { flushPromises, type VueWrapper } from '@vue/test-utils'

// A validated form confirms once its validation, which is async, has run
export async function submitForm(wrapper: Pick<VueWrapper, 'get'>) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}
