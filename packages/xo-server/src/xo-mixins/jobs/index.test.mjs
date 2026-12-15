import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

import Jobs from './index.mjs'

const { describe, it } = test

// a Jobs instance with a fake app and logger, and an executor that waits until it is released
function setup() {
  const app = new EventEmitter()
  app.hooks = new EventEmitter()
  app.createApiConnection = () => ({ close() {}, set() {} })

  const jobs = new Jobs(app)
  let nextRunId = 0
  jobs._logger = {
    notice: async () => String(++nextRunId),
    error: async () => {},
  }
  jobs.updateJob = async () => {}

  let release
  const released = new Promise(resolve => (release = resolve))
  let received
  jobs.registerJobExecutor('test', async params => {
    received = params
    await released
    params.signal.throwIfAborted()
  })

  // `key` is set so that runJob() does not look for a backup log
  const job = { id: 'job', key: 'test', type: 'test', userId: 'user' }
  const run = jobs.runJob(job)
  run.catch(() => {})

  return {
    getParams: () => received,
    jobs,
    release,
    run,
  }
}

const tick = () => new Promise(resolve => setImmediate(resolve))

describe('Jobs', () => {
  it('passes a signal that is not aborted to the executor, and no cancelToken', async () => {
    const { getParams, release, run } = setup()
    await tick()

    const params = getParams()
    assert.ok(params.signal instanceof AbortSignal)
    assert.equal(params.signal.aborted, false)
    assert.equal('cancelToken' in params, false)

    release()
    await run
  })

  it('cancelJobRun() aborts the signal of the run', async () => {
    const { getParams, jobs, release, run } = setup()
    await tick()

    const { runJobId, signal } = getParams()
    jobs.cancelJobRun(runJobId)
    assert.equal(signal.aborted, true)

    release()
    await assert.rejects(run, { name: 'AbortError' })
  })

  it('cancelJobRun() with an unknown run id does nothing', async () => {
    const { getParams, jobs, release, run } = setup()
    await tick()

    assert.equal(jobs.cancelJobRun('unknown'), undefined)
    assert.equal(getParams().signal.aborted, false)

    release()
    await run
  })

  it('cancelJobRun() does not abort the signal of a run that has ended', async () => {
    const { getParams, jobs, release, run } = setup()
    await tick()
    const { runJobId, signal } = getParams()

    release()
    await run
    jobs.cancelJobRun(runJobId)
    assert.equal(signal.aborted, false)
  })
})

// a sequence job, as created by xo-web
const makeSequence = (values = { schedules: ['schedule-1', 'schedule-2'] }) => ({
  id: 'sequence',
  key: 'genericTask',
  method: 'schedule.runSequence',
  paramsVector: { type: 'crossProduct', items: [{ type: 'set', values: [values] }] },
  type: 'call',
  userId: 'user',
})

// a Jobs instance whose executors wait until their run is released
function setupConcurrency() {
  const app = new EventEmitter()
  app.hooks = new EventEmitter()
  app.createApiConnection = () => ({ close() {}, set() {} })

  const jobs = new Jobs(app)
  let nextRunId = 0
  jobs._logger = {
    notice: async () => String(++nextRunId),
    error: async () => {},
  }
  const updates = []
  jobs.updateJob = async ({ id, runId }) => {
    updates.push({ id, runId })
  }

  const releases = { __proto__: null }
  const executor = async ({ runJobId }) => {
    await new Promise(resolve => (releases[runJobId] = resolve))
  }
  jobs._executors.call = executor
  jobs.registerJobExecutor('test', executor)

  const start = job => {
    const run = jobs.runJob(job)
    run.catch(() => {})
    return run
  }

  return { jobs, releases, start, updates }
}

