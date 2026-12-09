import { useXoaAppliance } from '@/modules/appliance/remote-resources/use-xoa-appliance.ts'
import { XOA_UPGRADE_SNAPSHOT_NAME } from '@/modules/appliance/utils/xoa-upgrade-snapshot.util.ts'
import { useXoVmSnapshotCollection } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { computed } from 'vue'

export function useXoaUpgradeSnapshots() {
  const { xoaVmId } = useXoaAppliance()

  const { snapshots, areSnapshotsReady } = useXoVmSnapshotCollection()

  const upgradeSnapshots = computed(() => {
    if (xoaVmId.value === undefined || !areSnapshotsReady.value) {
      return undefined
    }

    return snapshots.value.filter(
      snapshot => snapshot.$snapshot_of === xoaVmId.value && snapshot.name_label === XOA_UPGRADE_SNAPSHOT_NAME
    )
  })

  return { upgradeSnapshots }
}
