import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyEdit } from '@/modules/proxy/composables/use-xo-proxy-edit.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const editAction = { label: 'Edit' }
const upgradeAction = { label: 'Upgrade' }
const forceUpgradeAction = { label: 'Force upgrade' }
const deleteAction = { label: 'Delete' }

const useStatus = mockedExport(useXoProxyStatus)

beforeEach(() => {
  mockedExport(useXoProxyEdit).mockReturnValue({ editAction: ref(editAction) })
  mockedExport(useXoProxyUpgrade).mockReturnValue({ upgradeAction: ref(upgradeAction) })
  mockedExport(useXoProxyForceUpgrade).mockReturnValue({ forceUpgradeAction: ref(forceUpgradeAction) })
  mockedExport(useXoProxyDelete).mockReturnValue({ deleteAction: ref(deleteAction) })
})

function mountActions(isUpgradeAvailable: boolean) {
  useStatus.mockReturnValue({ isUpgradeAvailable: ref(isUpgradeAvailable) })

  return mountComposable(() => useXoProxyActions(() => createProxy())).wrapper.vm
}

describe('moreActions', () => {
  it('offers the forced upgrade and the deletion, whether an update is available or not', () => {
    expect(mountActions(true).moreActions).toEqual([forceUpgradeAction, deleteAction])
    expect(mountActions(false).moreActions).toEqual([forceUpgradeAction, deleteAction])
  })
})
