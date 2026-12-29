import VmConsolePage from '@/pages/vm/[id]/console.vue'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import VtsRemoteConsole from '@core/components/console/VtsRemoteConsole.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { VM_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

function mountPage(vm = createVm()) {
  return mount(VmConsolePage, {
    props: { vm },
    shallow: true,
    // Rendered to reach the console in its slot
    global: createGlobalTestConfig({ stubs: { VtsLayoutConsole: false } }),
  })
}

it('opens the console for a user with the privilege to open it', () => {
  currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'console' })])

  const wrapper = mountPage()

  expect(wrapper.getComponent(VtsRemoteConsole).props('url').pathname).toBe('/rest/v0/vms/vm-123/console')
})

it('does not open the console for a user without the privilege to open it', () => {
  currentUserMock.logInUser()

  const wrapper = mountPage()

  expect(wrapper.findComponent(VtsRemoteConsole).exists()).toBe(false)
  expect(wrapper.getComponent(VtsStateHero).props('type')).toBe('no-data')
})

it('shows the restriction rather than the offline state of a halted VM', () => {
  currentUserMock.logInUser()

  const wrapper = mountPage(createVm({ power_state: VM_POWER_STATE.HALTED }))

  expect(wrapper.getComponent(VtsStateHero).props('type')).toBe('no-data')
})
