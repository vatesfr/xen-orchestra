import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { noSuchObject } from 'xo-common/api-errors.js'
import { Task } from '@vates/task'

import { RunningBackups } from './RunningBackups.mjs'
import { workerExitError } from './runBackupWorker.mjs'
import { workerKilledInfo } from './_workerKill.mjs'

const PROPERTIES = { name: 'backup run', jobId: 'job' }

const waitForAbort = signal => new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))

const isNoSuchTask = id => error => noSuchObject.is(error, { id, type: 'task' })

// the events sent to `onLog`
function recorder() {
  const events = []
  return { events, onLog: event => events.push(event) }
}

// the status of each task of the events, by name
const statusesByName = events =>
  Object.fromEntries(
    events
      .filter(_ => _.type === 'start')
      .map(start => [start.properties.name, events.find(_ => _.type === 'end' && _.id === start.id)?.status])
  )

// what a run gives without its ids and timestamps, to compare two runs
const shapeOf = events => {
  const names = new Map(events.filter(_ => _.type === 'start').map(_ => [_.id, _.properties.name]))
  return events.map(({ type, id, parentId, properties, status }) => ({
    type,
    task: names.get(id),
    parent: names.get(parentId),
    properties,
    status,
  }))
}

describe('RunningBackups', () => {
  describe('runInProcess()', () => {
    it('runs the backup in a root task with the given properties, whose events reach onLog', async () => {
      const runningBackups = new RunningBackups()
      const { events, onLog } = recorder()

      const result = await runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog,
        run: () => Task.run({ properties: { name: 'transfer' } }, () => 'done'),
      })

      assert.equal(result, 'done')
      const [start] = events
      assert.deepEqual({ type: start.type, parentId: start.parentId }, { type: 'start', parentId: undefined })
      assert.deepEqual(start.properties, PROPERTIES)
      assert.deepEqual(statusesByName(events), { 'backup run': 'success', transfer: 'success' })
    })

    it('gives the same events as a plain root task for a run without abort', async () => {
      const backup = async () => {
        await Task.run({ properties: { name: 'snapshot' } }, () => {})
        await Task.run({ properties: { name: 'transfer' } }, () => Task.set('progress', 50))
        return 'done'
      }
      const plain = recorder()
      await Task.run({ properties: PROPERTIES, onProgress: plain.onLog }, backup)
      const { events, onLog } = recorder()

      await new RunningBackups().runInProcess({ properties: PROPERTIES, onLog, run: backup })

      assert.deepEqual(shapeOf(events), shapeOf(plain.events))
    })

    it('aborts the run by the id of its root task, which fails with an AbortError even when the backup resolves', async () => {
      const runningBackups = new RunningBackups()
      const { events, onLog } = recorder()

      const pRun = runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog,
        // as the runners do: the VM backups failed, but their errors are handled in their tasks
        run: () => waitForAbort(Task.abortSignal).then(() => 'done'),
      })
      runningBackups.abort(events[0].id)

      await assert.rejects(pRun, { name: 'AbortError' })
      const end = events.find(_ => _.type === 'end' && _.id === events[0].id)
      assert.equal(end.status, 'failure')
      assert.equal(end.result.name, 'AbortError')
    })

    it('skips the steps after the abort, and still runs the cleanup', async () => {
      const runningBackups = new RunningBackups()
      const { events, onLog } = recorder()
      const calls = []

      const pRun = runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog,
        run: async () => {
          await Task.run({ properties: { name: 'transfer' } }, async () => {
            setImmediate(() => runningBackups.abort(events[0].id))
            await waitForAbort(Task.abortSignal)
            calls.push('transfer aborted')
          }).catch(() => {})
          await Task.run({ properties: { name: 'health check' } }, () => calls.push('health check')).catch(() => {})
          await Task.run({ properties: { name: 'clean-vm' }, cleanup: true }, () => calls.push('clean-vm'))
        },
      })
      await assert.rejects(pRun, { name: 'AbortError' })

      assert.deepEqual(calls, ['transfer aborted', 'clean-vm'])
      assert.deepEqual(statusesByName(events), {
        'backup run': 'failure',
        transfer: 'success',
        'health check': 'failure',
        'clean-vm': 'success',
      })
    })

    it('stops a running cleanup subtask with skipCleanup', async () => {
      const runningBackups = new RunningBackups()
      const { events, onLog } = recorder()
      let seenAborted

      const pRun = runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog,
        run: async () => {
          runningBackups.abort(events[0].id)
          await Task.run({ properties: { name: 'clean-vm' }, cleanup: true }, async () => {
            setImmediate(() => runningBackups.abort(events[0].id, { skipCleanup: true }))
            await waitForAbort(Task.abortSignal)
            seenAborted = Task.abortSignal.reason.name
          })
        },
      })
      await assert.rejects(pRun, { name: 'AbortError' })

      assert.equal(seenAborted, 'AbortError')
    })

    it('aborts the run and skips its cleanup when the skip comes without a previous abort', async () => {
      const runningBackups = new RunningBackups()
      const { events, onLog } = recorder()
      const seen = {}

      const pRun = runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog,
        run: async () => {
          const [abortSignal, cleanupSignal] = [Task.abortSignal, Task.cleanupSignal]
          await waitForAbort(cleanupSignal)
          seen.states = [abortSignal.aborted, cleanupSignal.aborted]
        },
      })
      runningBackups.abort(events[0].id, { skipCleanup: true })
      await assert.rejects(pRun, { name: 'AbortError' })

      assert.deepEqual(seen, { states: [true, true] })
    })

    it('cannot find the run once it has ended', async () => {
      const runningBackups = new RunningBackups()
      const { events, onLog } = recorder()

      await runningBackups.runInProcess({ properties: PROPERTIES, onLog, run: () => 'done' })

      assert.throws(() => runningBackups.abort(events[0].id), isNoSuchTask(events[0].id))
    })

    it('aborts only the run with the given id', async () => {
      const runningBackups = new RunningBackups()
      const first = recorder()
      const second = recorder()
      let release
      const released = new Promise(resolve => (release = resolve))
      const seen = {}

      const pFirst = runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog: first.onLog,
        run: () => waitForAbort(Task.abortSignal),
      })
      const pSecond = runningBackups.runInProcess({
        properties: PROPERTIES,
        onLog: second.onLog,
        run: async () => {
          await released
          seen.aborted = Task.abortSignal.aborted
          return 'done'
        },
      })
      runningBackups.abort(first.events[0].id, { skipCleanup: true })
      await assert.rejects(pFirst, { name: 'AbortError' })
      release()

      assert.equal(await pSecond, 'done')
      assert.equal(seen.aborted, false)
    })
  })

  describe('runInWorker()', () => {
    // a `runBackupWorker()` driven by the test: it sends the events the test gives, and settles when the test says so
    function createWorker() {
      const worker = {
        run(params, onLog, opts) {
          Object.assign(worker, { params, onLog, opts })
          return new Promise((resolve, reject) => Object.assign(worker, { resolve, reject }))
        },
        start: (id, parentId, name = id) =>
          worker.onLog({ type: 'start', id, parentId, properties: { name }, timestamp: 0 }),
        end: (id, status = 'success', result) => worker.onLog({ type: 'end', id, status, result, timestamp: 0 }),
      }
      return worker
    }

    function run(runningBackups, { killDelay = 5e3 } = {}) {
      const worker = createWorker()
      const { events, onLog } = recorder()
      const pRun = runningBackups.runInWorker({
        params: { job: 'params' },
        onLog,
        killDelay,
        runBackupWorker: worker.run,
      })
      // checked by the test, possibly after it settled
      pRun.catch(() => {})
      return { events, pRun, worker }
    }

    const ends = events => events.filter(_ => _.type === 'end').map(_ => [_.id, _.status])

    it('gives the worker its params, the kill delay and the signals, and forwards its events unchanged, in order', async () => {
      const runningBackups = new RunningBackups()
      const { events, pRun, worker } = run(runningBackups, { killDelay: 2e3 })

      worker.start('root')
      worker.start('transfer', 'root')
      worker.end('transfer')
      worker.end('root')
      worker.resolve('done')

      assert.equal(await pRun, 'done')
      assert.deepEqual(worker.params, { job: 'params' })
      assert.equal(worker.opts.killDelay, 2e3)
      assert.ok(worker.opts.signal instanceof AbortSignal)
      assert.ok(worker.opts.cleanupSignal instanceof AbortSignal)
      assert.deepEqual(
        events.map(_ => [_.type, _.id]),
        [
          ['start', 'root'],
          ['start', 'transfer'],
          ['end', 'transfer'],
          ['end', 'root'],
        ]
      )
    })

    it('aborts the run by the id of its root task, once the worker has sent its start', () => {
      const runningBackups = new RunningBackups()
      const { worker } = run(runningBackups)

      assert.throws(() => runningBackups.abort('root'), isNoSuchTask('root'))
      worker.start('root')
      runningBackups.abort('root')

      assert.deepEqual([worker.opts.signal.aborted, worker.opts.cleanupSignal.aborted], [true, false])
      runningBackups.abort('root', { skipCleanup: true })
      assert.equal(worker.opts.cleanupSignal.aborted, true)
    })

    it('aborts the run and skips its cleanup when the skip comes without a previous abort', () => {
      const runningBackups = new RunningBackups()
      const { worker } = run(runningBackups)

      worker.start('root')
      runningBackups.abort('root', { skipCleanup: true })

      assert.deepEqual([worker.opts.signal.aborted, worker.opts.cleanupSignal.aborted], [true, true])
    })

    it('cannot find the run once its root task has ended, even before the result of the worker', async () => {
      const runningBackups = new RunningBackups()
      const { pRun, worker } = run(runningBackups)

      worker.start('root')
      worker.end('root')
      assert.throws(() => runningBackups.abort('root'), isNoSuchTask('root'))
      worker.resolve('done')

      assert.equal(await pRun, 'done')
    })

    it('records the kill of the worker on the root task', () => {
      const runningBackups = new RunningBackups()
      const { events, worker } = run(runningBackups, { killDelay: 90e3 })

      worker.start('root')
      worker.opts.onKill()

      const { type, id, message, data } = events.at(-1)
      assert.deepEqual({ type, id, message, data }, { type: 'info', id: 'root', ...workerKilledInfo(90e3) })
    })

    it('forwards an event it cannot follow', () => {
      const runningBackups = new RunningBackups()
      const { events, worker } = run(runningBackups)

      worker.start('root')
      worker.end('unknown')

      assert.deepEqual(events.at(-1), {
        type: 'end',
        id: 'unknown',
        status: 'success',
        result: undefined,
        timestamp: 0,
      })
    })

    describe('end of the worker without its result', () => {
      it('ends the open tasks as interrupted, innermost first, when the worker was killed on abort', async () => {
        const runningBackups = new RunningBackups()
        const { events, pRun, worker } = run(runningBackups)

        worker.start('root')
        worker.start('vm', 'root')
        worker.start('transfer', 'vm')
        runningBackups.abort('root', { skipCleanup: true })
        // `runBackupWorker()` rejects with the reason of the abort once it killed the worker
        const reason = worker.opts.signal.reason
        worker.reject(reason)

        await assert.rejects(pRun, error => error === reason)
        assert.deepEqual(ends(events), [
          ['transfer', 'interrupted'],
          ['vm', 'interrupted'],
          ['root', 'interrupted'],
        ])
        const { result } = events.at(-1)
        assert.equal(result instanceof Error, false, 'serialized, as the other events of the worker')
        assert.equal(result.name, 'AbortError')
      })

      it('ends them as interrupted when the worker was stopped with the proxy', async () => {
        for (const signal of ['SIGTERM', 'SIGINT']) {
          const runningBackups = new RunningBackups()
          const { events, pRun, worker } = run(runningBackups)

          worker.start('root')
          worker.reject(workerExitError(null, signal))

          await assert.rejects(pRun, { signal })
          assert.deepEqual(ends(events), [['root', 'interrupted']], signal)
        }
      })

      it('ends them as failure with the error of any other end', async () => {
        const runningBackups = new RunningBackups()
        const { events, pRun, worker } = run(runningBackups)
        const error = workerExitError(null, 'SIGKILL')

        worker.start('root')
        worker.start('transfer', 'root')
        worker.reject(error)

        await assert.rejects(pRun, error)
        assert.deepEqual(ends(events), [
          ['transfer', 'failure'],
          ['root', 'failure'],
        ])
        assert.equal(events.at(-1).result.message, error.message)
      })

      it('keeps the status of a task that ended before the worker', async () => {
        const runningBackups = new RunningBackups()
        const { events, pRun, worker } = run(runningBackups)

        worker.start('root')
        worker.start('vm1', 'root')
        worker.end('vm1')
        worker.start('vm2', 'root')
        worker.reject(workerExitError(null, 'SIGKILL'))

        await assert.rejects(pRun)
        assert.deepEqual(ends(events), [
          ['vm1', 'success'],
          ['vm2', 'failure'],
          ['root', 'failure'],
        ])
      })

      it('sends nothing when the root task had ended', async () => {
        const runningBackups = new RunningBackups()
        const { events, pRun, worker } = run(runningBackups)

        worker.start('root')
        worker.end('root', 'failure', { message: 'broken' })
        const count = events.length
        worker.reject({ message: 'broken' })

        await assert.rejects(pRun)
        assert.equal(events.length, count)
      })

      it('sends nothing when the root task never started', async () => {
        const runningBackups = new RunningBackups()
        const { events, pRun, worker } = run(runningBackups)

        worker.reject(workerExitError(1, null))

        await assert.rejects(pRun, { exitCode: 1 })
        assert.deepEqual(events, [])
      })

      it('cannot find the run anymore', async () => {
        const runningBackups = new RunningBackups()
        const { pRun, worker } = run(runningBackups)

        worker.start('root')
        worker.reject(workerExitError(null, 'SIGKILL'))
        await assert.rejects(pRun)

        assert.throws(() => runningBackups.abort('root'), isNoSuchTask('root'))
      })
    })

    it('aborts only the run with the given id', () => {
      const runningBackups = new RunningBackups()
      const first = run(runningBackups)
      const second = run(runningBackups)

      first.worker.start('first')
      second.worker.start('second')
      runningBackups.abort('first', { skipCleanup: true })

      assert.deepEqual([second.worker.opts.signal.aborted, second.worker.opts.cleanupSignal.aborted], [false, false])
    })
  })

  it('throws noSuchObject for an unknown id', () => {
    assert.throws(() => new RunningBackups().abort('unknown'), isNoSuchTask('unknown'))
  })
})
