import type { VueWrapper } from '@vue/test-utils'

// The text a component shows after an em dash (a hint, details), `undefined` without one
export function findEmDashPrefixedText(wrapper: Pick<VueWrapper, 'find'>) {
  const text = wrapper.find('.em-dash-prefix')

  return text.exists() ? text.text() : undefined
}
