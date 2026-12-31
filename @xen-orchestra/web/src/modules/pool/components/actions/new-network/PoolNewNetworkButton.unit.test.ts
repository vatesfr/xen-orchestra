import { useNewNetwork } from '@/modules/network/composables/use-new-network.composable.ts'
import PoolNewNetworkButton from '@/modules/pool/components/actions/new-network/PoolNewNetworkButton.vue'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPool } from '@/test/create-pool.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuTrigger from '@core/components/menu/MenuTrigger.vue'

// The composable runs the creation job, which calls the REST API
const newNetwork = createJobStub(useNewNetwork, result => ({
  openNewNetworkDrawer: result.run,
  isCreatingNetwork: result.isRunning,
  isCreateNetworkRestricted: result.isRestricted,
}))

const mountButton = itRunsJobFromButton(PoolNewNetworkButton, {
  targetProp: 'pool',
  createTarget: createPool,
  getButton: wrapper => wrapper.getComponent(MenuTrigger),
  job: newNetwork,
  offer: { label: t('action:create-network'), icon: 'fa:plus' },
  // The composable receives the pool as a getter
  toJobTarget: pool => pool,
  disabledWhenCannotRun: false,
})

it('is restricted when the creation of a network is restricted', () => {
  newNetwork.setState({ canRun: false, isRestricted: true })

  expect(mountButton().getComponent(MenuItem).props('restricted')).toBe(true)
})
