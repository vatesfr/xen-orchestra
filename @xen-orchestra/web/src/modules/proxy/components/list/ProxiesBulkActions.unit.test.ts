import ProxiesBulkActions from '@/modules/proxy/components/list/ProxiesBulkActions.vue'
import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import { createTwoProxies } from '@/test/create-proxy.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsTableBulkActions from '@core/components/table/VtsTableBulkActions.vue'
import { mount } from '@vue/test-utils'
import { ref, toValue } from 'vue'

const upgradeAction = { label: 'Upgrade' }
const forceUpgradeAction = { label: 'Force upgrade' }
const deleteAction = { label: 'Delete' }

const useUpgrade = mockedExport(useXoProxyUpgrade)
const useForceUpgrade = mockedExport(useXoProxyForceUpgrade)
const useDelete = mockedExport(useXoProxyDelete)

beforeEach(() => {
  useUpgrade.mockReturnValue({ upgradeAction: ref(upgradeAction) })
  useForceUpgrade.mockReturnValue({ forceUpgradeAction: ref(forceUpgradeAction) })
  useDelete.mockReturnValue({ deleteAction: ref(deleteAction) })
})

const proxies = createTwoProxies()

function mountBulkActions() {
  return mount(ProxiesBulkActions, { props: { proxies }, global: createGlobalTestConfig() })
}

it('offers the upgrade, the forced upgrade and the deletion, in this order', () => {
  const actions = mountBulkActions().getComponent(VtsTableBulkActions).props('actions')

  expect(actions).toEqual([upgradeAction, forceUpgradeAction, deleteAction])
})

it('runs each action on the selected proxies', () => {
  mountBulkActions()

  for (const use of [useUpgrade, useForceUpgrade, useDelete]) {
    expect(toValue(use.mock.lastCall?.[0])).toEqual(proxies)
  }
})
