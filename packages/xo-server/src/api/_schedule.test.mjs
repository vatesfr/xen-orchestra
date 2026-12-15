import assert from 'node:assert/strict'
import test from 'node:test'
import { Task } from '@vates/task'

import { runSequence } from './schedule.mjs'

const { describe, it } = test

// the steps of the tested sequences: schedule-N runs job-N
const STEPS = ['schedule-1', 'schedule-2', 'schedule-3']

function setup({ runningJobIds = [] } = {}) {
  const ran = []
  const warnings = []
  const runningJobs = { __proto__: null }
  for (const id of runningJobIds) {
    runningJobs[id] = 'run-' + id
  }

  const context = {
    getJob: async id => ({ id, name: 'name of ' + id }),
    getSchedule: async id => ({ id, jobId: id.replace('schedule', 'job') }),
    runJob: async job => {
      if (job.id in runningJobs) {
        throw new Error(`the job (${job.id}) is already running`)
      }
      ran.push(job.id)
    },
    runningJobs,
    tasks: {
      create: properties =>
        new Task({
          properties,
          onProgress: event => {
            if (event.type === 'warning') {
              warnings.push({ message: event.message, data: event.data })
            }
          },
        }),
    },
  }

  return { context, ran, warnings }
}

describe('schedule.runSequence()', () => {
  it('runs all the steps in order', async () => {
    const { context, ran, warnings } = setup()
    await runSequence.call(context, { schedules: STEPS })
    assert.deepEqual(ran, ['job-1', 'job-2', 'job-3'])
    assert.deepEqual(warnings, [])
  })

  it('by default, still calls runJob() for a step whose job is already running, and continues', async () => {
    const { context, ran, warnings } = setup({ runningJobIds: ['job-2'] })
    await runSequence.call(context, { schedules: STEPS })
    assert.deepEqual(ran, ['job-1', 'job-3'])
    assert.deepEqual(warnings, [])
  })

  it('with allowConcurrentRuns, skips a step whose job is already running with a warning, and continues', async () => {
    const { context, ran, warnings } = setup({ runningJobIds: ['job-2'] })
    const calls = []
    const { runJob } = context
    context.runJob = job => {
      calls.push(job.id)
      return runJob(job)
    }

    await runSequence.call(context, { allowConcurrentRuns: true, schedules: STEPS })

    assert.deepEqual(calls, ['job-1', 'job-3'], 'runJob() is not called for the running job')
    assert.deepEqual(ran, ['job-1', 'job-3'])
    assert.deepEqual(warnings, [
      {
        message: 'job name of job-2 is already running, skipped',
        data: { jobId: 'job-2', scheduleId: 'schedule-2' },
      },
    ])
  })

  it('with allowConcurrentRuns, runs all the steps when none is running', async () => {
    const { context, ran, warnings } = setup()
    await runSequence.call(context, { allowConcurrentRuns: true, schedules: STEPS })
    assert.deepEqual(ran, ['job-1', 'job-2', 'job-3'])
    assert.deepEqual(warnings, [])
  })

  it('accepts allowConcurrentRuns as an optional boolean parameter', () => {
    assert.deepEqual(runSequence.params.allowConcurrentRuns.type, 'boolean')
    assert.equal(runSequence.params.allowConcurrentRuns.optional, true)
  })
})
