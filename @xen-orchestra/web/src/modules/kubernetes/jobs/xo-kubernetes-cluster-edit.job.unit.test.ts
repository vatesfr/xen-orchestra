import {
  type KubernetesClusterEditPayload,
  useXoKubernetesClusterEditJob,
} from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-edit.job.ts'
import type { KubernetesClusterPhase, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { fetchPut } from '@/shared/utils/fetch.util.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const put = mockedExport(fetchPut)

beforeEach(() => {
  put.mockResolvedValue(undefined)
})

function mountEditJob(cluster: XoKubernetesCluster, payload?: KubernetesClusterEditPayload) {
  return mountComposable(() => useXoKubernetesClusterEditJob(cluster, payload)).wrapper.vm
}

describe('run', () => {
  const cluster = createKubernetesCluster({ description: 'Production cluster' })

  const changedPayload: KubernetesClusterEditPayload = {
    description: 'Staging cluster',
    control_plane_replicas: cluster.control_plane_status.desired_replicas + 2,
    worker_replicas: cluster.worker_status.desired_replicas + 1,
  }

  it('sends the description, then the control plane replicas, then the worker replicas', async () => {
    await mountEditJob(cluster, changedPayload).run()

    expect(put.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      'kubernetes/clusters/cluster-1/description',
      'kubernetes/clusters/cluster-1/control-plane/replicas',
      'kubernetes/clusters/cluster-1/workers/replicas',
    ])
  })

  it('sends the updates one at a time and stops at the first failure', async () => {
    const error = new Error('Conflict')
    put.mockRejectedValueOnce(error)

    await expect(mountEditJob(cluster, changedPayload).run()).rejects.toBe(error)

    expect(put).toHaveBeenCalledTimes(1)
  })

  it.each<[string, Partial<XoKubernetesCluster>]>([
    ['paused', { is_reconciliation_paused: true }],
    ['being upgraded', { is_upgrading: true }],
  ])('only sends the description of a cluster %s, since CAPI refuses to scale it', async (_, lock) => {
    const lockedCluster = createKubernetesCluster({ description: 'Production cluster', ...lock })

    await mountEditJob(lockedCluster, changedPayload).run()

    expect(put.mock.calls).toEqual([
      ['kubernetes/clusters/cluster-1/description', { description: changedPayload.description }],
    ])
  })
})

describe('validate', () => {
  itCanRun([
    ...(['Provisioned', 'Running', 'Updating'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `can run on a ${phase} cluster`,
      mountJob: () => mountEditJob(createKubernetesCluster({ phase })),
    })),
    {
      name: 'can run on a paused cluster, to edit its description',
      mountJob: () => mountEditJob(createKubernetesCluster({ is_reconciliation_paused: true })),
    },
    {
      name: 'can run on a cluster being upgraded, to edit its description',
      mountJob: () => mountEditJob(createKubernetesCluster({ is_upgrading: true })),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run on a cluster being deleted',
      mountJob: () => mountEditJob(createKubernetesCluster({ is_deleting: true })),
      errorMessage: t('cluster-being-deleted'),
    },
    {
      name: 'cannot run on a Deleting cluster',
      mountJob: () => mountEditJob(createKubernetesCluster({ phase: 'Deleting' })),
      errorMessage: t('cluster-being-deleted'),
    },
    ...(['Pending', 'Provisioning', 'Failed', 'Deleted'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `cannot run on a ${phase} cluster`,
      mountJob: () => mountEditJob(createKubernetesCluster({ phase })),
      errorMessage: t('cluster:bad-phase'),
    })),
  ])
})
