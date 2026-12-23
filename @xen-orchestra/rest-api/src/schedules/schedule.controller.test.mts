import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'

import { ScheduleController } from './schedule.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const schedule = { id: 'cf7249f8-d20b-494f-97f4-b1f32f94e780', jobId: 'a87827cf-57fc-48a6-aa77-a0a14771f8f3' }

function createController(job?: { id: string; type: string }) {
  const runs: unknown[][] = []
  const tasks: { options?: { abortable?: boolean }; properties: Record<string, unknown> }[] = []
  const restApi = {
    tasks: {
      create: (properties: Record<string, unknown>, options?: { abortable?: boolean }) => {
        tasks.push({ options, properties })
        return { id: 'task-1', run: async (fn: () => unknown) => fn() }
      },
    },
    xoApp: {
      getJob: async (id: string) => {
        if (job === undefined) {
          throw noSuchObject(id, 'job')
        }
        return job
      },
      getSchedule: async () => schedule,
      runJob: async (...args: unknown[]) => {
        runs.push(args)
      },
    },
  } as unknown as RestApi
  const controller = new ScheduleController(restApi)
  // the HTTP response helpers of tsoa are not wired outside of a request
  controller.setStatus = () => {}
  controller.setHeader = () => {}
  return { controller, runs, tasks }
}

describe('ScheduleController.runSchedule', () => {
  for (const [type, abortable] of [
    ['backup', true],
    ['mirrorBackup', true],
    ['metadataBackup', false],
    ['call', false],
  ] as const) {
    it(`runs a ${type} job in a task that can${abortable ? '' : 'not'} be aborted`, async () => {
      const job = { id: schedule.jobId, type }
      const { controller, runs, tasks } = createController(job)

      await controller.runSchedule(schedule.id, true)

      assert.deepEqual(runs, [[job, schedule]])
      assert.equal(tasks.length, 1)
      const [{ options, properties }] = tasks
      assert.equal(options?.abortable, abortable)
      assert.equal('abortable' in properties, false, 'not a property: it would stay in the log after the end')
      assert.equal(properties.objectId, schedule.id)
    })
  }

  it('fails without creating a task when the job of the schedule does not exist', async () => {
    const { controller, runs, tasks } = createController()

    await assert.rejects(controller.runSchedule(schedule.id), error => noSuchObject.is(error))
    assert.deepEqual(tasks, [])
    assert.deepEqual(runs, [])
  })
})
