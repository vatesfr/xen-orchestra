import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyDeleteJob } from '@/modules/proxy/jobs/xo-proxy-delete.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createProxy, createTwoProxies } from '@/test/create-proxy.ts'
import {
  confirmModalOpening,
  createConfirmedAction,
  createDetachedJobRun,
  itAsksToTypeToConfirm,
  itOpensSingleModal,
  itUnselectsOnSuccess,
  type SelectionJobCase,
} from '@/test/detached-selection-job.ts'
import { t } from '@/test/i18n.ts'
import { deleteModalMock, mockDeleteModal } from '@/test/mock-delete-modal.ts'
import { mockRouteQuery, routeQueryMock } from '@/test/mock-route-query.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import type { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'

const deleteJob = createJobStub(useXoProxyDeleteJob)
const detachedRun = createDetachedJobRun(deleteJob.run)
const openTypeToConfirmModal = vi.fn()

mockDeleteModal()

mockModule(import('@core/composables/modals/use-type-to-confirm-modal.ts'), () => ({
  useTypeToConfirmModal: (() => ({ open: openTypeToConfirmModal })) as unknown as typeof useTypeToConfirmModal,
}))

mockRouteQuery()

beforeEach(() => {
  deleteJob.reset()
  deleteModalMock.reset()
  openTypeToConfirmModal.mockReset()
  routeQueryMock.reset()
})

const [firstProxy, secondProxy] = createTwoProxies()

const proxyWithoutVm = createProxy({ vmUuid: undefined })

const deleteAction = createConfirmedAction({
  use: useXoProxyDelete,
  start: result => result.deleteAction.onClick?.(),
  detachedRun,
  getModals: () => ({ singleModal: deleteModalMock, typeToConfirmModal: { open: openTypeToConfirmModal } }),
})

const deleteCase: SelectionJobCase<FrontXoProxy> = {
  wording: { item: 'proxy', items: 'proxies', done: 'deleted', doing: 'deleting' },
  items: [firstProxy, secondProxy],
  detachedRun,
  confirm: deleteAction.confirm,
  errorMessage: 'Proxy unreachable',
}

describe('deleteAction', () => {
  it('reflects the state of the job', () => {
    deleteJob.setState({ canRun: false, isRunning: true, errorMessage: t('job:proxy-delete:in-progress') })

    expect(deleteAction.mount([firstProxy]).deleteAction).toMatchObject({
      accent: 'danger',
      disabled: true,
      busy: true,
      hint: t('job:proxy-delete:in-progress'),
    })
  })

  itOpensSingleModal('asks to confirm the deletion of a single proxy by its name', deleteAction, firstProxy, [
    confirmModalOpening({
      accent: 'danger',
      subject: firstProxy.name,
      description: t('modal:proxy-delete-message'),
      confirmLabel: t('action:delete-n-proxies', { n: 1 }),
    }),
  ])

  itOpensSingleModal('does not mention a VM for a proxy without VM', deleteAction, proxyWithoutVm, [
    confirmModalOpening({
      accent: 'danger',
      subject: proxyWithoutVm.name,
      description: t('modal:proxy-delete-message-no-vm'),
      confirmLabel: t('action:delete-n-proxies', { n: 1 }),
    }),
  ])

  itAsksToTypeToConfirm(
    'asks to type the number of proxies to confirm for several proxies',
    deleteAction,
    [firstProxy, secondProxy],
    {
      title: t('modal:proxies-delete-title', { n: 2 }),
      description: t('modal:proxies-delete-message'),
      confirmationText: t('n-proxies', { n: 2 }),
      confirmLabel: t('action:delete-n-proxies', { n: 2 }),
    }
  )
})

describe('on confirm', () => {
  itUnselectsOnSuccess(deleteCase)
})
