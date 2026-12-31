import VifConnectionToggleButton from '@/modules/vif/components/actions/connection/VifConnectionToggleButton.vue'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVif } from '@/test/create-vif.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { VM_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

mockOverlay()

mockXoTaskUtils()

const VM = createVm({ power_state: VM_POWER_STATE.RUNNING, managementAgentDetected: true, pvDriversDetected: true })

const CONNECTED_VIF = createVif({ $VM: VM.id, attached: true })

const DISCONNECTED_VIF = createVif({ $VM: VM.id, attached: false })

beforeEach(() => {
  overlayMock.reset()
  taskUtilsMock.reset()
})

function mountToggleButton(vif: FrontXoVif) {
  const wrapper = mount(VifConnectionToggleButton, { props: { vif, vm: VM }, global: createGlobalTestConfig() })

  return wrapper.getComponent(VtsActionButton)
}

describe('for a connected VIF', () => {
  it('offers to disconnect the VIF', () => {
    const button = mountToggleButton(CONNECTED_VIF)

    expect(button.text()).toBe(t('action:disconnect'))
    expect(button.props('restricted')).toBe(false)
  })

  it('is restricted for a user allowed to connect the VIF only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vif', action: 'connect' })]

    expect(mountToggleButton(CONNECTED_VIF).props('restricted')).toBe(true)
  })

  it('is not restricted for a user with the privilege to disconnect the VIF', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vif', action: 'disconnect' })]

    expect(mountToggleButton(CONNECTED_VIF).props('restricted')).toBe(false)
  })
})

describe('for a disconnected VIF', () => {
  it('offers to connect the VIF', () => {
    const button = mountToggleButton(DISCONNECTED_VIF)

    expect(button.text()).toBe(t('action:connect'))
    expect(button.props('restricted')).toBe(false)
  })

  it('is restricted for a user allowed to disconnect the VIF only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vif', action: 'disconnect' })]

    expect(mountToggleButton(DISCONNECTED_VIF).props('restricted')).toBe(true)
  })

  it('is not restricted for a user with the privilege to connect the VIF', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vif', action: 'connect' })]

    expect(mountToggleButton(DISCONNECTED_VIF).props('restricted')).toBe(false)
  })
})
