import type { VueWrapper } from '@vue/test-utils'

// The element of a wrapper with that ID, whatever characters the ID holds (an ID that a `#id` selector cannot match)
export function findElementById(wrapper: Pick<VueWrapper, 'find'>, id: string) {
  return wrapper.find(`[id="${id}"]`)
}
