import ApplianceRestartXoServerButton from '@/modules/appliance/components/actions/restart-xo-server/ApplianceRestartXoServerButton.vue'
import { useXoServerRestart } from '@/modules/appliance/composables/use-xo-server-restart.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const xoServerRestart = createJobStub(useXoServerRestart, result => ({
  openXoServerRestartModal: result.run,
  isRestartingXoServer: result.isRunning,
}))

const xoaUpgrade = mockedExport(useXoaUpgrade)

const isUpgrading = ref(false)

const upgradeInProgressMessage = ref<string>()

beforeEach(() => {
  xoServerRestart.reset()

  isUpgrading.value = false
  upgradeInProgressMessage.value = undefined
  xoaUpgrade.mockReturnValue({ isUpgrading, upgradeInProgressMessage })
})

function mountButton() {
  return mount(ApplianceRestartXoServerButton, { global: createGlobalTestConfig() }).getComponent(VtsActionButton)
}

it('offers to restart xo-server', () => {
  const button = mountButton()

  expect(button.text()).toBe(t('action:restart-xo-server'))
  expect(button.props('icon')).toBe('action:reboot')
  expect(button.props('accent')).toBe('warning')
})

it('opens the restart modal when clicking the button', async () => {
  await mountButton().trigger('click')

  expect(xoServerRestart.run).toHaveBeenCalledOnce()
})

it('is busy while xo-server is restarting', () => {
  xoServerRestart.setState({ isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})

it('is enabled without hint when no update is being installed', () => {
  const button = mountButton()

  expect(button.props('disabled')).toBe(false)
  expect(button.props('hint')).toBeUndefined()
})

it('is disabled, with the reason, while an update is being installed', () => {
  isUpgrading.value = true
  upgradeInProgressMessage.value = 'An update is being installed'

  const button = mountButton()

  expect(button.props('disabled')).toBe(true)
  expect(button.props('hint')).toBe('An update is being installed')
})
