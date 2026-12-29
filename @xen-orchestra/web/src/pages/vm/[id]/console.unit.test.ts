import BrowserMediaCdDriveCard from '@/modules/browser-media/components/BrowserMediaCdDriveCard.vue'
import VmConsolePage from '@/pages/vm/[id]/console.vue'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import VtsActionsConsole from '@core/components/console/VtsActionsConsole.vue'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { VM_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

describe.each([VM_POWER_STATE.HALTED, VM_POWER_STATE.PAUSED, VM_POWER_STATE.RUNNING])('with a %s VM', powerState => {
  it.each([true, false])('only mounts the browser ISO card for admins (admin: %s)', isAdmin => {
    currentUserMock.setAdmin(isAdmin)

    const wrapper = mount(VmConsolePage, {
      props: { vm: createVm({ power_state: powerState }) },
      global: createGlobalTestConfig({
        stubs: {
          BrowserMediaCdDriveCard: true,
          VtsActionsConsole: true,
          VtsClipboardConsole: true,
          VtsObjectOffHero: true,
          VtsRemoteConsole: true,
          VtsStateHero: true,
        },
      }),
    })

    const isRunning = powerState === VM_POWER_STATE.RUNNING
    expect(wrapper.findComponent(BrowserMediaCdDriveCard).exists()).toBe(isAdmin)
    expect(wrapper.findComponent(VtsActionsConsole).exists()).toBe(isRunning)
    expect(wrapper.findComponent(UiCard).exists()).toBe(isRunning || isAdmin)

    if (!isRunning) {
      expect(wrapper.getComponent(VtsObjectOffHero).props('type')).toBe(
        powerState === VM_POWER_STATE.PAUSED ? 'paused-vm' : 'vm'
      )
    }
  })
})
