import { useXoKubernetesNodeCordonJob } from '@/modules/kubernetes/jobs/xo-kubernetes-node-cordon.job.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountCordonJob(node: XoKubernetesNode | undefined) {
  return mountComposable(() => useXoKubernetesNodeCordonJob(() => node)).wrapper.vm
}

describe('validate', () => {
  itCanRun([{ name: 'can run on a schedulable node', mountJob: () => mountCordonJob(createKubernetesNode()) }])

  itCannotRun([
    {
      name: 'cannot run without a node',
      mountJob: () => mountCordonJob(undefined),
      errorMessage: t('job:node-cordon:missing-node'),
    },
    {
      name: 'cannot run on a node not registered in the cluster yet',
      mountJob: () => mountCordonJob(createKubernetesNode({ node_name: undefined })),
      errorMessage: t('job:node-cordon:not-registered'),
    },
    {
      name: 'cannot run on a cordoned node',
      mountJob: () => mountCordonJob(createKubernetesNode({ is_cordon: true })),
      errorMessage: t('job:node-cordon:already-cordoned'),
    },
  ])
})

describe('isRestricted', () => {
  it('is set for a user who is not an admin, even with every Kubernetes privilege', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: '*' }),
      createPrivilege({ resource: 'kubernetes-node', action: '*' }),
    ])

    const job = mountCordonJob(createKubernetesNode())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an admin', () => {
    const job = mountCordonJob(createKubernetesNode())

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the node is checked', () => {
    currentUserMock.logInUser()

    expect(mountCordonJob(createKubernetesNode({ is_cordon: true })).isRestricted).toBe(true)
  })
})
