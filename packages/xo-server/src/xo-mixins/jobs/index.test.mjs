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

const flush = async () => {
  for (let i = 0; i < 20; ++i) {
    await tick()
  }
}

// a Jobs instance whose job `job` was running when XO stopped, with the resumer `resumer`
function setupRestart(resumer) {
  const app = new EventEmitter()
  app.hooks = new EventEmitter()
  app.createApiConnection = () => ({ close() {}, set() {} })

  const jobs = new Jobs(app)
  const logged = []
  jobs._logger = {
    notice: async (message, data) => {
      logged.push(data)
      return 'new-run'
    },
    error: async (message, data) => {
      logged.push(data)
    },
  }
  const updates = []
  jobs.updateJob = async update => {
    updates.push(update)
  }
  // `key` is set so that runJob() does not look for a backup log
  jobs._jobs = { get: async () => [{ id: 'job', key: 'test', runId: 'run-1', type: 'test', userId: 'user' }] }
  if (resumer !== undefined) {
    jobs.registerJobRunResumer('test', resumer)
  }
  jobs.registerJobExecutor('test', async () => {
    throw new Error('the job must not run again')
  })

  const terminated = []
  app.on('job:terminated', runJobId => terminated.push(runJobId))

  app.emit('plugins:registered')

  return { jobs, logged, terminated, updates }
}

describe('Jobs after a restart', () => {
  it('follows again a run which goes on, in the same log, and reports its end', async () => {
    let release
    const released = new Promise(resolve => (release = resolve))
    let received
    const { jobs, logged, terminated } = setupRestart(async ({ job, runJobId }) =>
      job.id === 'job' && runJobId === 'run-1'
        ? async params => {
            received = params
            await released
          }
        : undefined
    )
    await flush()

    assert.equal(received.runJobId, 'run-1')
    assert.equal(received.job.id, 'job')
    assert.equal(jobs.runningJobs.job, 'run-1')
    assert.deepEqual(terminated, [])
    // the run keeps the log started before the restart
    assert.deepEqual(
      logged.filter(data => data.event === 'job.start'),
      []
    )

    release()
    await flush()

    assert.deepEqual(terminated, ['run-1'])
    assert.deepEqual(
      logged.filter(data => data.event === 'job.end'),
      [{ event: 'job.end', runJobId: 'run-1' }]
    )
    assert.equal(jobs.runningJobs.job, undefined)
  })

  it('cancelJobRun() aborts the signal of a run followed again', async () => {
    let received
    const { jobs } = setupRestart(async () => async params => {
      received = params
      await new Promise(resolve => params.signal.addEventListener('abort', resolve))
    })
    await flush()

    jobs.cancelJobRun('run-1')
    assert.equal(received.signal.aborted, true)
    await flush()
    assert.equal(jobs.runningJobs.job, undefined)
  })

  it('reports as interrupted a run which does not go on', async () => {
    const { jobs, logged, terminated, updates } = setupRestart(async () => undefined)
    await flush()

    assert.deepEqual(terminated, ['run-1'])
    assert.deepEqual(updates, [{ id: 'job', runId: null }])
    assert.deepEqual(logged, [])
    assert.equal(jobs.runningJobs.job, undefined)
  })

  it('reports as interrupted a run which cannot be checked', async () => {
    const { terminated, updates } = setupRestart(async () => {
      throw new Error('proxy unreachable')
    })
    await flush()

    assert.deepEqual(terminated, ['run-1'])
    assert.deepEqual(updates, [{ id: 'job', runId: null }])
  })

  it('reports as interrupted a run of a type of jobs which cannot be followed again', async () => {
    const { terminated } = setupRestart()
    await flush()

    assert.deepEqual(terminated, ['run-1'])
  })
})
