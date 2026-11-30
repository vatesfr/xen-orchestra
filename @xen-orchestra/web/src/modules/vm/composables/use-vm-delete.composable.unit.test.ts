import { useVmDelete } from '@/modules/vm/composables/use-vm-delete.composable.ts'
import { useXoVmDeleteJob } from '@/modules/vm/jobs/xo-vm-delete.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub, findJobTargetIds, getJobComposableStateNames } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import {
  confirmModalOpening,
  createConfirmedAction,
  createDetachedJobRun,
  type SelectionJobCase,
  itAsksToTypeToConfirm,
  itOpensSingleModal,
  itRedirectsOnSuccess,
  itUnselectsOnSuccess,
} from '@/test/detached-selection-job.ts'
import { itOpensDrawer } from '@/test/drawer-job.ts'
import { t } from '@/test/i18n.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { deleteModalMock } from '@/test/mock-delete-modal.ts'
import { createModalMock } from '@/test/mock-modal.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { routeQueryMock, mockRouteQuery } from '@/test/mock-route-query.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'

// The job deletes the VMs through the REST API
const deleteJob = createJobStub(useXoVmDeleteJob)

const { run } = deleteJob
const detachedRun = createDetachedJobRun(run)
const typeToConfirmModal = createModalMock(useTypeToConfirmModal)
const { open: openTypeToConfirmModal } = typeToConfirmModal

// The partial deletion drawer is the only overlay the composable opens directly
mockOverlay()

mockRouteQuery()

beforeEach(() => {
  deleteJob.reset()
  deleteModalMock.reset()
  typeToConfirmModal.reset()
})

const firstVm = createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Web server' })
const secondVm = createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'Database' })
const protectedVm = createVm({
  id: 'vm-protected' as FrontXoVm['id'],
  name_label: 'Backup server',
  blockedOperations: { destroy: 'Protected' } as FrontXoVm['blockedOperations'],
})

const deleteAction = createConfirmedAction({
  use: useVmDelete,
  start: result => result.deleteVms(),
  detachedRun,
  getModals: () => ({ singleModal: deleteModalMock, severalModal: { open: openTypeToConfirmModal } }),
})

const VM_PAGE = '/vm/[id]/dashboard'

const deleteCase: SelectionJobCase<FrontXoVm> = {
  wording: { item: 'VM', items: 'VMs', done: 'deleted', doing: 'deleting' },
  items: [firstVm, secondVm],
  detachedRun,
  confirm: deleteAction.confirm,
  errorMessage: 'VM is running',
}

describe('deleteVms', () => {
  itOpensSingleModal('asks to confirm the deletion of a single VM by its name', deleteAction, firstVm, [
    confirmModalOpening({
      accent: 'danger',
      subject: 'Web server',
      description: t('vm-delete-warning'),
      confirmLabel: t('action:delete-n-vms', { n: 1 }),
    }),
  ])

  itAsksToTypeToConfirm(
    'asks to type the number of VMs to confirm the deletion of several VMs',
    deleteAction,
    [firstVm, secondVm],
    {
      title: t('modal:vm-delete-title', { n: 2 }),
      description: t('modal:vms-delete-message', { n: 2 }),
      confirmationText: t('n-vms', { n: 2 }),
      confirmLabel: t('action:delete-n-vms', { n: 2 }),
    }
  )

  it('does not delete anything until confirmed', () => {
    deleteAction.open([firstVm, secondVm])

    expect(run).not.toHaveBeenCalled()
  })
})

describe('with protected VMs', () => {
  it('only hands the job the VMs not protected against deletion', () => {
    deleteAction.mount([firstVm, protectedVm, secondVm])

    expect(findJobTargetIds(deleteJob)).toEqual([firstVm.id, secondVm.id])
  })

  itOpensDrawer('shows which VMs will be deleted and which are protected', {
    open: () => deleteAction.open([firstVm, protectedVm]),
    props: { deletableVms: [firstVm], protectedVms: [protectedVm] },
  })

  it('opens neither delete modal when some VMs are protected', () => {
    deleteAction.open([firstVm, protectedVm])

    expect(deleteModalMock.open).not.toHaveBeenCalled()
    expect(openTypeToConfirmModal).not.toHaveBeenCalled()
  })

  it('deletes the other VMs once the partial deletion is confirmed', () => {
    deleteAction.open([firstVm, protectedVm])

    overlayMock.confirmOpened()

    expect(run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
  })

  it('unselects the VM shown in the side panel once deleted alongside a protected one', () => {
    detachedRun.mockSuccess([{ status: 'fulfilled', value: undefined }])
    routeQueryMock.query.value = secondVm.id

    deleteAction.open([protectedVm, secondVm])
    overlayMock.confirmOpened()

    expect(routeQueryMock.query.value).toBe('')
  })

  it('forbids deleting when every VM is protected', () => {
    const result = deleteAction.mount([protectedVm])

    expect(result.canDeleteVms).toBe(false)
    expect(result.deleteVmsErrorMessage).toBe(t('job:vm-delete:blocked-operation'))
  })
})

describe('on confirm', () => {
  itUnselectsOnSuccess(deleteCase)
})

itExposesJobState('exposes whether the VMs can be deleted, are being deleted, and why they cannot be', {
  job: deleteJob,
  mount: () => deleteAction.mount([firstVm]),
  stateNames: getJobComposableStateNames('deleteVms', 'isDeletingVms'),
})

describe('redirection', () => {
  itRedirectsOnSuccess(deleteCase, {
    itemPage: VM_PAGE,
    redirection: {
      to: vm => ({ name: '/host/[id]/vms', params: { id: vm.$container } }),
      wording: 'to the VMs of its host',
    },
    itemsChange: true,
  })
})
