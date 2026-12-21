import { useCreateKubernetesClusterDrawer } from '@/modules/kubernetes/composables/use-create-kubernetes-cluster-drawer.composable.ts'
import {
  type KubernetesClusterCreatePayload,
  useXoKubernetesClusterCreateJob,
} from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { Ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (payload: KubernetesClusterCreatePayload) => Promise<unknown>
  }
}

const createJob = createJobStub(useXoKubernetesClusterCreateJob)
const { run } = createJob

mockOverlay()

const PAYLOAD: KubernetesClusterCreatePayload = {
  name: 'prod-cluster',
  control_plane_ip: '10.0.0.1',
  control_plane_replicas: 1,
  worker_replicas: 1,
  kubernetes_version: '1.33.1',
  vm_name_prefix: 'prod',
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountCreateClusterDrawer() {
  return mountComposable(() => useCreateKubernetesClusterDrawer()).wrapper.vm
}

function getJobPayload() {
  return (createJob.use.mock.calls[0] as [Ref<KubernetesClusterCreatePayload | undefined>])[0]
}

describe('isCreateClusterRestricted', () => {
  it('is not set for an admin', () => {
    expect(mountCreateClusterDrawer().isCreateClusterRestricted).toBe(false)
  })

  it('is set for a user without any privilege to create a cluster', () => {
    currentUserMock.logInUser()

    expect(mountCreateClusterDrawer().isCreateClusterRestricted).toBe(true)
  })

  it('is not set for a user allowed to create some clusters only', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'kubernetes-cluster', action: 'create', selector: 'name:prod-cluster' }),
    ])

    expect(mountCreateClusterDrawer().isCreateClusterRestricted).toBe(false)
  })
})

describe('onConfirm', () => {
  it('runs the job with the confirmed payload, created by the current user', async () => {
    run.mockImplementation(async () => {
      expect(getJobPayload().value).toEqual({ ...PAYLOAD, created_by_xo_user_id: 'user-1' })
    })
    mountCreateClusterDrawer()

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    run.mockRejectedValue(new Error('Job failed'))
    mountCreateClusterDrawer()

    expect(await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)).toBe(KEEP_OVERLAY_OPEN)
  })
})
