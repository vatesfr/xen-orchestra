import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import { usePoolConnection } from '@/modules/pool/composables/use-pool-connection.composable.ts'
import SiteHeader from '@/modules/site/components/SiteHeader.vue'
import { createJobStub } from '@/test/create-job-result.ts'
import { getUiButton } from '@/test/get-button.ts'
import { findMenuEntries, openMoreActions } from '@/test/head-bar-actions.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const poolConnection = createJobStub(usePoolConnection, result => ({
  openPoolConnectionDrawer: result.run,
  isConnectingPool: result.isRunning,
}))

const restartJob = createJobStub(useXoaRestartXoServerJob)

const xoaUpgrade = mockedExport(useXoaUpgrade)

mockOverlay()

beforeEach(() => {
  poolConnection.reset()
  restartJob.reset()
  overlayMock.reset()

  xoaUpgrade.mockReturnValue({ upgrade: ref() })
})

function getConnectPoolButton() {
  return getUiButton(mountWithProps(SiteHeader, {}), t('action:connect-pool'))
}

it('offers to connect a pool', () => {
  expect(getConnectPoolButton().props('leftIcon')).toBe('fa:plus')
})

it('opens the pool connection drawer when clicking the button', async () => {
  await getConnectPoolButton().trigger('click')

  expect(poolConnection.run).toHaveBeenCalledOnce()
})

it('shows the button as busy while a pool is being connected', () => {
  poolConnection.setState({ isRunning: true })

  expect(getConnectPoolButton().props('busy')).toBe(true)
})

it('offers to restart xo-server in the more actions menu', async () => {
  const wrapper = mountWithProps(SiteHeader, {})

  await openMoreActions(wrapper)

  expect(findMenuEntries(wrapper)).toEqual([t('action:restart-xo-server')])
})
