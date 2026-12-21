import { useKubernetesClusterDelete } from '@/modules/kubernetes/composables/use-kubernetes-cluster-delete.composable.ts'
import { useXoKubernetesClusterDeleteJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-delete.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import {
  confirmModalOpening,
  createConfirmedAction,
  createDetachedJobRun,
  itRedirectsOnSuccess,
  itUnselectsOnSuccess,
  type SelectionJobCase,
} from '@/test/detached-selection-job.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockRouteQuery, routeQueryMock } from '@/test/mock-route-query.ts'

// The job deletes the clusters through the REST API
const deleteJob = createJobStub(useXoKubernetesClusterDeleteJob)
const detachedRun = createDetachedJobRun(deleteJob.run)

mockRouteQuery()

// The delete modal is the only overlay the composable opens
mockOverlay()

beforeEach(() => {
  vi.restoreAllMocks()
  overlayMock.reset()
  deleteJob.reset()
  routeQueryMock.reset()
})

const firstCluster = createKubernetesCluster({ id: 'cluster-1', name: 'prod-cluster' })
const secondCluster = createKubernetesCluster({ id: 'cluster-2', name: 'staging-cluster' })

const deleteAction = createConfirmedAction({
  use: useKubernetesClusterDelete,
  start: result => result.deleteClusters(),
  detachedRun,
})

const deleteCase: SelectionJobCase<XoKubernetesCluster> = {
  wording: { item: 'cluster', items: 'clusters', done: 'deleted', doing: 'deleting' },
  items: [firstCluster, secondCluster],
  detachedRun,
  confirm: deleteAction.confirm,
  errorMessage: 'Cluster not found',
}

describe('deleteClusters', () => {
  it('asks to confirm the deletion of a single cluster', () => {
    const { singleModal } = deleteAction.open([firstCluster])

    expect(singleModal.open.mock.calls).toEqual([
      [
        confirmModalOpening({
          subject: t('n-clusters', { n: 1 }),
          description: t('cluster-delete-warning', { n: 1 }),
          confirmLabel: t('action:delete'),
        }),
      ],
    ])
  })

  it('counts the clusters to delete in the confirmation', () => {
    const { singleModal } = deleteAction.open([firstCluster, secondCluster])

    expect(singleModal.open).toHaveBeenCalledWith(
      confirmModalOpening({
        subject: t('n-clusters', { n: 2 }),
        description: t('cluster-delete-warning', { n: 2 }),
        confirmLabel: t('action:delete-n-clusters', { n: 2 }),
      })
    )
  })

  it('does not delete anything until confirmed', () => {
    deleteAction.open([firstCluster])

    expect(deleteJob.run).not.toHaveBeenCalled()
  })
})

describe('on confirm', () => {
  itUnselectsOnSuccess(deleteCase)
})

describe('redirection', () => {
  itRedirectsOnSuccess(deleteCase, {
    itemPage: '/kubernetes/cluster/[id]/dashboard',
    redirection: {
      to: () => ({ name: '/kubernetes/(kubernetes)/clusters' }),
      wording: 'to the clusters list',
    },
  })
})

describe('isDeleteClustersRestricted', () => {
  it('is true when the deletion is restricted', () => {
    deleteJob.setState({ canRun: false, isRestricted: true })

    expect(deleteAction.mount([firstCluster]).isDeleteClustersRestricted).toBe(true)
  })
})
