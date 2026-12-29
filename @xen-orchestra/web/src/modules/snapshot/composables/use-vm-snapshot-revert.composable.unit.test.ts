import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { useVmSnapshotRevert } from '@/modules/snapshot/composables/use-vm-snapshot-revert.composable.ts'
import { useXoVmSnapshotRevertJob } from '@/modules/snapshot/jobs/xo-vm-snapshot-revert.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { Ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (snapshotBefore: boolean) => unknown
    onCancel: true
  }
}

const revertJob = createJobStub(useXoVmSnapshotRevertJob)
const { run } = revertJob

mockOverlay()

mockXoVmCollection()

const VM = createVm()

const OTHER_VM_ID = 'vm-2' as FrontXoVm['id']

const SNAPSHOT = createVmSnapshot({ $snapshot_of: VM.id })

beforeEach(() => {
  revertJob.reset()
  overlayMock.reset()
  vmCollectionMock.reset()
  vmCollectionMock.vms.value = [VM]
})

function mountRevert(snapshot: FrontXoVmSnapshot | undefined) {
  return mountComposable(() => useVmSnapshotRevert(snapshot)).wrapper.vm
}

function getOverlay() {
  return overlayMock.getOverlay<OverlayOptions>()
}

function getModalProps() {
  return getOverlay().open.mock.lastCall?.[0].props
}

function getJobSnapshotBefore() {
  return (revertJob.use.mock.calls[0] as [unknown, Ref<boolean>])[1]
}

describe('revertVmSnapshot', () => {
  it('opens the modal with the snapshot before the revert allowed, for an admin', () => {
    mountRevert(SNAPSHOT).revertVmSnapshot()

    expect(getModalProps()).toEqual({ isSnapshotBeforeRestricted: false })
  })

  it('restricts the snapshot before the revert for a user who cannot snapshot the VM', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'vm', action: 'revert-snapshot' }),
      createPrivilege({ resource: 'vm', action: 'snapshot', selector: `id:${OTHER_VM_ID}` }),
    ]

    mountRevert(SNAPSHOT).revertVmSnapshot()

    expect(getModalProps()).toEqual({ isSnapshotBeforeRestricted: true })
  })

  it('allows the snapshot before the revert for a user who can snapshot the VM', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'vm', action: 'snapshot', selector: `id:${VM.id}` }),
    ]

    mountRevert(SNAPSHOT).revertVmSnapshot()

    expect(getModalProps()).toEqual({ isSnapshotBeforeRestricted: false })
  })

  it('allows the snapshot before the revert without snapshot', () => {
    currentUserMock.setAdmin(false)

    mountRevert(undefined).revertVmSnapshot()

    expect(getModalProps()).toEqual({ isSnapshotBeforeRestricted: false })
  })
})

describe('onConfirm', () => {
  it('runs the job in the background with the confirmed choice', () => {
    run.mockImplementation(() => {
      expect(getJobSnapshotBefore().value).toBe(false)
    })
    mountRevert(SNAPSHOT).revertVmSnapshot()

    getOverlay().events.onConfirm(false)

    expect(run).toHaveBeenCalledExactlyOnceWith({ detached: true })
  })

  it('closes the modal when it is cancelled', () => {
    mountRevert(SNAPSHOT)

    expect(getOverlay().events.onCancel).toBe(true)
  })
})
