import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Task } from '@vates/task'
import Tasks from '@xen-orchestra/mixins/Tasks.mjs'

import { runSequence } from './schedule.mjs'

// the parts of `app` used by `runSequence()`, with the real tasks mixin and an in-memory store
async function createApp({ runJob }) {
  let start
  const hooks = {
    on(name, fn) {
      if (name === 'start') {
        start = fn
      }
      return hooks
    },
  }
  const store = {
    async put() {},
    async *iterator() {},
  }
  const app = {
    getJob: async id => ({ id }),
    getSchedule: async id => ({ id, jobId: `job of ${id}` }),
    getStore: async () => store,
    hooks,
    runJob,
  }
  app.tasks = new Tasks(app)
  await start()
  return app
}

// aborts the running sequence, as a user does
const abortSequence = async app => {
  for await (const log of app.tasks.list()) {
    assert.equal(log.abortable, true)
    await app.tasks.abort(log.id)
  }
}

describe('schedule.runSequence', () => {
  for (const [position, schedules] of [
    ['first', ['aborted', 'next']],
    ['last', ['aborted']],
  ]) {
    it(`fails when it is aborted during its ${position} job, and runs no other job`, async () => {
      const ran = []
      const app = await createApp({
        // like a VM backup job, it follows the abort of the task it runs in
        runJob: async (job, schedule) => {
          ran.push(schedule.id)
          const signal = Task.abortSignal
          await abortSequence(app)
          signal.throwIfAborted()
        },
      })

      await assert.rejects(runSequence.call(app, { schedules }), { name: 'AbortError' })
      assert.deepEqual(ran, ['aborted'])
    })
  }

  it('lets a job that does not follow the abort complete, and runs no other job', async () => {
    const ran = []
    const app = await createApp({
      // like a metadata backup job
      runJob: async (job, schedule) => {
        ran.push(schedule.id)
        await abortSequence(app)
      },
    })

    await assert.rejects(runSequence.call(app, { schedules: ['completed', 'next'] }), { name: 'AbortError' })
    assert.deepEqual(ran, ['completed'])
  })

  it('succeeds when its last job completes despite the abort: nothing was stopped', async () => {
    const app = await createApp({ runJob: () => abortSequence(app) })

    await runSequence.call(app, { schedules: ['completed'] })
  })

  it('runs the next jobs after the failure of a job', async () => {
    const ran = []
    const app = await createApp({
      runJob: async (job, schedule) => {
        ran.push(schedule.id)
        throw new Error('job failure')
      },
    })

    await runSequence.call(app, { schedules: ['first', 'second'] })
    assert.deepEqual(ran, ['first', 'second'])
  })
})
