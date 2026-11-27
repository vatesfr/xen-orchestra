import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import SiteRestartXoServerButton from '@/modules/site/components/actions/restart-xo-server/SiteRestartXoServerButton.vue'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useSseStore } from '@core/packages/remote-resource/sse.store.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

type RestartJobOptions = { detached: true; onSuccess: () => void }

type RestartModalOverlay = {
  events: { onConfirm: () => unknown; onCancel: true }
}

const restartJob = createJobStub(useXoaRestartXoServerJob)

const xoaUpgrade = mockedExport(useXoaUpgrade)

const upgrade = ref<ApplianceUpgrade>()

mockOverlay()

beforeEach(() => {
  restartJob.reset()
  overlayMock.reset()

  upgrade.value = undefined
  xoaUpgrade.mockReturnValue({ upgrade })
})

function mountButton() {
  return mount(SiteRestartXoServerButton, { global: createGlobalTestConfig() }).getComponent(VtsActionButton)
}

function getModal() {
  return overlayMock.getOverlay<RestartModalOverlay>()
}

it('offers to restart xo-server', () => {
  const button = mountButton()

  expect(button.text()).toBe(t('action:restart-xo-server'))
  expect(button.props('icon')).toBe('action:reboot')
  expect(button.props('accent')).toBe('warning')
})

it('asks for confirmation when clicking the button', async () => {
  await mountButton().trigger('click')

  expect(getModal().open).toHaveBeenCalledOnce()
  expect(restartJob.run).not.toHaveBeenCalled()
})

it('restarts xo-server in the background once confirmed', () => {
  mountButton()

  getModal().events.onConfirm()

  expect(restartJob.run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
})

it('shows the reload banner once xo-server is back', () => {
  restartJob.run.mockImplementation(({ onSuccess }: RestartJobOptions) => onSuccess())
  mountButton()

  getModal().events.onConfirm()

  expect(useSseStore().hasErrorSse).toBe(true)
})

it('does not show the reload banner while xo-server is restarting', () => {
  mountButton()

  getModal().events.onConfirm()

  expect(useSseStore().hasErrorSse).toBe(false)
})

it('closes the modal when it is cancelled', () => {
  mountButton()

  expect(getModal().events.onCancel).toBe(true)
})

it('is busy while xo-server is restarting', () => {
  restartJob.setState({ isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})

it('is enabled without hint when no update is being installed', () => {
  const button = mountButton()

  expect(button.props('disabled')).toBe(false)
  expect(button.props('hint')).toBeUndefined()
})

it('is disabled, with the reason, while an update is being installed', () => {
  upgrade.value = { phase: 'upgrade' }

  const button = mountButton()

  expect(button.props('disabled')).toBe(true)
  expect(button.props('hint')).toBe(t('job:xoa-upgrade:in-progress'))
})
