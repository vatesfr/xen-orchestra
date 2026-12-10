import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { useXoVmSnapshotRevertJob } from '@/modules/snapshot/jobs/xo-vm-snapshot-revert.job.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoVmCollection, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useVmSnapshotRevert(rawSnapshot: MaybeRefOrGetter<FrontXoVmSnapshot | undefined>) {
  const snapshot = toComputed(rawSnapshot)
  const snapshotBefore = ref(true)

  const {
    run,
    canRun: canRevertVmSnapshot,
    isRunning: isRevertingVmSnapshot,
    isRestricted: isRevertVmSnapshotRestricted,
  } = useXoVmSnapshotRevertJob(snapshot, snapshotBefore)

  const { getVmsByIds } = useXoVmCollection()

  const { maybeCan } = useCurrentUserPrivileges()

  const isSnapshotBeforeRestricted = computed(() => {
    if (snapshot.value === undefined) {
      return false
    }

    const vms = getVmsByIds([snapshot.value.$snapshot_of])

    return !maybeCan({ resource: 'vm', action: 'snapshot', objects: vms, knownFields: vmFields })
  })

  const { open } = useOverlay({
    component: () => import('@/modules/snapshot/components/modal/VmSnapshotRevertModal.vue'),
    events: {
      onConfirm: confirmedSnapshotBefore => {
        snapshotBefore.value = confirmedSnapshotBefore

        run({ detached: true })
      },
      onCancel: true,
    },
  })

  function revertVmSnapshot() {
    return open({ props: { isSnapshotBeforeRestricted: isSnapshotBeforeRestricted.value } })
  }

  return { revertVmSnapshot, canRevertVmSnapshot, isRevertingVmSnapshot, isRevertVmSnapshotRestricted }
}
