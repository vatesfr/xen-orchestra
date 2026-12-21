import { useXoKubernetesClusterKubeconfigDownloadJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-kubeconfig-download.job.ts'
import type { KubernetesClusterPhase, XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { createKubernetesCluster } from '@/test/create-kubernetes-cluster.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountDownloadJob(cluster: XoKubernetesCluster) {
  return mountComposable(() => useXoKubernetesClusterKubeconfigDownloadJob(cluster)).wrapper.vm
}

describe('validate', () => {
  itCanRun(
    (['Provisioned', 'Running'] as const satisfies KubernetesClusterPhase[]).map(phase => ({
      name: `can run on a ${phase} cluster`,
      mountJob: () => mountDownloadJob(createKubernetesCluster({ phase })),
    }))
  )

  itCannotRun(
    (['Pending', 'Provisioning', 'Updating', 'Failed', 'Deleting'] as const satisfies KubernetesClusterPhase[]).map(
      phase => ({
        name: `cannot run on a ${phase} cluster`,
        mountJob: () => mountDownloadJob(createKubernetesCluster({ phase })),
        errorMessage: t('cluster:bad-phase'),
      })
    )
  )
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to read the config of the cluster', () => {
    currentUserMock.logInUser()

    const job = mountDownloadJob(createKubernetesCluster())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user who may only read the cluster, since its config holds its credentials', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'kubernetes-cluster', action: 'read' })])

    const job = mountDownloadJob(createKubernetesCluster())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to read the config of the cluster', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'kubernetes-cluster', action: 'read-config' })])

    const job = mountDownloadJob(createKubernetesCluster())

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the phase of the cluster is checked', () => {
    currentUserMock.logInUser()

    const job = mountDownloadJob(createKubernetesCluster({ phase: 'Failed' }))

    expect(job.isRestricted).toBe(true)
  })
})
