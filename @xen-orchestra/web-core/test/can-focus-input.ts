import type { VueWrapper } from '@vue/test-utils'

// Whether the first input of a wrapper attached to the document takes the focus, which an `inert` ancestor prevents
export function canFocusInput(wrapper: Pick<VueWrapper, 'get'>) {
  const input = wrapper.get('input').element

  input.focus()

  return document.activeElement === input
}
