import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Readable } from 'node:stream'
import { setImmediate as nextMacrotask } from 'node:timers/promises'
import { parseDuration } from '@vates/parse-duration'
import { Task } from '@vates/task'
import Tasks from '@xen-orchestra/mixins/Tasks.mjs'

import { handleBackupLog } from '../../_handleBackupLog.mjs'
import { runInWorker } from './_runInWorker.mjs'

const KILL_DELAY = 5 * 60e3

const noop = Function.prototype

// the parts of `app` used by `runInWorker()`, with the real tasks mixin and an in-memory store
async function createApp({ killDelay = KILL_DELAY } = {}) {
  let start
  const hooks = {
    on(name, fn) {
      if (name === 'start') {
        start = fn
      }
      return hooks
    },
  }
  const data = new Map()
  const store = {
    async get(id) {
      if (!data.has(id)) {
        throw Object.assign(new Error(`no such task ${id}`), { type: 'NotFoundError' })
      }
      return structuredClone(data.get(id))
    },
    async put(id, value) {
      data.set(id, structuredClone(value))
    },
    async del(id, cb) {
      data.delete(id)
      cb?.()
    },
    async *iterator() {},
    createReadStream: () => Readable.from([]),
    close() {},
  }
  const app = {
    apiContext: undefined,
    config: {
      getDuration: key => {
        assert.equal(key, 'backups.workerKillDelay')
        return parseDuration(killDelay)
      },
      getOptional: () => undefined,
      getOptionalDuration: () => undefined,
    },
    getStore: async () => store,
    hooks,
  }
  app.tasks = new Tasks(app)
  await start()
  return app
}

// runs `fn` with `user` as the user of the API call, as `app.runWithApiContext()` does
const asUser = (app, user, fn) => {
  app.apiContext = { user }
  try {
    return fn()
  } finally {
    app.apiContext = undefined
  }
}

const USER = { id: 'user-id', email: 'admin@admin.net' }

const waitForAbort = signal => new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))

const followSignal = (signal, fn) => {
  if (signal.aborted) {
    fn()
  } else {
    signal.addEventListener('abort', fn, { once: true })
  }
}

// a backup: waits for the abort, then runs its cleanup, which waits for the skip of the cleanup
const backupWithCleanup = async () => {
  await waitForAbort(Task.abortSignal)
  await Task.run({ properties: { name: 'clean-vm' }, cleanup: true }, () => waitForAbort(Task.abortSignal))
}

// stands for `runBackupWorker()`: runs the backup in a root task whose events go to `onLog`, as the worker does, and
// applies the signals as the worker does with the abort messages
function createWorker({ backup = backupWithCleanup, delayStart = false } = {}) {
  const worker = {}
  worker.runBackupWorker = (params, onLog, opts) => {
    worker.params = params
    worker.opts = opts

    // a killed worker sends no event anymore
    let alive = true
    const task = new Task({
      properties: { name: 'backup run', ...params.jobData },
      skipSubtasksAfterAbort: true,
      onProgress: event => {
        if (alive) {
          // as the listener of the worker's messages in `runBackupWorker()`: an error of the handler is only logged
          try {
            onLog(event)
          } catch {}
        }
      },
    })

    // as a stuck worker (SIGSTOP on the lab): it sends nothing anymore, and the promise does not settle
    worker.stop = () => {
      alive = false
    }

    return new Promise((resolve, reject) => {
      // as `runBackupWorker()` when the worker ends without its result
      worker.end = error => {
        alive = false
        reject(error)
      }

      const run = () => {
        followSignal(opts.signal, () => task.abort())
        followSignal(opts.cleanupSignal, () => {
          task.abort()
          task.abortCleanup()
        })
        task
          .run(async () => {
            const result = await backup(task)
            Task.abortSignal.throwIfAborted()
            return result
          })
          .then(
            result => alive && resolve(result),
            error => alive && reject(error)
          )
      }
      if (delayStart) {
        setImmediate(run)
      } else {
        run()
      }
    })
  }
  return worker
}

