import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoV2vStartJob } from '@/modules/v2v/jobs/xo-v2v-start.job.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { createPool } from '@/test/create-pool.ts'
import {
  createV2vStartPayload,
  getV2vStartEndpoint,
  stubV2vStartAccepted,
  stubV2vStartProblems,
  V2V_START_TASK_ID,
} from '@/test/create-v2v-launch.ts'
import { hasRequested } from '@/test/fetch-requests.ts'
import { itCannotRun, itCanRun } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { V2V_PLATFORM, type XoV2vStartPayload } from '@vates/types'

const POOL = createPool()

const PAYLOAD = createV2vStartPayload()

function mountStartJob(pool?: FrontXoPool, payload?: XoV2vStartPayload, platform: V2V_PLATFORM = V2V_PLATFORM.VMWARE) {
  return mountComposableWithI18n(() => useXoV2vStartJob(pool, payload, platform))
}

describe('run', () => {
  it('posts the payload to the import route of the pool and resolves the task id', async () => {
    const fetchMock = stubV2vStartAccepted()

    await expect(mountStartJob(POOL, PAYLOAD).run()).resolves.toBe(V2V_START_TASK_ID)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(hasRequested('POST', getV2vStartEndpoint(POOL.id), PAYLOAD)).toBe(true)
  })

  it('posts the payload to the Hyper-V import route of the pool for a Hyper-V source', async () => {
    stubV2vStartAccepted()

    await expect(mountStartJob(POOL, PAYLOAD, V2V_PLATFORM.HYPERV).run()).resolves.toBe(V2V_START_TASK_ID)
    expect(hasRequested('POST', `pools/${POOL.id}/actions/import_vms_from_hyperv`, PAYLOAD)).toBe(true)
  })

  it('rejects with the API error the server answered', async () => {
    stubV2vStartProblems([])

    await expect(mountStartJob(POOL, PAYLOAD).run()).rejects.toBeInstanceOf(ApiError)
  })
})

describe('errorMessage', () => {
  it('reports a launch in progress', () => {
    const job = mountStartJob(POOL, PAYLOAD)

    expectJobRunning(job, job.t('job:v2v-start:in-progress'))
  })

  itCannotRun(
    [
      { case: 'a missing pool', pool: undefined, payload: PAYLOAD, key: 'job:arg:pool-id-required' },
      { case: 'a missing payload', pool: POOL, payload: undefined, key: 'job:arg:missing-payload' },
      { case: 'a payload without VMs', pool: POOL, payload: { ...PAYLOAD, vms: [] }, key: 'job:v2v-start:missing-vm' },
    ].map(({ case: name, pool, payload, key }) => ({
      name: `reports ${name}`,
      mountJob: () => mountStartJob(pool, payload),
      errorMessage: (job: ReturnType<typeof mountStartJob>) => job.t(key),
    }))
  )

  itCannotRun([
    {
      name: 'reports a source whose platform is unknown',
      mountJob: () => mountComposableWithI18n(() => useXoV2vStartJob(POOL, PAYLOAD, undefined)),
      errorMessage: job => job.t('job:arg:missing-payload'),
    },
  ])

  itCanRun([{ name: 'can run with a pool and a payload of one VM', mountJob: () => mountStartJob(POOL, PAYLOAD) }])
})
