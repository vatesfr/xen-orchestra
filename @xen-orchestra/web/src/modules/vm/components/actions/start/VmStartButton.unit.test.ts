import VmStartButton from '@/modules/vm/components/actions/start/VmStartButton.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { VM_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

mockXoTaskUtils()

function mountStartButton(vm: FrontXoVm = createVm({ power_state: VM_POWER_STATE.HALTED })) {
  return mount(VmStartButton, { props: { vm }, global: createGlobalTestConfig() })
}

beforeEach(() => {
  taskUtilsMock.reset()
})

it('is restricted for a user without the privilege to start the VM', () => {
  currentUserMock.setAdmin(false)

  const wrapper = mountStartButton()

  expect(wrapper.findComponent(UiButton).props('restricted')).toBe(true)
})

it('is not restricted for a user allowed to start the VM', () => {
  const wrapper = mountStartButton()

  expect(wrapper.findComponent(UiButton).props('restricted')).toBe(false)
})

it('is hidden for a VM that cannot start in its power state, even without the privilege to start it', () => {
  currentUserMock.setAdmin(false)

  const wrapper = mountStartButton(createVm({ power_state: VM_POWER_STATE.RUNNING }))

  expect(wrapper.findComponent(UiButton).exists()).toBe(false)
})
