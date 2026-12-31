import { EventEmitter } from 'node:events'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

import { isWorkerStopError, runBackupWorker, workerExitError } from './runBackupWorker.mjs'

const WORKER_PATH = new URL('fixtures/fakeBackupWorker.mjs', import.meta.url).pathname

const noop = Function.prototype

// runs the fake worker with `data` (see `fixtures/fakeBackupWorker.mjs`)
function run(data, opts) {
  const logs = []
  let resolvePid
  const pid = new Promise(resolve => (resolvePid = resolve))
  const promise = runBackupWorker(
    data,
    log => {
      logs.push(log)
      if (log.pid !== undefined) {
        resolvePid(log.pid)
      }
    },
    { ...opts, _workerPath: WORKER_PATH }
  )
  // handled later by the test, possibly after it settled
  promise.catch(noop)

  return {
    aborts: () => logs.filter(_ => _.received?.action === 'abort').map(_ => _.received),
    logs,
    pid,
    promise,
  }
}

function fakeWorker() {
  const calls = []
  const worker = Object.assign(new EventEmitter(), {
    calls,
    connected: true,
    disconnect: () => {
      calls.push('disconnect')
      worker.connected = false
    },
    kill: signal => calls.push(signal),
    send: () => {},
  })
  return worker
}

const isAlive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') {
      return false
    }
    throw error
  }
}

