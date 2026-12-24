import { useXoPifMoveManagementJob } from '@/modules/pif/jobs/xo-pif-move-management.job.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createHost } from '@/test/create-host.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { HOST_POWER_STATE, IP_CONFIGURATION_MODE } from '@vates/types'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

mockXoCollections('host', 'network', 'pif')

const TARGET_PIF = createPif({ mode: IP_CONFIGURATION_MODE.NONE })

const CURRENT_MANAGEMENT_PIF = createPif({
  mode: IP_CONFIGURATION_MODE.STATIC,
  management: true,
  id: 'pif-124' as FrontXoPif['id'],
})

const MANAGEMENT_MTU = 1500

const JUMBO_FRAMES_MTU = 9000

const REQUIRED_PIF_ACTIONS = [
  'update:dns',
  'update:gateway',
  'update:ip',
  'update:management',
  'update:mode',
  'update:netmask',
] as const

const INVALID_MTU_MESSAGE = t('job:pif-move-management:invalid-mtu', { mtu: MANAGEMENT_MTU })

beforeEach(() => {
  taskUtilsMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.hosts.value = [createHost({ id: TARGET_PIF.$host })]
  xoCollectionsMock.pifs.value = [TARGET_PIF, CURRENT_MANAGEMENT_PIF]
  setNetworkMtu(MANAGEMENT_MTU)

  answerPostsWithTask(post)
})

function mountMoveManagementJob(pif: FrontXoPif) {
  return mountComposable(() => useXoPifMoveManagementJob(() => pif)).wrapper.vm
}

function setNetworkMtu(mtu: number) {
  xoCollectionsMock.networks.value = [createNetwork({ id: TARGET_PIF.$network, MTU: mtu })]
}

describe('validate', () => {
  itCanRun([
    {
      name: 'can run for a PIF without IP when the current management PIF is STATIC',
      mountJob: () => mountMoveManagementJob(TARGET_PIF),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run when the host of the PIF is halted',
      mountJob: () => {
        xoCollectionsMock.hosts.value = [createHost({ id: TARGET_PIF.$host, power_state: HOST_POWER_STATE.HALTED })]

        return mountMoveManagementJob(TARGET_PIF)
      },
      errorMessage: t('job:pif-move-management:bad-power-state'),
    },
    {
      name: 'cannot run when the host of the PIF is not in the collection',
      mountJob: () => {
        xoCollectionsMock.hosts.value = []

        return mountMoveManagementJob(TARGET_PIF)
      },
      errorMessage: t('job:pif-move-management:bad-power-state'),
    },
    {
      name: 'cannot run for the current management PIF',
      mountJob: () => mountMoveManagementJob(createPif({ management: true })),
      errorMessage: t('job:pif-move-management:current-pif'),
    },
    {
      name: 'cannot run when the network of the PIF has an MTU other than 1500',
      mountJob: () => {
        setNetworkMtu(JUMBO_FRAMES_MTU)

        return mountMoveManagementJob(TARGET_PIF)
      },
      errorMessage: INVALID_MTU_MESSAGE,
    },
    {
      name: 'cannot run when the network of the PIF is not in the collection',
      mountJob: () => {
        xoCollectionsMock.networks.value = []

        return mountMoveManagementJob(TARGET_PIF)
      },
      errorMessage: INVALID_MTU_MESSAGE,
    },
    {
      name: 'reports the MTU of the network before the IP of the target PIF',
      mountJob: () => {
        setNetworkMtu(JUMBO_FRAMES_MTU)

        return mountMoveManagementJob(createPif({ mode: IP_CONFIGURATION_MODE.STATIC }))
      },
      errorMessage: INVALID_MTU_MESSAGE,
    },
    {
      name: 'cannot run when the target PIF already has an IP',
      mountJob: () => mountMoveManagementJob(createPif({ mode: IP_CONFIGURATION_MODE.STATIC })),
      errorMessage: t('job:pif-move-management:already-has-an-ip'),
    },
    {
      name: 'cannot run when the target PIF is disconnected',
      mountJob: () => mountMoveManagementJob(createPif({ attached: false })),
      errorMessage: t('job:pif-move-management:pif-disconnected'),
    },
    {
      name: 'cannot run when the current management PIF IP mode is DHCP',
      mountJob: () => {
        xoCollectionsMock.pifs.value = [TARGET_PIF, { ...CURRENT_MANAGEMENT_PIF, mode: IP_CONFIGURATION_MODE.DHCP }]

        return mountMoveManagementJob(TARGET_PIF)
      },
      errorMessage: t('job:pif-move-management:management-pif-not-static'),
    },
    {
      name: 'cannot run when the host has no management PIF',
      mountJob: () => {
        xoCollectionsMock.pifs.value = [TARGET_PIF, { ...CURRENT_MANAGEMENT_PIF, management: false }]

        return mountMoveManagementJob(TARGET_PIF)
      },
      errorMessage: t('job:pif-move-management:missing-management-pif'),
    },
  ])

  it('cannot run while the management is being moved', () => {
    monitorTask.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountMoveManagementJob(TARGET_PIF), t('job:pif-move-management:in-progress'))
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to move the management interface', () => {
    currentUserMock.setAdmin(false)

    const job = mountMoveManagementJob(TARGET_PIF)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to move the management interface', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = REQUIRED_PIF_ACTIONS.map(action => createPrivilege({ resource: 'pif', action }))

    const job = mountMoveManagementJob(TARGET_PIF)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set even for a PIF that cannot become the management interface', () => {
    currentUserMock.setAdmin(false)

    const job = mountMoveManagementJob(CURRENT_MANAGEMENT_PIF)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})

describe('run', () => {
  it('posts the PIF to the move management action of its host and waits for the task', async () => {
    await mountMoveManagementJob(TARGET_PIF).run()

    const url = `hosts/${TARGET_PIF.$host}/actions/move_management_ip`

    expect(post).toHaveBeenCalledWith(url, { pifId: TARGET_PIF.id })
    expect(monitorTask).toHaveBeenCalledWith(`task-of-${url}`)
  })

  itRejectsWithRequestError('rejects when the task fails', {
    request: monitorTask,
    errorMessage: 'PIF_HAS_NO_NETWORK_CONFIGURATION()',
    run: () => mountMoveManagementJob(TARGET_PIF).run(),
  })
})
