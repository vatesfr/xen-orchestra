import { useXoKubernetesNodeDrainJob } from '@/modules/kubernetes/jobs/xo-kubernetes-node-drain.job.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesNode } from '@/test/create-kubernetes-node.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountDrainJob(node: XoKubernetesNode | undefined) {
  return mountComposable(() => useXoKubernetesNodeDrainJob(() => node)).wrapper.vm
}

describe('validate', () => {
  itCanRun([{ name: 'can run on a node not being drained', mountJob: () => mountDrainJob(createKubernetesNode()) }])

  itCannotRun([
    {
      name: 'cannot run without a node',
      mountJob: () => mountDrainJob(undefined),
      errorMessage: t('job:node-drain:missing-node'),
    },
    {
      name: 'cannot run on a node not registered in the cluster yet',
      mountJob: () => mountDrainJob(createKubernetesNode({ node_name: undefined })),
      errorMessage: t('job:node-drain:not-registered'),
    },
    {
      name: 'cannot run on a node being drained',
      mountJob: () => mountDrainJob(createKubernetesNode({ is_draining: true })),
      errorMessage: t('job:node-drain:already-draining'),
    },
  ])
})

describe('isRestricted', () => {
  it('is set for a user who is not an admin, even with every Kubernetes privilege', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: '*' }),
      createPrivilege({ resource: 'kubernetes-node', action: '*' }),
    ])

    const job = mountDrainJob(createKubernetesNode())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an admin', () => {
    const job = mountDrainJob(createKubernetesNode())

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the node is checked', () => {
    currentUserMock.logInUser()

    expect(mountDrainJob(createKubernetesNode({ is_draining: true })).isRestricted).toBe(true)
  })
})