// runs a backup with `runInWorker()`, and returns the promise of the run and its root task log once started
function run(app, worker, { signal } = {}) {
  let resolveRoot
  const pRoot = new Promise(resolve => (resolveRoot = resolve))
  const pRun = runInWorker({
    app,
    onRootTaskStart: log => resolveRoot(log),
    onTaskUpdate: (log, event) => handleBackupLog(log, event),
    params: { jobData: { jobId: 'job' } },
    runBackupWorker: worker.runBackupWorker,
    signal,
  })
  // handled later by the test, possibly after it settled
  pRun.catch(noop)
  return { pRoot, pRun }
}

const infos = log => log.infos?.map(({ message, data }) => ({ message, data }))

// the status of every task of a log tree, by name
function statuses(log, result = {}) {
  result[log.properties.name] = log.status
  for (const subtask of log.tasks ?? []) {
    statuses(subtask, result)
  }
  return result
}

describe('runInWorker()', () => {
  describe('abort', () => {
    it('can be aborted by tasks.abort(), which aborts the signal given to the worker', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => waitForAbort(Task.abortSignal) })
      const { pRoot, pRun } = run(app, worker)

      await app.tasks.abort((await pRoot).id)

      assert.equal(worker.opts.signal.aborted, true)
      assert.equal(worker.opts.cleanupSignal.aborted, false)
      await assert.rejects(pRun, { name: 'AbortError' })
    })

    it('ends the run as interrupted, and records who requested the abort', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => waitForAbort(Task.abortSignal) })
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await asUser(app, USER, () => app.tasks.abort(root.id))

      await assert.rejects(pRun, { name: 'AbortError' })
      const log = await app.tasks.get(root.id)
      assert.equal(log.status, 'interrupted')
      assert.deepEqual(infos(log), [
        { message: 'abort requested', data: { type: 'abortRequested', userId: 'user-id' } },
      ])
    })

    it('skips the cleanup, and records who requested it after who aborted', async () => {
      const app = await createApp()
      const worker = createWorker()
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await asUser(app, USER, () => app.tasks.abort(root.id))
      await asUser(app, { id: 'other-user' }, () => app.tasks.abort(root.id, undefined, { skipCleanup: true }))

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.equal(worker.opts.cleanupSignal.aborted, true)
      assert.deepEqual(infos(await app.tasks.get(root.id)), [
        { message: 'abort requested', data: { type: 'abortRequested', userId: 'user-id' } },
        { message: 'cleanup skip requested', data: { type: 'cleanupSkipRequested', userId: 'other-user' } },
      ])
    })

    it('aborts the run and skips its cleanup when the skip comes without a previous abort', async () => {
      const app = await createApp()
      const worker = createWorker()
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await asUser(app, USER, () => app.tasks.abort(root.id, undefined, { skipCleanup: true }))

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.equal(worker.opts.signal.aborted, true)
      assert.equal(worker.opts.cleanupSignal.aborted, true)
      assert.deepEqual(
        infos(await app.tasks.get(root.id)).map(_ => _.data.type),
        ['abortRequested', 'cleanupSkipRequested']
      )
    })

    it('applies and records each request once', async () => {
      const app = await createApp()
      const worker = createWorker()
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await asUser(app, USER, () => app.tasks.abort(root.id))
      await asUser(app, USER, () => app.tasks.abort(root.id))
      await asUser(app, USER, () => app.tasks.abort(root.id, undefined, { skipCleanup: true }))
      // the root task may have ended: a later request is refused by the tasks mixin, or changes nothing
      await asUser(app, USER, () => app.tasks.abort(root.id)).catch(noop)

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.deepEqual(
        infos(await app.tasks.get(root.id)).map(_ => _.data.type),
        ['abortRequested', 'cleanupSkipRequested']
      )
    })

    it('records the abort without a user when it is not requested by a user', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => waitForAbort(Task.abortSignal) })
      const { pRoot, pRun } = run(app, worker)

      await app.tasks.abort((await pRoot).id)

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.deepEqual(infos(await app.tasks.get((await pRoot).id)), [
        { message: 'abort requested', data: { type: 'abortRequested' } },
      ])
    })
  })

  describe('followed signals', () => {
    it('is aborted by the signal of the job run, as jobs.cancelJobRun()', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => waitForAbort(Task.abortSignal) })
      const controller = new AbortController()
      const { pRoot, pRun } = run(app, worker, { signal: controller.signal })

      await pRoot
      asUser(app, USER, () => controller.abort())

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.equal(worker.opts.cleanupSignal.aborted, false)
      assert.deepEqual(infos(await app.tasks.get((await pRoot).id)), [
        { message: 'abort requested', data: { type: 'abortRequested', userId: 'user-id' } },
      ])
    })

    it('is aborted by the task it is called from, as the REST action "run schedule"', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => waitForAbort(Task.abortSignal) })
      const action = new Task({ onProgress: noop })

      await action
        .run(async () => {
          const { pRoot, pRun } = run(app, worker)
          await pRoot
          action.abort()
          await assert.rejects(pRun, { name: 'AbortError' })
        })
        .catch(noop)

      assert.equal(worker.opts.signal.aborted, true)
      assert.equal(worker.opts.cleanupSignal.aborted, false)
    })

    it('skips the cleanup when the cleanup of the task it is called from is skipped', async () => {
      const app = await createApp()
      const worker = createWorker()
      const action = new Task({ onProgress: noop })

      await action
        .run(async () => {
          const { pRoot, pRun } = run(app, worker)
          await pRoot
          action.abort()
          action.abortCleanup()
          await assert.rejects(pRun, { name: 'AbortError' })
        })
        .catch(noop)

      assert.equal(worker.opts.cleanupSignal.aborted, true)
    })

    it('forks no worker when the job run is already cancelled, and records its run task', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => assert.fail('the backup must not run') })
      const { pRoot, pRun } = run(app, worker, { signal: AbortSignal.abort() })

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.equal(worker.opts, undefined, 'runBackupWorker() is not called')
      const log = await app.tasks.get((await pRoot).id)
      assert.deepEqual(log.properties, { name: 'backup run', jobId: 'job' })
      assert.equal(log.status, 'interrupted')
    })

    it('records an abort requested before the first event of the worker once the run task starts', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => waitForAbort(Task.abortSignal), delayStart: true })
      const controller = new AbortController()
      const { pRoot, pRun } = run(app, worker, { signal: controller.signal })

      asUser(app, USER, () => controller.abort())

      await assert.rejects(pRun, { name: 'AbortError' })
      const log = await app.tasks.get((await pRoot).id)
      assert.equal(log.status, 'interrupted')
      assert.deepEqual(infos(log), [
        { message: 'abort requested', data: { type: 'abortRequested', userId: 'user-id' } },
      ])
    })
  })

  describe('kill', () => {
    it('gives the worker the delay of backups.workerKillDelay', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: () => 'done' })

      await run(app, worker).pRun

      assert.equal(worker.opts.killDelay, KILL_DELAY)
    })

    it('never kills the worker when backups.workerKillDelay is 0', async () => {
      const app = await createApp({ killDelay: 0 })
      const worker = createWorker({ backup: () => 'done' })

      await run(app, worker).pRun

      assert.equal(worker.opts.killDelay, undefined)
    })

    it('uses 5 minutes when backups.workerKillDelay is invalid or out of the range of setTimeout()', async () => {
      for (const killDelay of ['5 minuts', -1, 2 ** 31]) {
        const app = await createApp({ killDelay })
        const worker = createWorker({ backup: () => 'done' })

        assert.equal(await run(app, worker).pRun, 'done')
        assert.equal(worker.opts.killDelay, 5 * 60e3, `with ${killDelay}`)
      }
    })

    it('records the kill with a delay that is not a whole number of minutes', async () => {
      const app = await createApp({ killDelay: 90e3 })
      const worker = createWorker()
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await app.tasks.abort(root.id, undefined, { skipCleanup: true })
      worker.opts.onKill()
      worker.end(worker.opts.signal.reason)

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.equal(
        infos(await app.tasks.get(root.id)).at(-1).message,
        'backup worker killed: nothing received from it for 90 seconds after the skip of the cleanup'
      )
    })

    it('records the kill', async () => {
      const app = await createApp()
      const worker = createWorker()
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await app.tasks.abort(root.id, undefined, { skipCleanup: true })
      worker.opts.onKill()
      worker.end(worker.opts.signal.reason)

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.deepEqual(infos(await app.tasks.get(root.id)), [
        { message: 'abort requested', data: { type: 'abortRequested' } },
        { message: 'cleanup skip requested', data: { type: 'cleanupSkipRequested' } },
        {
          message: 'backup worker killed: nothing received from it for 5 minutes after the skip of the cleanup',
          data: { type: 'workerKilled', delay: KILL_DELAY },
        },
      ])
    })
  })

  describe('end of the worker without its result', () => {
    // a backup with a VM task that has ended, and one still running
    const backupWithVms = async () => {
      await Task.run({ properties: { name: 'VM 1' } }, noop)
      await Task.run({ properties: { name: 'VM 2' } }, () =>
        Task.run({ properties: { name: 'transfer' } }, () => new Promise(noop))
      )
    }

    it('ends the run task and the tasks left open as interrupted when the worker was killed on abort', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: backupWithVms })
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      // VM 1 has ended, and the transfer of VM 2 runs
      await nextMacrotask()
      await app.tasks.abort(root.id, undefined, { skipCleanup: true })
      worker.end(worker.opts.signal.reason)

      await assert.rejects(pRun, error => error === worker.opts.signal.reason)
      assert.deepEqual(statuses(await app.tasks.get(root.id)), {
        'backup run': 'interrupted',
        'VM 1': 'success',
        'VM 2': 'interrupted',
        transfer: 'interrupted',
      })
    })

    it('ends as interrupted the tasks of a worker killed on abort that never received the abort', async () => {
      const app = await createApp()
      // the worker hangs in its cleanup: the cleanup subtask runs, and the worker receives nothing more
      const worker = createWorker({
        backup: async () => {
          await waitForAbort(Task.abortSignal)
          await Task.run({ properties: { name: 'clean-vm' }, cleanup: true }, () => new Promise(noop))
        },
      })
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await app.tasks.abort(root.id)
      await nextMacrotask()
      // stopped before the skip of the cleanup reaches it: `clean-vm` never gets `abortionRequested`
      worker.stop()
      await app.tasks.abort(root.id, undefined, { skipCleanup: true })
      worker.end(worker.opts.signal.reason)

      await assert.rejects(pRun, error => error === worker.opts.signal.reason)
      const log = await app.tasks.get(root.id)
      assert.equal(log.tasks[0].abortionRequestedAt, undefined, 'the cleanup subtask never received the abort')
      assert.deepEqual(statuses(log), { 'backup run': 'interrupted', 'clean-vm': 'interrupted' })
    })

    it('ends the run task and the tasks left open as failed when the worker was killed by something else', async () => {
      const app = await createApp()
      const worker = createWorker({ backup: backupWithVms })
      const { pRoot, pRun } = run(app, worker)

      const root = await pRoot
      await nextMacrotask()
      const error = Object.assign(new Error('backup worker killed by SIGKILL'), { exitCode: null, signal: 'SIGKILL' })
      worker.end(error)

      await assert.rejects(pRun, error)
      const log = await app.tasks.get(root.id)
      assert.deepEqual(statuses(log), {
        'backup run': 'failure',
        'VM 1': 'success',
        'VM 2': 'failure',
        transfer: 'failure',
      })
      assert.equal(log.result.message, 'backup worker killed by SIGKILL')
    })

    it('ends the run task and the tasks left open as interrupted when the worker was stopped with xo-server', async () => {
      for (const signal of ['SIGTERM', 'SIGINT']) {
        const app = await createApp()
        const worker = createWorker({ backup: backupWithVms })
        const { pRoot, pRun } = run(app, worker)

        const root = await pRoot
        await nextMacrotask()
        const error = Object.assign(new Error(`backup worker killed by ${signal}`), { exitCode: null, signal })
        worker.end(error)

        await assert.rejects(pRun, error)
        const log = await app.tasks.get(root.id)
        assert.deepEqual(statuses(log), {
          'backup run': 'interrupted',
          'VM 1': 'success',
          'VM 2': 'interrupted',
          transfer: 'interrupted',
        })
        assert.equal(log.result.message, `backup worker killed by ${signal}`)
      }
    })

    // the worker is killed after the end of its run task, before sending its result
    const killAfterRootEnd = worker => {
      const { runBackupWorker } = worker
      worker.runBackupWorker = (params, onLog, opts) => {
        const killed = () => {
          throw new Error('backup worker killed by SIGKILL')
        }
        return runBackupWorker(params, onLog, opts).then(killed, killed)
      }
      return worker
    }

    it('keeps the log of a run task that has ended with success, and returns its result', async () => {
      const app = await createApp()
      const worker = killAfterRootEnd(createWorker({ backup: () => 'done' }))
      const { pRoot, pRun } = run(app, worker)

      assert.equal(await pRun, 'done')
      assert.equal((await app.tasks.get((await pRoot).id)).status, 'success')
    })

    it('returns the result of a run task that has ended with success when its log is skipped', async () => {
      const app = await createApp()
      const worker = killAfterRootEnd(
        createWorker({
          backup: async () => {
            await Task.run({ properties: { name: 'VM 1' } }, () => {
              throw new Error('no disks found')
            }).catch(noop)
            return 'done'
          },
        })
      )
      const { pRoot, pRun } = run(app, worker)

      assert.equal(await pRun, 'done')
      assert.equal((await app.tasks.get((await pRoot).id)).status, 'skipped')
    })

    it('throws the error of a run task that has ended with failure', async () => {
      const app = await createApp()
      const error = new Error('the backup failed')
      const worker = killAfterRootEnd(
        createWorker({
          backup: () => {
            throw error
          },
        })
      )
      const { pRoot, pRun } = run(app, worker)

      await assert.rejects(pRun, error)
      const log = await app.tasks.get((await pRoot).id)
      assert.equal(log.status, 'failure')
      assert.equal(log.result.message, 'the backup failed')
    })

    it('throws without ending anything when the run task never started', async () => {
      const app = await createApp()
      const error = new Error('backup worker exited with code 1 before the end of the backup')
      const worker = {
        runBackupWorker: async () => {
          throw error
        },
      }

      await assert.rejects(run(app, worker).pRun, error)
    })
  })

  it('does not affect another run', async () => {
    const app = await createApp()
    const worker1 = createWorker({ backup: () => waitForAbort(Task.abortSignal) })
    const worker2 = createWorker({ backup: () => nextMacrotask().then(() => 'done') })
    const run1 = run(app, worker1)
    const run2 = run(app, worker2)

    await app.tasks.abort((await run1.pRoot).id, undefined, { skipCleanup: true })

    await assert.rejects(run1.pRun, { name: 'AbortError' })
    assert.equal(await run2.pRun, 'done')
    assert.equal(worker2.opts.signal.aborted, false)
    assert.equal(worker2.opts.cleanupSignal.aborted, false)
  })
})
