import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import VtsForgetButton from '@core/components/forget-button/VtsForgetButton.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { mount } from '@vue/test-utils'

type ForgetButtonState = {
  restricted?: boolean
}

function mountForgetButton(state: ForgetButtonState) {
  return mount(VtsForgetButton, { global: createGlobalTestConfig(), props: state })
}

it('forwards the restriction to its action button', () => {
  expect(readForwardedFlag<ForgetButtonState>(mountForgetButton, VtsActionButton, 'restricted')).toEqual([true, false])
})
