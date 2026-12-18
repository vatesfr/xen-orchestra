import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import VtsDeleteButton from '@core/components/delete-button/VtsDeleteButton.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { mount } from '@vue/test-utils'

type DeleteButtonState = {
  restricted?: boolean
}

function mountDeleteButton(state: DeleteButtonState) {
  return mount(VtsDeleteButton, { global: createGlobalTestConfig(), props: state })
}

it('forwards the restriction to its action button', () => {
  expect(readForwardedFlag<DeleteButtonState>(mountDeleteButton, VtsActionButton, 'restricted')).toEqual([true, false])
})
