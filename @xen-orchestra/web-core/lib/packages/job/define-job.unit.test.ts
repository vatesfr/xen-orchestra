import { type DefineJobOptions, defineJob } from '@core/packages/job/define-job.ts'
import { isUnloadPrevented } from '@core-test/is-unload-prevented.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'

type PendingRun = { resolve: () => void; reject: (error: Error) => void }

const pendingRuns: PendingRun[] = []

afterEach(async () => {
  // Each test gets a new Pinia, but the `beforeunload` listener of a previous store stays on `window`
  pendingRuns.splice(0).forEach(pendingRun => pendingRun.resolve())
  await flushPromises()
})

function mountJob(options?: DefineJobOptions) {
  const useTestJob = defineJob(
    'test',
    [],
    () => ({
      validate: () => {},
      run: () => new Promise<void>((resolve, reject) => pendingRuns.push({ resolve, reject })),
    }),
    options
  )

  return mountComposable(() => useTestJob()).wrapper.vm
}

describe('warnBeforeUnload', () => {
  it('lets the page unload while a job without the option runs', () => {
    void mountJob().run()

    expect(isUnloadPrevented()).toBe(false)
  })

  it('prevents the page from unloading while a job with the option runs', () => {
    void mountJob({ warnBeforeUnload: true }).run()

    expect(isUnloadPrevented()).toBe(true)
  })

  it.each([
    ['succeeded', (pendingRun: PendingRun) => pendingRun.resolve()],
    ['failed', (pendingRun: PendingRun) => pendingRun.reject(new Error('Run failed'))],
  ])('lets the page unload once the run %s', async (_, settle) => {
    mountJob({ warnBeforeUnload: true })
      .run()
      .catch(() => {})

    settle(pendingRuns[0])
    await flushPromises()

    expect(isUnloadPrevented()).toBe(false)
  })

  it('keeps preventing the page from unloading while another run with the option lasts', async () => {
    const job = mountJob({ warnBeforeUnload: true })
    void job.run()
    void job.run()

    pendingRuns[0].resolve()
    await flushPromises()

    expect(isUnloadPrevented()).toBe(true)
  })
})
