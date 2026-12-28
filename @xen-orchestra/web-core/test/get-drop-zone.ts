import type { VueWrapper } from '@vue/test-utils'

/**
 * The drop zone of the `UiFileUploader` a wrapper renders: the button a user clicks to pick files, or drops them on.
 */
export function getDropZone(wrapper: VueWrapper) {
  return wrapper.get('button.dropzone')
}
