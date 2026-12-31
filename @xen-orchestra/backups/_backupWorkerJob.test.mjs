import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Task } from '@vates/task'

import { BackupWorkerJob } from './_backupWorkerJob.mjs'

const RUN = { action: 'run', data: { jobData: { jobId: 'job' } }, runWithLogs: true }

// the job, and the messages it sends to xo-server
function createJob() {
  const messages = []
  const job = new BackupWorkerJob(message => messages.push(message))
  const logs = () => messages.filter(_ => _.type === 'log').map(_ => _.data)
  const results = () => messages.filter(_ => _.type === 'result')
  return { job, logs, messages, results }
}

const waitForAbort = signal => new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))

describe('BackupWorkerJob', () => {
  it('runs the backup in a root task whose events are sent as logs, then sends the result', async () => {
    const { job, logs, results } = createJob()

    await job.run(RUN, () => Task.run({ properties: { name: 'transfer' } }, () => 'done'))

    const [start] = logs()
    assert.equal(start.type, 'start')
    assert.equal(start.parentId, undefined)
    assert.deepEqual(start.properties, { name: 'backup run', jobId: 'job' })
    assert.deepEqual(
      logs()
        .filter(_ => _.type === 'end')
        .map(_ => _.status),
      ['success', 'success']
    )
    assert.deepEqual(results(), [{ type: 'result', result: 'done', status: 'success' }])
  })

  it('aborts the run with an abort received right after the run', async () => {
    const { job, logs, results } = createJob()
    let seenAborted

    const pRun = job.run(RUN, async () => {
      await waitForAbort(Task.abortSignal)
      seenAborted = Task.abortSignal.aborted
    })
    job.abort({ action: 'abort', skipCleanup: false })
    await pRun

    assert.equal(seenAborted, true)
    const end = logs().find(_ => _.type === 'end' && _.id === logs()[0].id)
    assert.equal(end.status, 'failure')
    assert.equal(end.result.name, 'AbortError')
    const [result] = results()
    assert.equal(result.status, 'failure')
    assert.equal(result.result.name, 'AbortError')
  })

  it('fails with an AbortError even when the backup resolves after the abort', async () => {
    const { job, results } = createJob()

    // as the runners do: the VM backups failed, but their errors are handled in their tasks
    const pRun = job.run(RUN, () => waitForAbort(Task.abortSignal).then(() => 'done'))
    job.abort({ action: 'abort', skipCleanup: false })
    await pRun

    const [result] = results()
    assert.equal(result.status, 'failure')
    assert.equal(result.result.name, 'AbortError')
  })

  it('sends a failure that keeps its name and message through the JSON of the IPC channel', async () => {
    const { job, results } = createJob()

    const pRun = job.run(RUN, () => waitForAbort(Task.abortSignal))
    job.abort({ action: 'abort', skipCleanup: false })
    await pRun

    const { result } = JSON.parse(JSON.stringify(results()[0]))
    assert.equal(result.name, 'AbortError')
    assert.equal(result.message, 'This operation was aborted')
  })

  it('skips the steps after the abort, and still runs the cleanup', async () => {
    const { job, logs } = createJob()
    const calls = []

    const pRun = job.run(RUN, async () => {
      await Task.run({ properties: { name: 'transfer' } }, async () => {
        setImmediate(() => job.abort({ action: 'abort', skipCleanup: false }))
        await waitForAbort(Task.abortSignal)
        calls.push('transfer aborted')
      }).catch(() => {})
      await Task.run({ properties: { name: 'health check' } }, () => calls.push('health check')).catch(() => {})
      await Task.run({ properties: { name: 'clean-vm' }, cleanup: true }, () => calls.push('clean-vm'))
    })
    await pRun

    assert.deepEqual(calls, ['transfer aborted', 'clean-vm'])
    const statuses = Object.fromEntries(
      logs()
        .filter(_ => _.type === 'start' && _.parentId !== undefined)
        .map(start => [start.properties.name, logs().find(_ => _.type === 'end' && _.id === start.id).status])
    )
    assert.deepEqual(statuses, { transfer: 'success', 'health check': 'failure', 'clean-vm': 'success' })
  })

  it('stops a running cleanup subtask when the cleanup is skipped', async () => {
    const { job } = createJob()
    let seenAborted

    await job.run(RUN, async () => {
      job.abort({ action: 'abort', skipCleanup: false })
      await Task.run({ properties: { name: 'clean-vm' }, cleanup: true }, async () => {
        setImmediate(() => job.abort({ action: 'abort', skipCleanup: true }))
        await waitForAbort(Task.abortSignal)
        seenAborted = Task.abortSignal.reason.name
      })
    })

    assert.equal(seenAborted, 'AbortError')
  })

  it('aborts the run and skips its cleanup when the skip comes without a previous abort', async () => {
    const { job } = createJob()
    const seen = {}

    const pRun = job.run(RUN, async () => {
      const [abortSignal, cleanupSignal] = [Task.abortSignal, Task.cleanupSignal]
      await waitForAbort(cleanupSignal)
      seen.states = [abortSignal.aborted, cleanupSignal.aborted]
      seen.reasons = [abortSignal.reason.name, cleanupSignal.reason.name]
    })
    job.abort({ action: 'abort', skipCleanup: true })
    await pRun

    assert.deepEqual(seen, { states: [true, true], reasons: ['AbortError', 'AbortError'] })
  })

  it('ignores an abort once the run has ended', async () => {
    const { job, messages } = createJob()

    await job.run(RUN, () => 'done')
    const count = messages.length
    job.abort({ action: 'abort', skipCleanup: true })

    assert.equal(messages.length, count)
  })

  it('ignores an abort before the run', () => {
    const { job, messages } = createJob()

    job.abort({ action: 'abort', skipCleanup: true })

    assert.deepEqual(messages, [])
  })

  describe('without logs', () => {
    const RUN_WITHOUT_LOGS = { ...RUN, runWithLogs: false }

    it('sends no task event, only the result', async () => {
      const { job, messages } = createJob()

      await job.run(RUN_WITHOUT_LOGS, () => Task.run({ properties: { name: 'transfer' } }, () => 'done'))

      assert.deepEqual(messages, [{ type: 'result', result: 'done', status: 'success' }])
    })

    it('ignores an abort, as the run has no task', async () => {
      const { job, results } = createJob()
      let seenSignal = 'not called'

      const pRun = job.run(RUN_WITHOUT_LOGS, () => {
        seenSignal = Task.abortSignal
        return 'done'
      })
      job.abort({ action: 'abort', skipCleanup: true })
      await pRun

      assert.equal(seenSignal, undefined)
      assert.deepEqual(results(), [{ type: 'result', result: 'done', status: 'success' }])
    })

    it('sends a failure as the result, serialized', async () => {
      const { job, results } = createJob()
      const error = Object.assign(new Error('broken'), { code: 'EBROKEN' })

      await job.run(RUN_WITHOUT_LOGS, () => Promise.reject(error))

      const [{ result, status, type }] = results()
      assert.deepEqual({ type, status }, { type: 'result', status: 'failure' })
      assert.equal(result instanceof Error, false, 'a plain object, which the JSON of the IPC channel keeps')
      assert.deepEqual(
        { code: result.code, message: result.message, name: result.name },
        { code: 'EBROKEN', message: 'broken', name: 'Error' }
      )
    })
  })
})
