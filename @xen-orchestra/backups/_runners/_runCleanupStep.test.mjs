import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Task } from '@vates/task'

import { runCleanupStep } from './_runCleanupStep.mjs'

// runs `fn(task)` inside a root task like the one of a backup run, and returns the names and statuses of its subtasks
async function runInBackupTask(fn) {
  const subtasks = new Map()
  const task = new Task({
    skipSubtasksAfterAbort: true,
    onProgress(event) {
      if (event.type === 'start' && event.parentId !== undefined) {
        subtasks.set(event.id, { name: event.properties.name })
      } else if (event.type === 'end' && subtasks.has(event.id)) {
        subtasks.get(event.id).status = event.status
      }
    },
  })
  const result = await task.run(() => fn(task))
  return { result, subtasks: [...subtasks.values()] }
}

describe('runCleanupStep()', () => {
  it('runs the step in a subtask of a run that is not aborted', async () => {
    const { result, subtasks } = await runInBackupTask(() => runCleanupStep('retention', async () => 'done'))

    assert.equal(result, 'done')
    assert.deepEqual(subtasks, [{ name: 'retention', status: 'success' }])
  })

  it('aborts the step of a run that is not aborted yet when the run is aborted', async () => {
    let stepAborted
    await runInBackupTask(task =>
      runCleanupStep('retention', async () => {
        task.abort()
        stepAborted = Task.abortSignal.aborted
      })
    ).catch(() => {})

    assert.equal(stepAborted, true)
  })

  it('runs the step in a cleanup subtask once the run is aborted', async () => {
    const { result, subtasks } = await runInBackupTask(task => {
      task.abort()
      return runCleanupStep('retention', async () => 'done')
    })

    assert.equal(result, 'done')
    assert.deepEqual(subtasks, [{ name: 'retention', status: 'success' }])
  })

  it('skips the step, without rejecting, once the cleanup is skipped', async () => {
    let called = false
    const { result, subtasks } = await runInBackupTask(task => {
      task.abort()
      task.abortCleanup()
      return runCleanupStep('retention', async () => {
        called = true
      })
    })

    assert.equal(called, false)
    assert.equal(result, undefined)
    assert.deepEqual(subtasks, [{ name: 'retention', status: 'failure' }], 'the log shows the skipped step')
  })

  it('does not stop a step already running when the cleanup is skipped', async () => {
    const { result } = await runInBackupTask(task => {
      task.abort()
      return runCleanupStep('retention', async () => {
        task.abortCleanup()
        return 'done'
      })
    })

    assert.equal(result, 'done')
  })

  it('rejects with the error of the step, even once the cleanup is skipped', async () => {
    const error = new Error('step failed')

    await assert.rejects(
      runInBackupTask(task => {
        task.abort()
        return runCleanupStep('retention', async () => {
          task.abortCleanup()
          throw error
        })
      }),
      _ => _ === error
    )
  })
})
