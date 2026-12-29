import { defineJobArg, JobError, JobRestrictedError, JobRunningError } from '@core/packages/job'
import { type DefineJobOptions, defineJob } from '@core/packages/job/define-job.ts'
import { isUnloadPrevented } from '@core-test/is-unload-prevented.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import { type MaybeRefOrGetter, nextTick, ref } from 'vue'

type PendingRun = { resolve: () => void; reject: (error: Error) => void }

function mountJob(options?: DefineJobOptions) {
  const pendingRuns: PendingRun[] = []
  const useTestJob = defineJob(
    'test',
    [],
    () => ({
      validate: () => {},
      run: () => new Promise<void>((resolve, reject) => pendingRuns.push({ resolve, reject })),
    }),
    options
  )

  return { job: mountComposable(() => useTestJob()).wrapper.vm, pendingRuns }
}

describe('warnBeforeUnload', () => {
  it('lets the page unload while a job without the option runs', () => {
    void mountJob().job.run()

    expect(isUnloadPrevented()).toBe(false)
  })

  it('prevents the page from unloading while a job with the option runs', async () => {
    void mountJob({ warnBeforeUnload: true }).job.run()
    await nextTick()

    expect(isUnloadPrevented()).toBe(true)
  })

  it.each([
    ['succeeded', (pendingRun: PendingRun) => pendingRun.resolve()],
    ['failed', (pendingRun: PendingRun) => pendingRun.reject(new Error('Run failed'))],
  ])('lets the page unload once the run %s', async (_, settle) => {
    const { job, pendingRuns } = mountJob({ warnBeforeUnload: true })
    job.run().catch(() => {})

    settle(pendingRuns[0])
    await flushPromises()

    expect(isUnloadPrevented()).toBe(false)
  })

  it('keeps preventing the page from unloading while another run with the option lasts', async () => {
    const { job, pendingRuns } = mountJob({ warnBeforeUnload: true })
    void job.run()
    void job.run()

    pendingRuns[0].resolve()
    await flushPromises()

    expect(isUnloadPrevented()).toBe(true)
  })
})

type JobBlocker = 'none' | 'invalid' | 'running' | 'restricted'

const blockerArg = defineJobArg<JobBlocker>({ identify: false, toArray: false })

const useBlockableJob = defineJob('blockable', [blockerArg], () => ({
  run: () => 'done',
  validate(isRunning, blocker) {
    if (blocker === 'invalid') {
      throw new JobError('Invalid')
    }

    if (isRunning || blocker === 'running') {
      throw new JobRunningError('Running')
    }

    if (blocker === 'restricted') {
      throw new JobRestrictedError('Restricted')
    }
  },
}))

function mountBlockableJob(blocker: MaybeRefOrGetter<JobBlocker>) {
  return mountComposable(() => useBlockableJob(blocker)).wrapper.vm
}

describe('isRestricted', () => {
  it('is set when the validation throws a restricted error', () => {
    expect(mountBlockableJob('restricted').isRestricted).toBe(true)
  })

  it('is not set when the job can run', () => {
    expect(mountBlockableJob('none').isRestricted).toBe(false)
  })

  it.each(['invalid', 'running'] as const)('is not set when the job is %s', blocker => {
    expect(mountBlockableJob(blocker).isRestricted).toBe(false)
  })

  it('follows the arguments of the job', () => {
    const blocker = ref<JobBlocker>('restricted')
    const job = mountBlockableJob(blocker)

    blocker.value = 'none'

    expect(job.isRestricted).toBe(false)
  })
})

describe('canRun', () => {
  it('is not set for a restricted job', () => {
    expect(mountBlockableJob('restricted').canRun).toBe(false)
  })
})

describe('run', () => {
  it('rejects with the restricted error instead of running a restricted job', async () => {
    const job = mountBlockableJob('restricted')

    await expect(job.run()).rejects.toBeInstanceOf(JobRestrictedError)
  })
})

type TestItem = { id: string }

const itemArg = defineJobArg({ identify: (item: TestItem) => item.id, toArray: false })

const useItemJob = defineJob('item', [itemArg], () => ({
  run: () => new Promise<void>(() => {}),
  validate(isRunning, item) {
    if (item === undefined) {
      throw new JobError('Missing item')
    }

    if (isRunning) {
      throw new JobRunningError('Running')
    }
  },
}))

function mountItemJob(item: MaybeRefOrGetter<TestItem | undefined>) {
  return mountComposable(() => useItemJob(item)).wrapper.vm
}

describe('undefined argument', () => {
  it('reports the validation error instead of calling identify', () => {
    expect(mountItemJob(undefined).errorMessage).toBe('Missing item')
  })

  it('is running while a run started with the same undefined argument lasts', async () => {
    const useOptionalItemJob = defineJob('optional-item', [itemArg], () => ({
      run: () => new Promise<void>(() => {}),
      validate(isRunning) {
        if (isRunning) {
          throw new JobRunningError('Running')
        }
      },
    }))

    const job = mountComposable(() => useOptionalItemJob(undefined)).wrapper.vm

    void job.run()
    await nextTick()

    expect(job.isRunning).toBe(true)
  })

  it('is running while a run started with the same undefined primitive argument lasts', async () => {
    const primitiveArg = defineJobArg<string>({ identify: true, toArray: false })

    const usePrimitiveJob = defineJob('primitive', [primitiveArg], () => ({
      run: () => new Promise<void>(() => {}),
      validate(isRunning) {
        if (isRunning) {
          throw new JobRunningError('Running')
        }
      },
    }))

    const job = mountComposable(() => usePrimitiveJob(undefined)).wrapper.vm

    void job.run()
    await nextTick()

    expect(job.isRunning).toBe(true)
  })

  it('identifies the argument once it is defined', async () => {
    const item = ref<TestItem>()
    const job = mountItemJob(item)

    item.value = { id: 'item-1' }
    void job.run()
    await nextTick()

    expect(job.isRunning).toBe(true)
  })
})
