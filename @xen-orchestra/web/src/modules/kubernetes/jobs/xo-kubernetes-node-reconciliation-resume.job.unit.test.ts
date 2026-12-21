import { useXoKubernetesNodeReconciliationResumeJob } from '@/modules/kubernetes/jobs/xo-kubernetes-node-reconciliation-resume.job.ts'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import type { XoKubernetesCluster, XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { findById } from '@/test/find-by-id.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const useClusterCollection = mockedExport(useXoKubernetesClusterCollection)

const pausedNode = createKubernetesNode({ is_reconciliation_paused: true })

function mountResumeJob(node: XoKubernetesNode, clusters: XoKubernetesCluster[] = [createKubernetesCluster()]) {
  useClusterCollection.mockReturnValue({
    getClusterById: (id: XoKubernetesCluster['id'] | undefined) => findById(clusters, id),
  })

  return mountComposable(() => useXoKubernetesNodeReconciliationResumeJob(node)).wrapper.vm
}

describe('validate', () => {
  itCanRun([
    { name: 'can run on a paused node', mountJob: () => mountResumeJob(pausedNode) },
    { name: 'can run while its cluster is not loaded', mountJob: () => mountResumeJob(pausedNode, []) },
  ])

  itCannotRun([
    {
      name: 'cannot run on a node of a cluster being upgraded, which CAPI refuses to resume',
      mountJob: () => mountResumeJob(pausedNode, [createKubernetesCluster({ is_upgrading: true })]),
      errorMessage: t('cluster-being-upgraded'),
    },
    {
      name: 'cannot run on a reconciled node',
      mountJob: () => mountResumeJob(createKubernetesNode()),
      errorMessage: t('job:node-resume-reconciliation:not-paused'),
    },
  ])
})

describe('isRestricted', () => {
  it('is set for a user who is not an admin, even with every Kubernetes privilege', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: '*' }),
      createPrivilege({ resource: 'kubernetes-node', action: '*' }),
    ])

    const job = mountResumeJob(pausedNode)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an admin', () => {
    const job = mountResumeJob(pausedNode)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the node is checked', () => {
    currentUserMock.logInUser()

    expect(mountResumeJob(createKubernetesNode()).isRestricted).toBe(true)
  })
})
