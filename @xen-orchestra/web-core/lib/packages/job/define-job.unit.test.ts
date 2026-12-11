import { defineJob, defineJobArg, JobError, JobRestrictedError, JobRunningError } from '@core/packages/job'
import { mountComposable } from '@core-test/mount-composable.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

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

function mountJob(blocker: MaybeRefOrGetter<JobBlocker>) {
  return mountComposable(() => useBlockableJob(blocker)).wrapper.vm
}

describe('isRestricted', () => {
  it('is set when the validation throws a restricted error', () => {
    expect(mountJob('restricted').isRestricted).toBe(true)
  })

  it('is not set when the job can run', () => {
    expect(mountJob('none').isRestricted).toBe(false)
  })

  it.each(['invalid', 'running'] as const)('is not set when the job is %s', blocker => {
    expect(mountJob(blocker).isRestricted).toBe(false)
  })

  it('follows the arguments of the job', () => {
    const blocker = ref<JobBlocker>('restricted')
    const job = mountJob(blocker)

    blocker.value = 'none'

    expect(job.isRestricted).toBe(false)
  })
})

describe('canRun', () => {
  it('is not set for a restricted job', () => {
    expect(mountJob('restricted').canRun).toBe(false)
  })
})

describe('run', () => {
  it('rejects with the restricted error instead of running a restricted job', async () => {
    const job = mountJob('restricted')

    await expect(job.run()).rejects.toBeInstanceOf(JobRestrictedError)
  })
})
