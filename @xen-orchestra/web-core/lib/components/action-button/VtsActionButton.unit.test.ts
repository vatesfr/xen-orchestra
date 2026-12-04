import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { IK_IN_MENU } from '@core/utils/injection-keys.util.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { t } from '@core-test/i18n.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { mount } from '@vue/test-utils'

type ActionButtonState = {
  disabled?: boolean
  restricted?: boolean
  hint?: string
}

function mountActionButton(state: ActionButtonState, { isInMenu = false }: { isInMenu?: boolean } = {}) {
  return mount(VtsActionButton, {
    global: createGlobalTestConfig({ provide: { [IK_IN_MENU]: isInMenu } }),
    props: { variant: 'tertiary', accent: 'brand', ...state },
    slots: { default: 'Connect' },
  })
}

it('forwards the restriction to its button', () => {
  expect(readForwardedFlag<ActionButtonState>(mountActionButton, UiButton, 'restricted')).toEqual([true, false])
})

it('forwards the restriction to its menu item in a menu', () => {
  const restrictions = readForwardedFlag<ActionButtonState>(
    state => mountActionButton(state, { isInMenu: true }),
    MenuItem,
    'restricted'
  )

  expect(restrictions).toEqual([true, false])
})

it('shows the permission reason in place of its hint when restricted in a menu', () => {
  const wrapper = mountActionButton({ disabled: true, restricted: true, hint: 'Already connected' }, { isInMenu: true })

  const hints = wrapper.findAll('.em-dash-prefix').map(hint => hint.text())

  expect(hints).toEqual([t('permission-required')])
})
