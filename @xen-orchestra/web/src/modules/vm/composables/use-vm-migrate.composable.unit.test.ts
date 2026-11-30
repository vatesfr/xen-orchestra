import { useVmMigrate } from '@/modules/vm/composables/use-vm-migrate.composable.ts'
import type { VmMigratePayload } from '@/modules/vm/form/migrate/use-vm-migrate-form.ts'
import { useXoVmMigrateJob } from '@/modules/vm/jobs/xo-vm-migrate.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { itOpensDrawer, itRunsDetachedJobFromDrawer } from '@/test/drawer-job.ts'
import { createModalMock } from '@/test/mock-modal.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { useBlockedModal } from '@core/composables/modals/use-blocked-modal.ts'

const migrateJob = createJobStub(useXoVmMigrateJob)

const blockedModal = createModalMock(useBlockedModal)
const { open: openBlockedModalMock } = blockedModal

mockOverlay()

mockXoRoutes()

const payload: VmMigratePayload = { hostId: 'host-target' as VmMigratePayload['hostId'] }

beforeEach(() => {
  migrateJob.reset()
  blockedModal.reset()
})

const VM = createVm({ name_label: 'web-server' })

function mountVmMigrate(vm: FrontXoVm = VM) {
  const { wrapper } = mountComposable(() => useVmMigrate(vm))

  return { vm, result: wrapper.vm }
}

describe('migrateVm', () => {
  itOpensDrawer('opens the migrate drawer with the VM', {
    open: () => mountVmMigrate().result.migrateVm(),
    props: { vm: VM },
  })

  it('does not open the blocked modal when the VM is not protected against migration', () => {
    mountVmMigrate().result.migrateVm()

    expect(openBlockedModalMock).not.toHaveBeenCalled()
  })

  it('opens the blocked modal instead of the drawer when the VM is protected against migration', () => {
    const { vm, result } = mountVmMigrate(
      createVm({ blockedOperations: { migrate_send: 'true' } as FrontXoVm['blockedOperations'] })
    )

    result.migrateVm()

    expect(result.isMigrationBlocked).toBe(true)
    expect(openBlockedModalMock).toHaveBeenCalledWith({
      props: { blockedOperation: 'migrate_send', href: `https://xo5.example.com/#/vms/${vm.id}/advanced` },
    })
    expect(overlayMock.getOverlay().open).not.toHaveBeenCalled()
  })
})

describe('onConfirm', () => {
  itRunsDetachedJobFromDrawer({
    target: { subject: 'VM', create: createVm },
    mount: vm => mountVmMigrate(vm),
    job: migrateJob,
    payload,
  })
})