describe('runBackupWorker()', () => {
  describe('without options', () => {
    it('resolves with the result of the worker', async () => {
      assert.equal(await run({ end: 'success' }).promise, 'done')
    })

    it('rejects with the failure of the worker', async () => {
      await assert.rejects(run({ end: 'failure' }).promise, { message: 'broken' })
    })
  })

  describe('transport of the abort', () => {
    it('sends an abort when the signal is aborted', async () => {
      const controller = new AbortController()
      const worker = run({ onAbort: 'result' }, { signal: controller.signal })

      await worker.pid
      controller.abort()

      await assert.rejects(worker.promise, { name: 'AbortError' })
      assert.deepEqual(worker.aborts(), [{ action: 'abort', skipCleanup: false }])
    })

    it('sends an abort with skipCleanup when the cleanup signal is aborted', async () => {
      const controller = new AbortController()
      const worker = run({ onAbort: 'result' }, { cleanupSignal: controller.signal })

      await worker.pid
      controller.abort()

      await assert.rejects(worker.promise, { name: 'AbortError' })
      assert.deepEqual(worker.aborts(), [{ action: 'abort', skipCleanup: true }])
    })

    it('sends the abort of a signal already aborted right after the run', async () => {
      const worker = run({ onAbort: 'result' }, { signal: AbortSignal.abort() })

      await assert.rejects(worker.promise, { name: 'AbortError' })
      const actions = worker.logs.filter(_ => _.received !== undefined).map(_ => _.received.action)
      assert.deepEqual(actions, ['run', 'abort'])
    })

    it('sends nothing, and does not throw, once the result was received', async () => {
      const controller = new AbortController()
      const worker = run({ end: 'success', lingerMs: 200 }, { signal: controller.signal })

      assert.equal(await worker.promise, 'done')
      controller.abort()
      await sleep(300)

      assert.deepEqual(worker.aborts(), [])
    })

    it('rejects the signals without onLog, which the worker would ignore', async () => {
      for (const opts of [{ signal: new AbortController().signal }, { cleanupSignal: new AbortController().signal }]) {
        await assert.rejects(runBackupWorker({}, undefined, { ...opts, _workerPath: WORKER_PATH }), {
          name: 'TypeError',
        })
      }
    })
  })

  describe('kill', () => {
    it('does not kill a worker while it sends logs, and kills it once it stops', async t => {
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const worker = fakeWorker()
      const controller = new AbortController()
      const promise = runBackupWorker({}, noop, {
        cleanupSignal: controller.signal,
        killDelay: 400,
        _fork: () => worker,
      })

      controller.abort()
      for (let i = 0; i < 6; ++i) {
        t.mock.timers.tick(399)
        worker.emit('message', { type: 'log', data: {} })
      }
      assert.deepEqual(worker.calls, [], 'not killed while it sends logs')

      t.mock.timers.tick(399)
      assert.deepEqual(worker.calls, [])
      t.mock.timers.tick(1)
      assert.deepEqual(worker.calls, ['SIGTERM'], 'killed killDelay after its last log')

      worker.emit('close', null, 'SIGTERM')
      await assert.rejects(promise, error => error === controller.signal.reason)
    })

    it('kills a worker that does not stop after the skip of its cleanup', async () => {
      const controller = new AbortController()
      let aliveOnKill
      const worker = run(
        { onAbort: 'ignore' },
        {
          cleanupSignal: controller.signal,
          killDelay: 100,
          onKill: () => {
            aliveOnKill = isAlive(worker.logs.find(_ => _.pid !== undefined).pid)
          },
        }
      )

      const pid = await worker.pid
      controller.abort()

      await assert.rejects(worker.promise, error => {
        assert.equal(error, controller.signal.reason)
        assert.equal(error.name, 'AbortError')
        return true
      })
      assert.equal(aliveOnKill, true, 'onKill is called before the worker is killed')
      assert.equal(isAlive(pid), false)
    })

    it('rejects with the abort of the run when the run was aborted too', async () => {
      const abortController = new AbortController()
      const cleanupController = new AbortController()
      const worker = run(
        { onAbort: 'ignore' },
        { signal: abortController.signal, cleanupSignal: cleanupController.signal, killDelay: 50 }
      )

      await worker.pid
      abortController.abort()
      cleanupController.abort()

      await assert.rejects(worker.promise, error => error === abortController.signal.reason)
    })

    it('sends SIGKILL to a worker that ignores SIGTERM', async () => {
      const controller = new AbortController()
      const worker = run(
        { ignoreSigterm: true, onAbort: 'ignore' },
        { cleanupSignal: controller.signal, killDelay: 50, _sigkillDelay: 200 }
      )

      const pid = await worker.pid
      controller.abort()
      const start = Date.now()

      await assert.rejects(worker.promise, { name: 'AbortError' })
      assert.ok(Date.now() - start >= 200, 'SIGKILL comes after the delay')
      assert.equal(isAlive(pid), false)
    })

    it('stops waiting for a worker that is still there after SIGKILL, and disconnects from it', async () => {
      // as a process in uninterruptible I/O: it never closes
      const worker = fakeWorker()
      const controller = new AbortController()
      const promise = runBackupWorker({}, noop, {
        cleanupSignal: controller.signal,
        killDelay: 10,
        _sigkillDelay: 10,
        _giveUpDelay: 20,
        _fork: () => worker,
      })

      controller.abort()

      await assert.rejects(promise, error => error === controller.signal.reason)
      assert.deepEqual(worker.calls, ['SIGTERM', 'SIGKILL', 'disconnect'])
    })

    it('does not kill the worker after an abort without the skip of its cleanup', async () => {
      const controller = new AbortController()
      let killed = false
      const worker = run(
        { onAbort: 'ignore' },
        { signal: controller.signal, killDelay: 50, onKill: () => (killed = true) }
      )

      const pid = await worker.pid
      controller.abort()
      await sleep(200)

      assert.equal(killed, false)
      assert.equal(isAlive(pid), true)
      process.kill(pid, 'SIGKILL')
      await assert.rejects(worker.promise, { signal: 'SIGKILL' })
    })

    it('does not kill the worker without killDelay', async () => {
      const controller = new AbortController()
      const worker = run({ onAbort: 'ignore' }, { cleanupSignal: controller.signal })

      const pid = await worker.pid
      controller.abort()
      await sleep(200)

      assert.equal(isAlive(pid), true)
      process.kill(pid, 'SIGKILL')
      await assert.rejects(worker.promise, { signal: 'SIGKILL' })
    })

    it('does not kill the worker once its result was received', async () => {
      const controller = new AbortController()
      let killed = false
      const worker = run(
        { lingerMs: 300, onAbort: 'result-then-linger' },
        { cleanupSignal: controller.signal, killDelay: 100, onKill: () => (killed = true) }
      )

      const pid = await worker.pid
      controller.abort()

      await assert.rejects(worker.promise, { name: 'AbortError' })
      assert.equal(isAlive(pid), true, 'the worker still runs after its result')
      await sleep(400)
      assert.equal(killed, false)
    })

    it('does not kill a worker that exits before the delay', async () => {
      const controller = new AbortController()
      let killed = false
      const worker = run(
        { onAbort: 'result' },
        { cleanupSignal: controller.signal, killDelay: 200, onKill: () => (killed = true) }
      )

      await worker.pid
      controller.abort()
      await assert.rejects(worker.promise, { name: 'AbortError' })
      await sleep(300)

      assert.equal(killed, false)
    })
  })

  describe('end without a result', () => {
    it('names SIGKILL and the out-of-memory killer', async () => {
      const worker = run({ end: 'kill:SIGKILL' })

      await assert.rejects(worker.promise, {
        message: 'backup worker killed by SIGKILL, possibly by the out-of-memory killer of the system',
        exitCode: null,
        signal: 'SIGKILL',
      })
    })

    it('handles the logs flushed by the worker before its end', async () => {
      const worker = run({ end: 'kill:SIGKILL' })
      let logsOnReject

      await worker.promise.catch(() => {
        logsOnReject = worker.logs.length
      })

      assert.deepEqual(worker.logs.at(-1), { last: true })
      assert.equal(logsOnReject, worker.logs.length)
    })

    it('names another signal', async () => {
      await assert.rejects(run({ end: 'kill:SIGTERM' }).promise, {
        message: 'backup worker killed by SIGTERM',
        signal: 'SIGTERM',
      })
    })

    it('names the exit code', async () => {
      await assert.rejects(run({ end: 'exit:1' }).promise, {
        message: 'backup worker exited with code 1 before the end of the backup',
        exitCode: 1,
        signal: null,
      })
    })

    it('names SIGABRT and the JavaScript heap', () => {
      // not with a real process: SIGABRT leaves a core dump on most systems
      const error = workerExitError(null, 'SIGABRT')

      assert.equal(error.message, 'backup worker ended by SIGABRT, possibly out of JavaScript heap memory')
      assert.equal(error.exitCode, null)
      assert.equal(error.signal, 'SIGABRT')
    })

    it('does not tell a kill from outside apart from a crash, even after the skip of the cleanup', async () => {
      const controller = new AbortController()
      const worker = run({ onAbort: 'ignore' }, { cleanupSignal: controller.signal, killDelay: 1e3 })

      const pid = await worker.pid
      controller.abort()
      process.kill(pid, 'SIGKILL')

      await assert.rejects(worker.promise, { signal: 'SIGKILL', message: /out-of-memory/ })
    })
  })
})

describe('isWorkerStopError()', () => {
  it('is true for a worker stopped by SIGTERM or SIGINT, as the service manager does on a stop', () => {
    assert.equal(isWorkerStopError(workerExitError(null, 'SIGTERM')), true)
    assert.equal(isWorkerStopError(workerExitError(null, 'SIGINT')), true)
  })

  it('is false for any other end of the worker, and for an abort', () => {
    assert.equal(isWorkerStopError(workerExitError(null, 'SIGKILL')), false)
    assert.equal(isWorkerStopError(workerExitError(1, null)), false)
    assert.equal(isWorkerStopError(new DOMException('This operation was aborted', 'AbortError')), false)
    assert.equal(isWorkerStopError(undefined), false)
  })
})
