import { useXoKubernetesNodeUncordonJob } from '@/modules/kubernetes/jobs/xo-kubernetes-node-uncordon.job.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const cordonedNode = createKubernetesNode({ is_cordon: true })

function mountUncordonJob(node: XoKubernetesNode | undefined) {
  return mountComposable(() => useXoKubernetesNodeUncordonJob(() => node)).wrapper.vm
}

describe('validate', () => {
  itCanRun([{ name: 'can run on a cordoned node', mountJob: () => mountUncordonJob(cordonedNode) }])

  itCannotRun([
    {
      name: 'cannot run without a node',
      mountJob: () => mountUncordonJob(undefined),
      errorMessage: t('job:node-uncordon:missing-node'),
    },
    {
      name: 'cannot run on a node not registered in the cluster yet',
      mountJob: () => mountUncordonJob(createKubernetesNode({ is_cordon: true, node_name: undefined })),
      errorMessage: t('job:node-uncordon:not-registered'),
    },
    {
      name: 'cannot run on a schedulable node',
      mountJob: () => mountUncordonJob(createKubernetesNode()),
      errorMessage: t('job:node-uncordon:not-cordoned'),
    },
    {
      name: 'cannot run on a node being drained',
      mountJob: () => mountUncordonJob(createKubernetesNode({ is_cordon: true, is_draining: true })),
      errorMessage: t('job:node-uncordon:draining'),
    },
  ])
})

describe('isRestricted', () => {
  it('is set for a user who is not an admin, even with every Kubernetes privilege', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: '*' }),
      createPrivilege({ resource: 'kubernetes-node', action: '*' }),
    ])

    const job = mountUncordonJob(cordonedNode)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an admin', () => {
    const job = mountUncordonJob(cordonedNode)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the node is checked', () => {
    currentUserMock.logInUser()

    expect(mountUncordonJob(createKubernetesNode()).isRestricted).toBe(true)
  })
})
