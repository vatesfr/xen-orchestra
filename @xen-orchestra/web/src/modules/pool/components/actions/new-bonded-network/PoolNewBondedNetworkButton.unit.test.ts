import { useNewBondedNetwork } from '@/modules/network/composables/use-new-bonded-network.composable.ts'
import PoolNewBondedNetworkButton from '@/modules/pool/components/actions/new-bonded-network/PoolNewBondedNetworkButton.vue'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPool } from '@/test/create-pool.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuTrigger from '@core/components/menu/MenuTrigger.vue'

// The composable runs the creation job, which calls the REST API
const newBondedNetwork = createJobStub(useNewBondedNetwork, result => ({
  openNewBondedNetworkDrawer: result.run,
  isCreatingBondedNetwork: result.isRunning,
  isCreateBondedNetworkRestricted: result.isRestricted,
}))

const mountButton = itRunsJobFromButton(PoolNewBondedNetworkButton, {
  targetProp: 'pool',
  createTarget: createPool,
  getButton: wrapper => wrapper.getComponent(MenuTrigger),
  job: newBondedNetwork,
  offer: { label: t('action:create-bonded-network'), icon: 'fa:plus' },
  // The composable receives the pool as a getter
  toJobTarget: pool => pool,
  disabledWhenCannotRun: false,
})

it('is restricted when the creation of a bonded network is restricted', () => {
  newBondedNetwork.setState({ canRun: false, isRestricted: true })

  expect(mountButton().getComponent(MenuItem).props('restricted')).toBe(true)
})
