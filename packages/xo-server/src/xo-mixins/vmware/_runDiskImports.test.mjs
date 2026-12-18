import { strict as assert } from 'node:assert'
import test from 'node:test'

import { runDiskImports } from './_runDiskImports.mjs'

const { describe, it } = test

// stands for a `Task`: runs its function, and aborts the signal the import follows
const fakeTask = () => {
  const controller = new AbortController()
  return {
    signal: controller.signal,
    aborted: [],
    abort(reason) {
      this.aborted.push(reason)
      controller.abort(reason)
    },
    run: fn => fn(),
  }
}

// an import that only ends when its task is aborted, like a transfer cut by the signal
const untilAborted = (task, onEnd) => () =>
  new Promise((resolve, reject) => {
    task.signal.addEventListener('abort', () => {
      // the cleanup of `importDiskChain` (destroying the VDI) takes some time after the abort
      setTimeout(() => {
        onEnd?.()
        reject(task.signal.reason)
      }, 10)
    })
  })

const failingAfter = (delay, error) => () =>
  new Promise((resolve, reject) => {
    setTimeout(() => reject(error), delay)
  })

describe('runDiskImports()', () => {
  it('returns the result of every import, in order', async () => {
    const imports = ['scsi0:0', 'scsi0:1'].map((node, i) => ({
      node,
      task: fakeTask(),
      run: async () => ({ size: i }),
    }))

    assert.deepEqual(await runDiskImports(imports), [{ size: 0 }, { size: 1 }])
    assert.deepEqual(
      imports.map(({ task }) => task.aborted),
      [[], []]
    )
  })

  it('aborts the other disks when one of two fails, and rejects with its error', async () => {
    const failure = new Error('read failed')
    const failingTask = fakeTask()
    const otherTask = fakeTask()

    await assert.rejects(
      runDiskImports([
        { node: 'scsi0:0', task: failingTask, run: failingAfter(0, failure) },
        { node: 'scsi0:1', task: otherTask, run: untilAborted(otherTask) },
      ]),
      error => error === failure
    )

    assert.equal(failingTask.aborted.length, 0)
    assert.equal(otherTask.aborted.length, 1)
    const [reason] = otherTask.aborted
    assert.equal(reason.message, 'the import of scsi0:0 failed, the other disks are stopped')
    assert.equal(reason.cause, failure)
  })

  it('only ends once every import has ended', async () => {
    const failingTask = fakeTask()
    const otherTask = fakeTask()
    let hasOtherEnded = false

    await assert.rejects(
      runDiskImports([
        { node: 'scsi0:0', task: failingTask, run: failingAfter(0, new Error('read failed')) },
        {
          node: 'scsi0:1',
          task: otherTask,
          run: untilAborted(otherTask, () => {
            hasOtherEnded = true
          }),
        },
      ])
    )

    assert.equal(hasOtherEnded, true)
  })

  it('rejects with the error of the disk that failed first, not with the abort of the others', async () => {
    const first = new Error('first')
    const tasks = [fakeTask(), fakeTask(), fakeTask()]

    await assert.rejects(
      runDiskImports([
        { node: 'scsi0:0', task: tasks[0], run: untilAborted(tasks[0]) },
        { node: 'scsi0:1', task: tasks[1], run: failingAfter(5, first) },
        { node: 'scsi0:2', task: tasks[2], run: untilAborted(tasks[2]) },
      ]),
      error => error === first
    )

    // aborted once, by the first failure: the rejections caused by the abort do not abort again
    assert.deepEqual(
      tasks.map(task => task.aborted.length),
      [1, 0, 1]
    )
  })

  it('rejects with the first error when several disks fail on their own', async () => {
    const first = new Error('first')
    const second = new Error('second')
    const tasks = [fakeTask(), fakeTask()]

    await assert.rejects(
      runDiskImports([
        { node: 'scsi0:0', task: tasks[0], run: failingAfter(20, second) },
        { node: 'scsi0:1', task: tasks[1], run: failingAfter(0, first) },
      ]),
      error => error === first
    )
  })
})
