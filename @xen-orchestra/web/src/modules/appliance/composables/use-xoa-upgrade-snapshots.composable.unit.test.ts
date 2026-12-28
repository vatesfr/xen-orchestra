import { useXoaUpgradeSnapshots } from '@/modules/appliance/composables/use-xoa-upgrade-snapshots.composable.ts'
import { useXoaAppliance } from '@/modules/appliance/remote-resources/use-xoa-appliance.ts'
import { XOA_UPGRADE_SNAPSHOT_NAME } from '@/modules/appliance/utils/xoa-upgrade-snapshot.util.ts'
import {
  type FrontXoVmSnapshot,
  useXoVmSnapshotCollection,
} from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const appliance = mockedExport(useXoaAppliance)

const snapshotCollection = mockedExport(useXoVmSnapshotCollection)

const XOA_VM_ID = 'xoa-vm' as FrontXoVm['id']

const UPGRADE_SNAPSHOT = createVmSnapshot({
  id: 'upgrade-snapshot' as FrontXoVmSnapshot['id'],
  $snapshot_of: XOA_VM_ID,
  name_label: XOA_UPGRADE_SNAPSHOT_NAME,
})

const xoaVmId = ref<FrontXoVm['id'] | undefined>()

const snapshots = ref<FrontXoVmSnapshot[]>([])

const areSnapshotsReady = ref(true)

beforeEach(() => {
  xoaVmId.value = XOA_VM_ID
  appliance.mockReturnValue({ xoaVmId })

  snapshots.value = [UPGRADE_SNAPSHOT]
  areSnapshotsReady.value = true
  snapshotCollection.mockReturnValue({ snapshots, areSnapshotsReady })
})

function mountUpgradeSnapshots() {
  return mountComposable(() => useXoaUpgradeSnapshots()).wrapper.vm
}

describe('upgradeSnapshots', () => {
  it('are the upgrade snapshots of the XOA VM', () => {
    expect(mountUpgradeSnapshots().upgradeSnapshots).toEqual([UPGRADE_SNAPSHOT])
  })

  it('leave out the other snapshots of the XOA VM', () => {
    snapshots.value = [
      UPGRADE_SNAPSHOT,
      createVmSnapshot({ id: 'manual-snapshot' as FrontXoVmSnapshot['id'], $snapshot_of: XOA_VM_ID }),
    ]

    expect(mountUpgradeSnapshots().upgradeSnapshots).toEqual([UPGRADE_SNAPSHOT])
  })

  it('leave out the upgrade snapshots of other VMs', () => {
    snapshots.value = [
      UPGRADE_SNAPSHOT,
      createVmSnapshot({ id: 'other-vm-snapshot' as FrontXoVmSnapshot['id'], name_label: XOA_UPGRADE_SNAPSHOT_NAME }),
    ]

    expect(mountUpgradeSnapshots().upgradeSnapshots).toEqual([UPGRADE_SNAPSHOT])
  })

  it('are empty when the XOA VM has no upgrade snapshot', () => {
    snapshots.value = []

    expect(mountUpgradeSnapshots().upgradeSnapshots).toEqual([])
  })

  it('are unknown while the XOA VM is unknown', () => {
    xoaVmId.value = undefined

    expect(mountUpgradeSnapshots().upgradeSnapshots).toBeUndefined()
  })

  it('are unknown while the snapshots are not ready', () => {
    areSnapshotsReady.value = false

    expect(mountUpgradeSnapshots().upgradeSnapshots).toBeUndefined()
  })
})
