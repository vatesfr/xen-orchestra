import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyEdit } from '@/modules/proxy/composables/use-xo-proxy-edit.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const editAction = { label: 'Edit' }
const upgradeAction = { label: 'Upgrade' }
const forceUpgradeAction = { label: 'Force upgrade' }
const deleteAction = { label: 'Delete' }

beforeEach(() => {
  mockedExport(useXoProxyEdit).mockReturnValue({ editAction: ref(editAction) })
  mockedExport(useXoProxyUpgrade).mockReturnValue({ upgradeAction: ref(upgradeAction) })
  mockedExport(useXoProxyForceUpgrade).mockReturnValue({ forceUpgradeAction: ref(forceUpgradeAction) })
  mockedExport(useXoProxyDelete).mockReturnValue({ deleteAction: ref(deleteAction) })
})

function mountActions(isUpgradeAvailable: boolean) {
  return mountComposable(() => useXoProxyActions(() => createProxy(), isUpgradeAvailable)).wrapper.vm
}

it('offers the upgrade when an update is available', () => {
  expect(mountActions(true).rowActions).toEqual([editAction, upgradeAction, forceUpgradeAction, deleteAction])
})

it('offers only the forced upgrade otherwise', () => {
  expect(mountActions(false).rowActions).toEqual([editAction, forceUpgradeAction, deleteAction])
})
