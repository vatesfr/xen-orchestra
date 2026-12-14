import { useXoaSnapshotJob } from '@/modules/appliance/jobs/xoa-snapshot.job.ts'
import { XOA_UPGRADE_SNAPSHOT_NAME } from '@/modules/appliance/utils/xoa-upgrade-snapshot.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { VM_OPERATIONS } from '@vates/types'

const XOA_VM = createVm({ id: 'xoa-vm' as FrontXoVm['id'] })

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(post)
})

function mountSnapshotJob(xoaVm: FrontXoVm | undefined) {
  return mountComposable(() => useXoaSnapshotJob(xoaVm)).wrapper.vm
}

describe('run', () => {
  it('snapshots the XOA VM with the upgrade snapshot name and waits for the task', async () => {
    await mountSnapshotJob(XOA_VM).run()

    expect(post).toHaveBeenCalledWith(`vms/${XOA_VM.id}/actions/snapshot`, { name_label: XOA_UPGRADE_SNAPSHOT_NAME })
    expect(monitorTask).toHaveBeenCalledWith(`task-of-vms/${XOA_VM.id}/actions/snapshot`)
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: post,
    errorMessage: 'snapshot not started',
    run: () => mountSnapshotJob(XOA_VM).run(),
    expectAfter: () => expect(monitorTask).not.toHaveBeenCalled(),
  })

  itRejectsWithRequestError('fails when the snapshot task fails', {
    request: monitorTask,
    errorMessage: 'snapshot failed',
    run: () => mountSnapshotJob(XOA_VM).run(),
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run when no snapshot is running', mountJob: () => mountSnapshotJob(XOA_VM) }])

  itCannotRun([
    {
      name: 'cannot run when the XOA VM is unknown',
      mountJob: () => mountSnapshotJob(undefined),
      errorMessage: t('job:xoa-snapshot:missing-vm'),
    },
  ])

  it('cannot run while the snapshot is running', () => {
    post.mockReturnValue(new Promise(() => {}))
    const job = mountSnapshotJob(XOA_VM)

    expectJobRunning(job, t('job:xoa-snapshot:in-progress'))
  })

  it('cannot run while the XOA VM is being snapshotted elsewhere', () => {
    const job = mountSnapshotJob(createVm({ current_operations: { 'op-1': VM_OPERATIONS.SNAPSHOT } }))

    expect(job.canRun).toBe(false)
    expect(job.isRunning).toBe(true)
    expect(job.errorMessage).toBe(t('job:xoa-snapshot:in-progress'))
  })
})
