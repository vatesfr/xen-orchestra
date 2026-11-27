import {
  type NewPrivateNetworkPayload,
  useXoPrivateNetworkCreateJob,
} from '@/modules/network/jobs/xo-private-network-create.job.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { hasRequested } from '@/test/fetch-requests.ts'
import { itCanRun, itCannotRun, itReportsRunning } from '@/test/job-cases.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { stubFetchResponse } from '@/test/stub-fetch-response.ts'
import { TUNNEL_PROTOCOL, type XoNetwork } from '@vates/types'

const { monitorTask } = taskUtilsMock

mockXoTaskUtils()

const TASK_ID = 'task-1'

const NETWORK_IDS = ['network-1', 'network-2'] as XoNetwork['id'][]

beforeEach(() => {
  taskUtilsMock.reset()
})

function createPayload(overrides: Partial<NewPrivateNetworkPayload> = {}): NewPrivateNetworkPayload {
  return {
    poolIds: [createPool().id, OTHER_POOL_ID],
    pifIds: ['pif-1', 'pif-2'] as FrontXoPif['id'][],
    name: 'Private network',
    description: '',
    encapsulation: TUNNEL_PROTOCOL.GRE,
    encrypted: false,
    ...overrides,
  }
}

function mountCreateJob(payloads: NewPrivateNetworkPayload[]) {
  return mountComposableWithI18n(() => useXoPrivateNetworkCreateJob(() => payloads))
}

describe('run', () => {
  it('posts the private network to the SDN controller route', async () => {
    stubFetchResponse(202, { taskId: TASK_ID })
    monitorTask.mockResolvedValue({ networkIds: NETWORK_IDS })
    const payload = createPayload()

    await mountCreateJob([payload]).run()

    expect(hasRequested('POST', 'plugins/sdn-controller/pools/actions/create_private_network', payload)).toBe(true)
  })

  it('resolves the ids of the networks created by the task, one per pool', async () => {
    stubFetchResponse(202, { taskId: TASK_ID })
    monitorTask.mockImplementation(async taskId => (taskId === TASK_ID ? { networkIds: NETWORK_IDS } : undefined))

    expect(await mountCreateJob([createPayload()]).run()).toEqual([{ status: 'fulfilled', value: NETWORK_IDS }])
  })

  it('rejects the creation when the task fails', async () => {
    const error = new Error('XAPI failure')
    stubFetchResponse(202, { taskId: TASK_ID })
    monitorTask.mockRejectedValue(error)

    expect(await mountCreateJob([createPayload()]).run()).toEqual([{ status: 'rejected', reason: error }])
  })
})

describe('errorMessage', () => {
  itCanRun([{ name: 'can run with a complete payload', mountJob: () => mountCreateJob([createPayload()]) }])

  itReportsRunning([
    {
      name: 'reports a creation in progress',
      mountJob: () => mountCreateJob([createPayload()]),
      errorMessage: job => job.t('job:create:in-progress'),
    },
  ])

  itCannotRun([
    {
      name: 'reports a missing payload',
      mountJob: () => mountCreateJob([]),
      errorMessage: job => job.t('job:arg:missing-payload'),
    },
    {
      name: 'reports a payload without pool',
      mountJob: () => mountCreateJob([createPayload({ poolIds: [], pifIds: [] })]),
      errorMessage: job => job.t('job:arg:pool-id-required'),
    },
    {
      name: 'reports a pool without PIF',
      mountJob: () => mountCreateJob([createPayload({ pifIds: ['pif-1'] as FrontXoPif['id'][] })]),
      errorMessage: job => job.t('job:arg:pif-per-pool-required'),
    },
    {
      name: 'reports a missing name',
      mountJob: () => mountCreateJob([createPayload({ name: '' })]),
      errorMessage: job => job.t('job:arg:name-required'),
    },
    {
      name: 'reports a missing encapsulation',
      mountJob: () => mountCreateJob([createPayload({ encapsulation: undefined })]),
      errorMessage: job => job.t('job:arg:encapsulation-required'),
    },
  ])
})
