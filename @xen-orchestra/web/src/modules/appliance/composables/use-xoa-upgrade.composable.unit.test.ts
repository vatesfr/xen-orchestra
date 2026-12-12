import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaVm } from '@/modules/appliance/composables/use-xoa-vm.composable.ts'
import { useXoaSnapshotJob } from '@/modules/appliance/jobs/xoa-snapshot.job.ts'
import { useXoaUpgradeJob } from '@/modules/appliance/jobs/xoa-upgrade.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { type FrontXoTask, useXoTaskCollection } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTask } from '@/test/create-task.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref, toValue } from 'vue'

const UPGRADE_TASK_NAME = 'REST API: upgrade XO appliance'

const snapshotJob = createJobStub(useXoaSnapshotJob)

const upgradeJob = createJobStub(useXoaUpgradeJob)

const taskCollection = mockedExport(useXoTaskCollection)

const sortedTasks = ref<FrontXoTask[]>([])

const xoaVmComposable = mockedExport(useXoaVm)

const XOA_VM = createVm({ id: 'xoa-vm' as FrontXoVm['id'] })

const xoaVm = ref<FrontXoVm | undefined>(XOA_VM)

const packagesResource = mockedExport(useXoaPackages)

const checkUpdates = vi.fn()

beforeEach(() => {
  snapshotJob.reset()
  upgradeJob.reset()

  sortedTasks.value = []
  taskCollection.mockReturnValue({ sortedTasks })

  xoaVmComposable.mockReturnValue({ xoaVm })

  checkUpdates.mockReset()
  packagesResource.mockReturnValue({ checkUpdates })
})

function mountXoaUpgrade() {
  return mountComposable(() => useXoaUpgrade()).wrapper.vm
}

function getLastRunOptions(job: typeof snapshotJob) {
  const [options] = job.run.mock.lastCall as [{ detached: true; onSuccess: () => void }]

  return options
}

function createUpgradeTask(overrides: Partial<FrontXoTask> = {}) {
  return createTask({ start: 1_000, properties: { name: UPGRADE_TASK_NAME }, ...overrides })
}

describe('upgrade', () => {
  it('follows the snapshot job of the XOA VM', () => {
    mountXoaUpgrade()

    expect(toValue(snapshotJob.use.mock.calls[0][0])).toEqual(XOA_VM)
  })

  it('is undefined when nothing is being installed', () => {
    expect(mountXoaUpgrade().upgrade).toBeUndefined()
  })

  it('is in the snapshot phase while the snapshot is running', () => {
    snapshotJob.setState({ isRunning: true })

    expect(mountXoaUpgrade().upgrade).toEqual({ phase: 'snapshot' })
  })

  it('is in the upgrade phase, without start, while the upgrade request is running', () => {
    upgradeJob.setState({ isRunning: true })

    expect(mountXoaUpgrade().upgrade).toEqual({ phase: 'upgrade' })
  })

  it('is in the upgrade phase from the start of the pending upgrade task', () => {
    sortedTasks.value = [createTask({ id: 'other' as FrontXoTask['id'] }), createUpgradeTask()]

    expect(mountXoaUpgrade().upgrade).toEqual({ phase: 'upgrade', start: 1_000 })
  })

  it('follows the upgrade task over the running jobs', () => {
    snapshotJob.setState({ isRunning: true })
    sortedTasks.value = [createUpgradeTask()]

    expect(mountXoaUpgrade().upgrade).toEqual({ phase: 'upgrade', start: 1_000 })
  })

  it('ignores an upgrade task which is no longer pending', () => {
    sortedTasks.value = [createUpgradeTask({ status: 'success' })]

    expect(mountXoaUpgrade().upgrade).toBeUndefined()
  })

  it('ignores a pending task of another action', () => {
    sortedTasks.value = [createTask({ properties: { name: 'REST API: snapshot VM' } })]

    expect(mountXoaUpgrade().upgrade).toBeUndefined()
  })
})

describe('isUpgrading', () => {
  it('is false when nothing is being installed', () => {
    expect(mountXoaUpgrade().isUpgrading).toBe(false)
  })

  it('is true while an update is being installed', () => {
    snapshotJob.setState({ isRunning: true })

    expect(mountXoaUpgrade().isUpgrading).toBe(true)
  })
})

describe('upgradeInProgressMessage', () => {
  it('is undefined when nothing is being installed', () => {
    expect(mountXoaUpgrade().upgradeInProgressMessage).toBeUndefined()
  })

  it('tells that an update is being installed', () => {
    upgradeJob.setState({ isRunning: true })

    expect(mountXoaUpgrade().upgradeInProgressMessage).toBe(t('job:xoa-upgrade:in-progress'))
  })
})

describe('snapshotErrorMessage', () => {
  it('tells why the snapshot cannot be taken', () => {
    snapshotJob.setState({ canRun: false, errorMessage: 'The XOA VM is unknown' })

    expect(mountXoaUpgrade().snapshotErrorMessage).toBe('The XOA VM is unknown')
  })
})

describe('startUpgrade', () => {
  it('runs the detached upgrade without snapshot when none is asked', () => {
    mountXoaUpgrade().startUpgrade({ snapshot: false })

    expect(snapshotJob.run).not.toHaveBeenCalled()
    expect(upgradeJob.run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
  })

  it('takes a detached snapshot, and runs the upgrade only once it succeeded', () => {
    mountXoaUpgrade().startUpgrade({ snapshot: true })

    expect(snapshotJob.run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
    expect(upgradeJob.run).not.toHaveBeenCalled()

    getLastRunOptions(snapshotJob).onSuccess()

    expect(upgradeJob.run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
  })

  it('checks the updates again once the upgrade succeeded', () => {
    mountXoaUpgrade().startUpgrade({ snapshot: false })

    getLastRunOptions(upgradeJob).onSuccess()

    expect(checkUpdates).toHaveBeenCalledOnce()
  })
})
