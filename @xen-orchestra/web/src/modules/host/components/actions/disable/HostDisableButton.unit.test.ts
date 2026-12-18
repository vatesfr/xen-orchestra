import HostDisableButton from '@/modules/host/components/actions/disable/HostDisableButton.vue'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { HOST_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

mockXoTaskUtils()

function mountDisableButton(host: FrontXoHost = createHost()) {
  return mount(HostDisableButton, { props: { host }, global: createGlobalTestConfig() })
}

beforeEach(() => {
  taskUtilsMock.reset()
})

it('is restricted for a user without the privilege to disable the host', () => {
  currentUserMock.setAdmin(false)

  const wrapper = mountDisableButton()

  expect(wrapper.getComponent(MenuItem).props('restricted')).toBe(true)
})

it('is not restricted for a user allowed to disable the host', () => {
  const wrapper = mountDisableButton()

  expect(wrapper.getComponent(MenuItem).props('restricted')).toBe(false)
})

it('explains in a tooltip why a halted host cannot be disabled', async () => {
  const wrapper = mountDisableButton(createHost({ power_state: HOST_POWER_STATE.HALTED }))

  expect(await findTooltipContent(wrapper.element)).toBe(t('job:host-disable:bad-power-state'))
})

it('shows no tooltip when restricted, the menu item already telling why', async () => {
  currentUserMock.setAdmin(false)

  const wrapper = mountDisableButton()

  expect(await findTooltipContent(wrapper.element)).toBe(false)
})
