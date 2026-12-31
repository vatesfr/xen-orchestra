import { useXoPifForgetJob } from '@/modules/pif/jobs/xo-pif-forget.job.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itCanRun, itMonitorsTaskPerTarget } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const PIF = createPif()

const SECOND_PIF = createPif({ id: 'pif-456' as FrontXoPif['id'], device: 'eth1' })

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(post)
})

function mountForgetJob(pifs: FrontXoPif[]) {
  return mountComposable(() => useXoPifForgetJob(() => pifs)).wrapper.vm
}

describe('validate', () => {
  itCanRun([
    {
      name: 'can run for physical PIFs that are not the management interface',
      mountJob: () => mountForgetJob([PIF, SECOND_PIF]),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without PIF',
      mountJob: () => mountForgetJob([]),
      errorMessage: t('job:pif-forget:missing-pif'),
    },
    {
      name: 'cannot run when a PIF is not physical',
      mountJob: () => mountForgetJob([PIF, createPif({ id: 'pif-vlan' as FrontXoPif['id'], physical: false })]),
      errorMessage: t('job:pif-forget:not-physical'),
    },
    {
      name: 'cannot run when a PIF is the management interface',
      mountJob: () => mountForgetJob([PIF, createPif({ id: 'pif-mgmt' as FrontXoPif['id'], management: true })]),
      errorMessage: t('job:pif-forget:is-management-interface'),
    },
  ])

  it('cannot run while PIFs are being forgotten', () => {
    monitorTask.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountForgetJob([PIF]), t('job:pif-forget:in-progress'))
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to forget PIFs', () => {
    currentUserMock.logInUser()

    const job = mountForgetJob([PIF])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to forget PIFs', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'pif', action: 'forget' })])

    const job = mountForgetJob([PIF])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })
})

describe('run', () => {
  itMonitorsTaskPerTarget({
    name: 'forgets every PIF and waits for each task',
    post,
    targets: [PIF, SECOND_PIF],
    collection: 'pifs',
    action: 'forget',
    subject: 'PIF',
    errorMessage: 'Host unreachable',
    run: () => mountForgetJob([PIF, SECOND_PIF]).run(),
  })
})
