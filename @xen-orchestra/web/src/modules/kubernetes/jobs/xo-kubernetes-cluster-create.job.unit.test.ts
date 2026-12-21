import {
  type KubernetesClusterCreatePayload,
  useXoKubernetesClusterCreateJob,
} from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-create.job.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const PAYLOAD: KubernetesClusterCreatePayload = {
  name: 'prod-cluster',
  control_plane_ip: '10.0.0.1',
  control_plane_replicas: 1,
  worker_replicas: 1,
  kubernetes_version: '1.33.1',
  vm_name_prefix: 'prod',
}

function mountCreateJob(payload: KubernetesClusterCreatePayload | undefined) {
  return mountComposable(() => useXoKubernetesClusterCreateJob(() => payload)).wrapper.vm
}

describe('validate', () => {
  itCanRun([{ name: 'can run with a complete payload', mountJob: () => mountCreateJob(PAYLOAD) }])

  itCannotRun([
    {
      name: 'cannot run before the drawer gives its payload',
      mountJob: () => mountCreateJob(undefined),
      errorMessage: t('job:arg:missing-payload'),
    },
    {
      name: 'cannot run without a name',
      mountJob: () => mountCreateJob({ ...PAYLOAD, name: '' }),
      errorMessage: t('job:arg:name-required'),
    },
    {
      name: 'cannot run without a control plane IP address',
      mountJob: () => mountCreateJob({ ...PAYLOAD, control_plane_ip: '' }),
      errorMessage: t('job:arg:ip-address-required'),
    },
    {
      name: 'cannot run without a VM name prefix',
      mountJob: () => mountCreateJob({ ...PAYLOAD, vm_name_prefix: '' }),
      errorMessage: t('job:arg:vm-name-prefix-required'),
    },
  ])
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to create a cluster', () => {
    currentUserMock.logInUser()

    const job = mountCreateJob(PAYLOAD)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to create a cluster', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'kubernetes-cluster', action: 'create' })])

    const job = mountCreateJob(PAYLOAD)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the payload fields are checked', () => {
    currentUserMock.logInUser()

    const job = mountCreateJob({ ...PAYLOAD, name: '' })

    expect(job.isRestricted).toBe(true)
  })

  it('is not set before the drawer gives its payload', () => {
    currentUserMock.logInUser()

    const job = mountCreateJob(undefined)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
