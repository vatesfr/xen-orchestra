import { useXoaUpgradeJob } from '@/modules/appliance/jobs/xoa-upgrade.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const UPGRADE_URL = 'plugins/xoa/updates/actions/upgrade'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const packagesResource = mockedExport(useXoaPackages)

const checkUpdates = vi.fn()

const hasUpdates = ref(true)

const isUpdaterOutdated = ref(false)

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(post)

  hasUpdates.value = true
  isUpdaterOutdated.value = false

  checkUpdates.mockReset()
  packagesResource.mockReturnValue({ checkUpdates, hasUpdates, isUpdaterOutdated })
})

function mountUpgradeJob() {
  return mountComposable(() => useXoaUpgradeJob()).wrapper.vm
}

// The answer of an update check once xoa-updater has restarted
function answerChecksWithUpgradedUpdater({ hasUpdatesLeft }: { hasUpdatesLeft: boolean }) {
  checkUpdates.mockImplementation(async () => {
    isUpdaterOutdated.value = false
    hasUpdates.value = hasUpdatesLeft
  })
}

describe('run', () => {
  it('installs the update and waits for the task', async () => {
    await mountUpgradeJob().run()

    expect(post).toHaveBeenCalledWith(UPGRADE_URL)
    expect(monitorTask).toHaveBeenCalledWith(`task-of-${UPGRADE_URL}`)
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: post,
    errorMessage: 'upgrade not started',
    run: () => mountUpgradeJob().run(),
    expectAfter: () => expect(monitorTask).not.toHaveBeenCalled(),
  })

  itRejectsWithRequestError('fails when the upgrade task fails', {
    request: monitorTask,
    errorMessage: 'upgrade failed',
    run: () => mountUpgradeJob().run(),
    expectAfter: () => expect(checkUpdates).not.toHaveBeenCalled(),
  })
})

describe('run, when xoa-updater has to upgrade itself first', () => {
  beforeEach(() => {
    vi.useFakeTimers()

    isUpdaterOutdated.value = true
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // the task fails when xoa-updater stops after upgrading itself
  function failFirstUpgrade() {
    monitorTask.mockRejectedValueOnce(new Error('xoa-updater upgraded itself'))
  }

  it('does not wait for xoa-updater when the upgrade succeeds', async () => {
    await mountUpgradeJob().run()

    expect(post).toHaveBeenCalledOnce()
    expect(checkUpdates).not.toHaveBeenCalled()
  })

  itRejectsWithRequestError('does not wait for xoa-updater when the upgrade is not started', {
    request: post,
    errorMessage: 'upgrade not started',
    run: () => mountUpgradeJob().run(),
    expectAfter: () => expect(checkUpdates).not.toHaveBeenCalled(),
  })

  it('upgrades XOA once xoa-updater has restarted', async () => {
    failFirstUpgrade()
    // xoa-updater is still restarting during the first check
    checkUpdates.mockImplementationOnce(async () => {})
    answerChecksWithUpgradedUpdater({ hasUpdatesLeft: true })

    const promise = mountUpgradeJob().run()
    await vi.runAllTimersAsync()
    await promise

    expect(checkUpdates).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenCalledTimes(2)
    expect(monitorTask).toHaveBeenCalledTimes(2)
  })

  it('does not upgrade again when only xoa-updater had to be upgraded', async () => {
    failFirstUpgrade()
    answerChecksWithUpgradedUpdater({ hasUpdatesLeft: false })

    const promise = mountUpgradeJob().run()
    await vi.runAllTimersAsync()
    await promise

    expect(checkUpdates).toHaveBeenCalledOnce()
    expect(post).toHaveBeenCalledOnce()
  })

  it('fails with the error of the task when xoa-updater is not upgraded within a minute', async () => {
    monitorTask.mockRejectedValueOnce(new Error('upgrade failed'))
    checkUpdates.mockResolvedValue(undefined)
    const start = Date.now()

    const promise = mountUpgradeJob().run()
    const assertion = expect(promise).rejects.toThrow('upgrade failed')
    await vi.runAllTimersAsync()
    await assertion

    expect(Date.now() - start).toBe(60_000)
    expect(post).toHaveBeenCalledOnce()
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run when no upgrade is running', mountJob: () => mountUpgradeJob() }])

  it('cannot run while the upgrade is running', () => {
    post.mockReturnValue(new Promise(() => {}))
    const job = mountUpgradeJob()

    expectJobRunning(job, t('job:xoa-upgrade:in-progress'))
  })
})