describe('Jobs#runJob() concurrency', () => {
  it('refuses to run a job that is already running', async () => {
    const { jobs, releases, start } = setupConcurrency()
    const job = { id: 'job', key: 'test', type: 'test', userId: 'user' }

    const first = start(job)
    await tick()
    await assert.rejects(jobs.runJob(job), { message: 'the job (job) is already running' })

    releases['1']()
    await first
    assert.equal('job' in jobs.runningJobs, false)
  })

  it('refuses to run a sequence that is already running by default', async () => {
    const { jobs, releases, start } = setupConcurrency()
    const sequence = makeSequence()

    const first = start(sequence)
    await tick()
    await assert.rejects(jobs.runJob(sequence), { message: 'the job (sequence) is already running' })
    assert.equal(jobs.runningJobs.sequence, '1')

    releases['1']()
    await first
    assert.equal('sequence' in jobs.runningJobs, false)
  })

  it('refuses to run a sequence with allowConcurrentRuns: false that is already running', async () => {
    const { jobs, releases, start } = setupConcurrency()
    const sequence = makeSequence({ allowConcurrentRuns: false, schedules: ['schedule-1'] })

    const first = start(sequence)
    await tick()
    await assert.rejects(jobs.runJob(sequence), { message: 'the job (sequence) is already running' })

    releases['1']()
    await first
  })

  it('runs a sequence with allowConcurrentRuns while its previous run is still running', async () => {
    const { jobs, releases, start, updates } = setupConcurrency()
    const sequence = makeSequence({ allowConcurrentRuns: true, schedules: ['schedule-1', 'schedule-2'] })

    const first = start(sequence)
    await tick()
    const second = start(sequence)
    await tick()
    assert.ok('2' in releases, 'the second run has been started')

    // the job is still tracked with its oldest run
    assert.equal(jobs.runningJobs.sequence, '1')

    // the oldest run ends first: the job is tracked with the other run
    releases['1']()
    await first
    assert.equal(jobs.runningJobs.sequence, '2')

    releases['2']()
    await second
    assert.equal('sequence' in jobs.runningJobs, false)

    assert.deepEqual(updates, [
      { id: 'sequence', runId: '1' },
      { id: 'sequence', runId: '2' },
      { id: 'sequence', runId: null },
    ])
  })

  it('keeps tracking the oldest run of a sequence when a newer run ends first', async () => {
    const { jobs, releases, start, updates } = setupConcurrency()
    const sequence = makeSequence({ allowConcurrentRuns: true, schedules: ['schedule-1'] })

    const first = start(sequence)
    await tick()
    const second = start(sequence)
    await tick()
    const third = start(sequence)
    await tick()

    releases['2']()
    await second
    releases['3']()
    await third
    assert.equal(jobs.runningJobs.sequence, '1')

    releases['1']()
    await first
    assert.equal('sequence' in jobs.runningJobs, false)

    assert.deepEqual(updates, [
      { id: 'sequence', runId: '1' },
      { id: 'sequence', runId: null },
    ])
  })

  it('a failed concurrent run does not untrack the running ones', async () => {
    const { jobs, releases, start } = setupConcurrency()
    const sequence = makeSequence({ allowConcurrentRuns: true, schedules: ['schedule-1'] })

    const first = start(sequence)
    await tick()

    jobs._executors.call = async () => {
      throw new Error('step failed')
    }
    await assert.rejects(jobs.runJob(sequence), { message: 'step failed' })
    assert.equal(jobs.runningJobs.sequence, '1')

    releases['1']()
    await first
    assert.equal('sequence' in jobs.runningJobs, false)
  })
})

describe('Jobs#isJobSequenceAllowingConcurrentRuns()', () => {
  const { jobs } = setupConcurrency()

  it('is true for a sequence with allowConcurrentRuns: true', () => {
    assert.equal(
      jobs.isJobSequenceAllowingConcurrentRuns(makeSequence({ allowConcurrentRuns: true, schedules: [] })),
      true
    )
  })

  it('is false by default, or for other jobs', () => {
    assert.equal(jobs.isJobSequenceAllowingConcurrentRuns(makeSequence()), false)
    assert.equal(jobs.isJobSequenceAllowingConcurrentRuns(makeSequence({ allowConcurrentRuns: 'true' })), false)
    assert.equal(jobs.isJobSequenceAllowingConcurrentRuns({ ...makeSequence(), paramsVector: undefined }), false)
    assert.equal(
      jobs.isJobSequenceAllowingConcurrentRuns({
        ...makeSequence({ allowConcurrentRuns: true }),
        method: 'other.method',
      }),
      false
    )
    assert.equal(
      jobs.isJobSequenceAllowingConcurrentRuns({ id: 'backup', type: 'backup', allowConcurrentRuns: true }),
      false
    )
  })
})
