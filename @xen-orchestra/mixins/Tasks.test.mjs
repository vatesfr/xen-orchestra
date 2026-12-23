import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'

import Tasks from './Tasks.mjs'
import { Task } from '@vates/task'
import { forbiddenOperation, noSuchObject } from 'xo-common/api-errors.js'

// runs fn with the logs sent to `logs` instead of the current transport
async function withLogs(fn) {
  const symbol = Symbol.for('@xen-orchestra/log')
  const previous = global[symbol]
  const logs = []
  global[symbol] = log => logs.push(log)
  try {
    await fn(logs)
  } finally {
    global[symbol] = previous
  }
}

function makeApp() {
  const listeners = {}
  const hooks = {
    on(name, fn) {
      listeners[name] = fn
      return hooks
    },
  }

  const data = new Map()
  const puts = []
  const pending = []
  const failing = new Set()
  const failingGets = new Set()
  const heldGets = new Map()
  // listed by createReadStream but missing from the store, as if deleted right after being listed
  const listedOnly = new Map()
  const store = {
    async get(id) {
      const held = heldGets.get(id)
      if (held !== undefined) {
        heldGets.delete(id)
        await held
      }
      if (failingGets.delete(id)) {
        throw new Error(`read of ${id} failed`)
      }
      if (!data.has(id)) {
        throw Object.assign(new Error(`no such task ${id}`), { type: 'NotFoundError' })
      }
      return structuredClone(data.get(id))
    },
    async put(id, value) {
      puts.push(id)
      const snapshot = structuredClone(value)
      if (pending.length !== 0 && pending[0].id === id) {
        await pending.shift().promise
      }
      if (failing.delete(id)) {
        throw new Error(`write of ${id} failed`)
      }
      data.set(id, snapshot)
    },
    async del(id, cb) {
      data.delete(id)
      cb?.()
    },
    async *iterator() {
      yield* [...data].map(([key, value]) => [key, structuredClone(value)])
    },
    createReadStream({ reverse = false } = {}) {
      const entries = [...data, ...listedOnly].map(([key, value]) => ({ key, value: structuredClone(value) }))
      return Readable.from(reverse ? entries.reverse() : entries)
    },
    close() {},
  }

  const app = {
    hooks,
    config: { getOptional: () => undefined, getOptionalDuration: () => undefined },
    getStore: async () => store,
  }

  return {
    app,
    data,
    puts,
    // the next put of `id` fails
    failPut(id) {
      failing.add(id)
    },
    // the next get of `id` fails with an error other than NotFoundError
    failGet(id) {
      failingGets.add(id)
    },
    // createReadStream lists `id` although the store does not have it, as if it was deleted right after being listed
    listDeleted(id, value) {
      listedOnly.set(id, value)
    },
    // the next get of `id` waits until the returned function is called, then reads the store
    holdGet(id) {
      let release
      heldGets.set(id, new Promise(resolve => (release = resolve)))
      return () => release()
    },
    holdPut(id) {
      let release
      const promise = new Promise(resolve => (release = resolve))
      pending.push({ id, promise })
      return () => release()
    },
    // runs the `start` hook, which loads the store
    async start() {
      await listeners.start()
    },
  }
}

const flush = () => sleep(10)

describe('Tasks', () => {
  it('persists an internal task run with success', async () => {
    const fake = makeApp()
    const tasks = new Tasks(fake.app)
    await fake.start()

    const task = tasks.create({ name: 'smoke test' })
    await task.run(() => 'ok')
    await flush()

    const log = fake.data.get(task.id)
    assert.equal(log.status, 'success')
    assert.equal(log.result, 'ok')
    assert.ok(log.end >= log.start && log.end <= Date.now(), `unexpected end: ${log.end}`)
  })

  it('persists the final state of a failed external root task whose end hook throws', async () => {
    const fake = makeApp()
    const tasks = new Tasks(fake.app)
    await fake.start()

    const onRootTaskEnd = log => {
      if (log.status === 'failure') {
        throw log.result ?? new Error('backup task failed with undefined error')
      }
    }
    const updates = []
    const onTaskUpdate = (log, event) => updates.push(`${event.type}:${log.status}`)
    const onLogFct = tasks.createExternalProgressHandler({ onRootTaskEnd, onTaskUpdate })

    const id = 'external-root'
    const timestamp = Date.now()
    onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
    await flush()

    assert.throws(
      () => onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'failure', result: new Error('no remote') }),
      /no remote/
    )
    await flush()

    const log = fake.data.get(id)
    assert.equal(log.status, 'failure')
    assert.equal(log.end, timestamp + 1)
    assert.deepEqual(updates, ['start:pending', 'end:failure'])
  })

  describe('watch and live logs', () => {
    const finalState = (tasks, id) =>
      new Promise((resolve, reject) => {
        tasks
          .watch(id, log => {
            if (log.status !== 'pending') {
              resolve(log)
            }
          })
          .catch(reject)
      })

    const recordStates = async (tasks, id) => {
      const states = []
      await tasks.watch(id, log => states.push(log.status))
      await flush()
      return states
    }

    it('watches an internal task created but not started', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'not started yet' })
      const pFinal = finalState(tasks, task.id)
      await task.run(() => 'ok')

      assert.equal((await pFinal).status, 'success')
    })

    it('watches an external task right after its first event, before it is persisted', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-1'
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })

      const pFinal = finalState(tasks, id) // no flush: the start is not persisted yet
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

      assert.equal((await pFinal).status, 'success')
    })

    it('watches a running external task until it ends', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-2'
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      await flush()

      const pFinal = finalState(tasks, id)
      await flush()
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

      assert.equal((await pFinal).status, 'success')
    })

    it('answers at once with the final state of an internal task whose final write is held', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'held write' })
      const release = fake.holdPut(task.id)
      await task.run(() => 'ok')
      await flush()

      assert.equal(fake.data.get(task.id), undefined)
      assert.equal((await finalState(tasks, task.id)).status, 'success')

      release()
      await flush()
      assert.equal(fake.data.get(task.id).status, 'success')
    })

    it('answers at once with the final state of an external task whose final write is held', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-held'
      const releaseStart = fake.holdPut(id)
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      await flush()

      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
      assert.equal((await finalState(tasks, id)).status, 'success')

      releaseStart()
      await flush()
      assert.equal(fake.data.get(id).status, 'success')
    })

    it('keeps a live task answerable when an end arrives while an earlier state is being written', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-b1'
      const releaseStart = fake.holdPut(id) // 1st write: the pending start state
      const releaseFinal = fake.holdPut(id) // 2nd write: the final state
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      await flush()

      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
      await flush()

      releaseStart()
      await flush()

      assert.equal(fake.data.get(id).status, 'pending')
      assert.equal((await finalState(tasks, id)).status, 'success')

      releaseFinal()
      await flush()
      assert.equal(fake.data.get(id).status, 'success')
    })

    it('answers a finished task once from the store', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'finished' })
      await task.run(() => 'ok')
      await flush()

      assert.deepEqual(await recordStates(tasks, task.id), ['success'])
    })

    const waitLikeRestApi = async (tasks, id) => {
      let resolveWait
      const promise = new Promise(resolve => (resolveWait = resolve))
      const stopWatch = await tasks.watch(id, task => {
        if (task.status !== 'pending') {
          stopWatch()
          resolveWait(task)
        }
      })
      return promise
    }

    it('does not call the watcher of a finished task once it was stopped', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id: 'live-final', timestamp, properties: { name: 'backup run' } })
      onLogFct({ type: 'end', id: 'live-final', timestamp: timestamp + 1, status: 'success', result: 'done' })
      const task = tasks.create({ name: 'stored' })
      await task.run(() => 'ok')
      await flush()

      // final state of a task already stored, and of a live task whose final write is not done yet
      const calls = []
      const stopStored = await tasks.watch(task.id, () => calls.push('stored'))
      stopStored()
      const release = fake.holdPut('live-again')
      onLogFct({ type: 'start', id: 'live-again', timestamp, properties: { name: 'backup run' } })
      onLogFct({ type: 'end', id: 'live-again', timestamp: timestamp + 1, status: 'success', result: 'done' })
      const stopLive = await tasks.watch('live-again', () => calls.push('live'))
      stopLive()
      await flush()
      release()
      await flush()

      assert.deepEqual(calls, [])
    })

    it('REST-style wait resolves on a running external task', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-rest-1'
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      await flush()

      const pWait = waitLikeRestApi(tasks, id)
      await flush()
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

      assert.equal((await pWait).status, 'success')
    })

    it('REST-style wait resolves at once on an external task that is already final', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-rest-2'
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

      assert.equal((await waitLikeRestApi(tasks, id)).status, 'success')
    })

    it('keeps persisting and notifying after a watcher throws', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const broken = tasks.create({ name: 'broken watcher' })
      tasks.on(broken.id, () => {
        throw new Error('watcher boom')
      })
      await broken.run(() => 'ok')
      await flush()
      assert.equal(fake.data.get(broken.id).status, 'success')

      const other = tasks.create({ name: 'later task' })
      const pOther = finalState(tasks, other.id)
      await other.run(() => 'ok')
      assert.equal((await pOther).status, 'success')
      await flush()
      assert.equal(fake.data.get(other.id).status, 'success')
    })

    it('notifies watchers of a clear-on-success task before deleting its log', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'clear on success' }, { clearLogOnSuccess: true })
      const pFinal = finalState(tasks, task.id)
      await task.run(() => 'ok')

      assert.equal((await pFinal).status, 'success')
      await flush()
      assert.equal(fake.data.has(task.id), false)
    })

    it('keeps the log of a failed clear-on-success task and notifies its failure', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'clear on success, fails' }, { clearLogOnSuccess: true })
      const pFinal = finalState(tasks, task.id)
      await assert.rejects(
        task.run(() => Promise.reject(new Error('boom'))),
        /boom/
      )

      assert.equal((await pFinal).status, 'failure')
      await flush()
      assert.equal(fake.data.get(task.id).status, 'failure')
    })

    it('sends remove once the stored log of a clear-on-success task is deleted', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const removed = []
      tasks.on('remove', log => removed.push(log.id))
      const task = tasks.create({ name: 'clear on success' }, { clearLogOnSuccess: true })
      await task.run(async () => {
        await flush()
        assert.equal(fake.data.get(task.id).status, 'pending')
        return 'ok'
      })
      await flush()

      assert.deepEqual(removed, [task.id])
      assert.equal(fake.data.has(task.id), false)
    })

    it('sends neither update nor remove for a clear-on-success task that ends before its first write', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const events = []
      tasks.on('update', log => events.push(`update ${log.id}`))
      tasks.on('remove', log => events.push(`remove ${log.id}`))
      const task = tasks.create({ name: 'clear on success' }, { clearLogOnSuccess: true })
      await task.run(() => 'ok')
      await flush()

      assert.deepEqual(fake.puts, [])
      assert.deepEqual(events, [])
    })

    it('calls the hooks of a handler without options as before, for a successful task', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const calls = []
      const onLogFct = tasks.createExternalProgressHandler({
        onRootTaskStart: (log, event) => calls.push(['start', log.id, event.type]),
        onRootTaskEnd: (log, event) => calls.push(['end', log.id, event.type, log.status]),
        onTaskUpdate: (log, event) => calls.push(['update', event.type]),
      })

      const id = 'ext-hooks'
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
      await flush()

      assert.deepEqual(calls, [
        ['start', id, 'start'],
        ['update', 'start'],
        ['end', id, 'end', 'success'],
        ['update', 'end'],
      ])
      assert.equal(fake.data.get(id).status, 'success')
    })

    it('calls the abort option of a running external task with the reason', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const reasons = []
      const onLogFct = tasks.createExternalProgressHandler({ abort: reason => reasons.push(reason) })

      const id = 'ext-abort'
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })

      await tasks.abort(id, 'user request')
      assert.deepEqual(reasons, ['user request'])
    })

    it('passes skipCleanup to the abort option of a running external task', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const calls = []
      const onLogFct = tasks.createExternalProgressHandler({
        abort: (reason, options) => calls.push([reason, options]),
      })

      const id = 'ext-skip-cleanup'
      onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })

      await tasks.abort(id, undefined, { skipCleanup: true })
      assert.deepEqual(calls, [[undefined, { skipCleanup: true }]])
    })

    it('does not ask an external task to skip its cleanup unless told to', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const options = []
      const onLogFct = tasks.createExternalProgressHandler({ abort: (reason, opts) => options.push(opts) })

      const id = 'ext-no-skip-cleanup'
      onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })

      await tasks.abort(id)
      await tasks.abort(id, 'user request', {})
      assert.deepEqual(
        options.map(_ => _?.skipCleanup === true),
        [false, false]
      )
    })

    it('does not call the abort option with skipCleanup after the external task ended', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const calls = []
      const onLogFct = tasks.createExternalProgressHandler({ abort: () => calls.push('abort') })

      const id = 'ext-skip-cleanup-after-end'
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

      await assert.rejects(tasks.abort(id, undefined, { skipCleanup: true }))
      assert.deepEqual(calls, [])
    })

    it('aborts an internal task, then its cleanup, when skipCleanup is set', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'cleanup test' }, { abortable: true })
      const states = []
      await task.run(async () => {
        const abortSignal = Task.abortSignal
        const cleanupSignal = Task.cleanupSignal
        await tasks.abort(task.id, undefined, { skipCleanup: true })
        states.push([abortSignal.aborted, cleanupSignal.aborted])
      })

      assert.deepEqual(states, [[true, true]])
    })

    it('only aborts an internal task when skipCleanup is not set', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'abort test' }, { abortable: true })
      const states = []
      await task.run(async () => {
        const abortSignal = Task.abortSignal
        const cleanupSignal = Task.cleanupSignal
        await tasks.abort(task.id)
        states.push([abortSignal.aborted, cleanupSignal.aborted])
      })

      assert.deepEqual(states, [[true, false]])
    })

    it('aborts the cleanup of an internal task that was aborted before, when skipCleanup is set', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'escalation test' }, { abortable: true })
      const states = []
      await task.run(async () => {
        const cleanupSignal = Task.cleanupSignal
        await tasks.abort(task.id)
        states.push(cleanupSignal.aborted)
        await tasks.abort(task.id, undefined, { skipCleanup: true })
        states.push(cleanupSignal.aborted)
      })

      assert.deepEqual(states, [false, true])
    })

    it('does not call the abort option after the external task ended', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const calls = []
      const onLogFct = tasks.createExternalProgressHandler({ abort: () => calls.push('abort') })

      const id = 'ext-abort-after-end'
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

      await assert.rejects(tasks.abort(id, 'late'))
      assert.deepEqual(calls, [])
    })

    describe('handler.end()', () => {
      const startRootAndChild = (onLogFct, id, timestamp) => {
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct({
          type: 'start',
          id: `${id}-child`,
          parentId: id,
          timestamp: timestamp + 1,
          properties: { name: 'vm' },
        })
      }

      it('ends open subtasks and the root as interrupted with the reason, and notifies watchers', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        startRootAndChild(onLogFct, 'root-end', timestamp)

        const pFinal = finalState(tasks, 'root-end')
        const before = Date.now()
        onLogFct.end({ reason: 'source lost' })
        const after = Date.now()

        const final = await pFinal
        assert.equal(final.status, 'interrupted')
        assert.equal(final.result, 'source lost')
        assert.ok(final.end >= before && final.end <= after, `unexpected end: ${final.end}`)

        await flush()
        const stored = fake.data.get('root-end')
        assert.equal(stored.status, 'interrupted')
        assert.equal(stored.tasks[0].status, 'interrupted')
        assert.equal(stored.tasks[0].result, 'source lost')
      })

      it('persists the status left by the caller hooks on end, not the requested one', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler({
          onTaskUpdate: (log, event) => {
            if (event.type === 'end' && log.$root === log) {
              log.status = 'failure'
            }
          },
        })
        const timestamp = Date.now()
        onLogFct({ type: 'start', id: 'root-rewrite', timestamp, properties: { name: 'backup run' } })
        onLogFct.end({ status: 'interrupted', reason: 'source lost' })
        await flush()

        assert.equal(fake.data.get('root-rewrite').status, 'failure')
      })

      it('ends the open tasks with the given status', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        startRootAndChild(onLogFct, 'root-status', Date.now())
        onLogFct.end({ status: 'failure', reason: 'source lost' })
        await flush()

        const stored = fake.data.get('root-status')
        assert.equal(stored.status, 'failure')
        assert.equal(stored.result, 'source lost')
        assert.equal(stored.tasks[0].status, 'failure')
      })

      it('changes nothing when called before the start or after the end', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        onLogFct.end()

        const id = 'root-noop'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
        onLogFct.end()
        await flush()

        assert.equal(fake.data.get(id).status, 'success')
        assert.equal(fake.data.get(id).result, 'done')
      })

      it('drops events sent after end() without throwing', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const id = 'root-after'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct.end({ reason: 'source lost' })

        assert.doesNotThrow(() => onLogFct({ type: 'info', id, timestamp: timestamp + 2, message: 'late' }))
        await flush()
        assert.equal(fake.data.get(id).status, 'interrupted')
        assert.equal(fake.data.get(id).infos, undefined)
      })

      it('warns only for the first event sent after end()', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const id = 'root-after-warn'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct.end({ reason: 'source lost' })

        await withLogs(logs => {
          for (let i = 0; i < 3; ++i) {
            onLogFct({ type: 'info', id, timestamp: timestamp + 2 + i, message: 'late' })
          }
          const warnings = logs.filter(log =>
            log.message.startsWith('event received after the external task was ended')
          )
          assert.equal(warnings.length, 1)
        })
      })

      it('no longer calls the abort option once ended with end()', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const calls = []
        const onLogFct = tasks.createExternalProgressHandler({ abort: () => calls.push('abort') })
        const id = 'root-abort-end'
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })
        onLogFct.end({ reason: 'source lost' })

        await assert.rejects(tasks.abort(id, 'late'))
        assert.deepEqual(calls, [])
      })

      it('does not track a subtask start rejected for an unknown parent', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const id = 'root-bad-child'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        assert.throws(() =>
          onLogFct({ type: 'start', id: 'orphan', parentId: 'missing', timestamp: timestamp + 1, properties: {} })
        )

        assert.doesNotThrow(() => onLogFct.end({ reason: 'source lost' }))
        await flush()
        assert.equal(fake.data.get(id).status, 'interrupted')
      })

      it('ends every open task even if the root end hook throws, then rethrows the error', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler({
          onRootTaskEnd: () => {
            throw new Error('hook boom')
          },
        })
        const timestamp = Date.now()
        startRootAndChild(onLogFct, 'root-hook', timestamp)

        assert.throws(() => onLogFct.end({ reason: 'source lost' }), /hook boom/)
        await flush()

        const stored = fake.data.get('root-hook')
        assert.equal(stored.status, 'interrupted')
        assert.equal(stored.tasks[0].status, 'interrupted')
      })

      it('throws the root end hook error, not an earlier subtask hook error', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler({
          onRootTaskEnd: () => {
            throw new Error('root hook boom')
          },
          onTaskUpdate: (log, event) => {
            if (event.type === 'end' && log.$root !== log) {
              throw new Error('child hook boom')
            }
          },
        })
        const timestamp = Date.now()
        startRootAndChild(onLogFct, 'root-wins', timestamp)

        assert.throws(() => onLogFct.end({ reason: 'source lost' }), /root hook boom/)
        await flush()

        const stored = fake.data.get('root-wins')
        assert.equal(stored.status, 'interrupted')
        assert.equal(stored.tasks[0].status, 'interrupted')
      })

      it('does not warn when the update hook rethrows the Error given as the reason of a failure', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        // like forwardResult() and handleBackupLog() of backups: both throw the result of a failed root task
        const forwardResult = log => {
          if (log.status === 'failure') {
            throw log.result
          }
        }
        const onLogFct = tasks.createExternalProgressHandler({
          onRootTaskEnd: forwardResult,
          onTaskUpdate: (log, event) => {
            if (event.type === 'end' && log.$root === log) {
              forwardResult(log)
            }
          },
        })
        const id = 'root-end-error-reason'
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })

        await withLogs(logs => {
          assert.throws(() => onLogFct.end({ status: 'failure', reason: new Error('worker killed') }), {
            message: 'worker killed',
          })
          const warnings = logs.filter(log => log.message.startsWith('failure in task update hook'))
          assert.equal(warnings.length, 0)
        })
        await flush()
        assert.equal(fake.data.get(id).status, 'failure')
        assert.equal(fake.data.get(id).result.message, 'worker killed')
      })

      it('ends the open tasks of a root still open when another root of the same source ended', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        onLogFct({ type: 'start', id: 'first-root', timestamp, properties: { name: 'backup run' } })
        startRootAndChild(onLogFct, 'second-root', timestamp)
        onLogFct({ type: 'end', id: 'first-root', timestamp: timestamp + 2, status: 'success', result: 'done' })

        onLogFct.end({ reason: 'source lost' })
        await flush()

        assert.equal(fake.data.get('first-root').status, 'success')
        const stored = fake.data.get('second-root')
        assert.equal(stored.status, 'interrupted')
        assert.equal(stored.tasks[0].status, 'interrupted')
      })

      it('ends the subtasks before their parent', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const ended = []
        const onLogFct = tasks.createExternalProgressHandler({
          onTaskUpdate: (log, event) => {
            if (event.type === 'end') {
              ended.push(log.id)
            }
          },
        })
        const timestamp = Date.now()
        const start = (id, parentId) => onLogFct({ type: 'start', id, parentId, timestamp, properties: { name: id } })
        start('nested-root')
        start('vm', 'nested-root')
        start('export', 'vm')
        start('other-vm', 'nested-root')
        onLogFct.end({ reason: 'source lost' })

        assert.equal(ended.length, 4)
        const assertEndsBefore = (subtask, parent) =>
          assert.ok(ended.indexOf(subtask) < ended.indexOf(parent), `unexpected order: ${ended.join(', ')}`)
        assertEndsBefore('export', 'vm')
        assertEndsBefore('vm', 'nested-root')
        assertEndsBefore('other-vm', 'nested-root')
      })
    })

    describe('real caller shapes of a failing root task', () => {
      const failingRootEnd = log => {
        if (log.status === 'failure') {
          throw new Error('hook boom')
        }
      }

      it('in-process Task.run with onProgress: ends failure, watcher resolves, run rejects', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const ids = []
        const onLogFct = tasks.createExternalProgressHandler({
          onRootTaskStart: log => ids.push(log.id),
          onRootTaskEnd: failingRootEnd,
        })

        await assert.rejects(
          Task.run({ properties: { name: 'backup run' }, onProgress: onLogFct }, () =>
            Promise.reject(new Error('job failed'))
          ),
          /job failed|hook boom/
        )
        const [id] = ids
        await flush()

        assert.equal(fake.data.get(id).status, 'failure')
        assert.equal((await finalState(tasks, id)).status, 'failure')
      })

      it('proxy-like for-await feed: ends failure, watcher resolves, loop rejects with the hook error', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'proxy-root'
        const timestamp = Date.now()
        async function* logsStream() {
          yield { type: 'start', id, timestamp, properties: { name: 'backup run' } }
          await sleep(10) // a stream delivers the end later
          yield { type: 'end', id, timestamp: timestamp + 1, status: 'failure', result: new Error('job failed') }
        }

        const onLogFct = tasks.createExternalProgressHandler({ onRootTaskEnd: failingRootEnd })
        let pFinal
        await assert.rejects(
          (async () => {
            for await (const log of logsStream()) {
              onLogFct(log)
              if (log.type === 'start') {
                pFinal = finalState(tasks, id)
              }
            }
          })(),
          /hook boom/
        )

        assert.equal((await pFinal).status, 'failure')
        await flush()
        assert.equal(fake.data.get(id).status, 'failure')
      })

      it('worker-like feed that logs the errors of the handler: ends failure, watcher resolves, no throw', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'worker-root'
        const timestamp = Date.now()
        const errors = []
        const onLogFct = tasks.createExternalProgressHandler({ onRootTaskEnd: failingRootEnd })
        const feedWorkerEvent = event => {
          try {
            onLogFct(event)
          } catch (error) {
            errors.push(error)
          }
        }

        feedWorkerEvent({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        await flush()
        const pFinal = finalState(tasks, id)
        feedWorkerEvent({
          type: 'end',
          id,
          timestamp: timestamp + 1,
          status: 'failure',
          result: new Error('job failed'),
        })

        assert.equal((await pFinal).status, 'failure')
        assert.equal(errors.length, 1)
        assert.match(errors[0].message, /hook boom/)
        await flush()
        assert.equal(fake.data.get(id).status, 'failure')
      })
    })

    describe('edge cases', () => {
      it('notifies every watcher of a task even if an earlier listener throws', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'throwing first listener' })
        tasks.on(task.id, () => {
          throw new Error('first listener boom')
        })
        const pFinal = finalState(tasks, task.id)
        await task.run(() => 'ok')

        const result = await Promise.race([pFinal, sleep(200).then(() => 'timeout')])
        assert.equal(result.status, 'success')
      })

      it('REST-style wait resolves when the final state is flushed before its await returns', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-tdz'
        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        await flush()

        // from a macrotask (not a promise continuation), the watch registers while the task is pending, then the end
        // is buffered at once: the flush (nextTick) runs before the await of the watcher returns
        const { p: pWait } = await new Promise(resolve =>
          setImmediate(() => {
            const p = waitLikeRestApi(tasks, id)
            onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
            resolve({ p })
          })
        )

        const result = await Promise.race([pWait, sleep(200).then(() => 'timeout')])
        assert.equal(result.status, 'success')
      })

      it('throws the root end error, not the update hook error, and not again on a later event', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler({
          onRootTaskEnd: () => {
            throw new Error('root end boom')
          },
          onTaskUpdate: (log, event) => {
            if (event.type === 'end' && log.$root === log) {
              throw new Error('update boom')
            }
          },
        })
        const id = 'root-both-throw'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'start', id: `${id}-child`, parentId: id, timestamp, properties: { name: 'vm' } })

        await withLogs(logs => {
          assert.throws(
            () => onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'failure', result: 'x' }),
            /root end boom/
          )
          // the update hook threw another error: it is logged
          const warnings = logs.filter(log => log.message.startsWith('failure in task update hook'))
          assert.equal(warnings.length, 1)
        })
        assert.doesNotThrow(() =>
          onLogFct({ type: 'end', id: `${id}-child`, timestamp: timestamp + 2, status: 'success' })
        )
      })

      it('does not warn when the update hook rethrows the error of the root end hook', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        // like forwardResult() and handleBackupLog() of backups: both throw the result of a failed root task
        const forwardResult = log => {
          if (log.status === 'failure') {
            throw log.result
          }
        }
        const onLogFct = tasks.createExternalProgressHandler({
          onRootTaskEnd: forwardResult,
          onTaskUpdate: (log, event) => {
            if (event.type === 'end' && log.$root === log) {
              forwardResult(log)
            }
          },
        })
        const id = 'root-same-error'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })

        // a proxy or a worker sends the error of the task serialized
        const result = { message: 'job failed' }
        await withLogs(logs => {
          assert.throws(
            () => onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'failure', result }),
            error => error === result
          )
          const warnings = logs.filter(log => log.message.startsWith('failure in task update hook'))
          assert.equal(warnings.length, 0)
        })
      })

      it('ignores the end of a subtask whose start was rejected for an unknown parent', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const id = 'root-orphan-end'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        assert.throws(() =>
          onLogFct({ type: 'start', id: 'orphan', parentId: 'missing', timestamp: timestamp + 1, properties: {} })
        )

        assert.doesNotThrow(() => onLogFct({ type: 'end', id: 'orphan', timestamp: timestamp + 2, status: 'success' }))
        await flush()
        assert.equal(fake.data.get(id).status, 'pending')
      })

      it('persists an event buffered while a flush ends, whatever the timing', async () => {
        // the end is fed after a varying number of microtasks once the first write returned: one of them falls
        // between the last check of the buffer and the end of the flush
        for (let depth = 0; depth < 30; depth++) {
          const fake = makeApp()
          const tasks = new Tasks(fake.app)
          await fake.start()

          const id = `ext-gap-${depth}`
          const onLogFct = tasks.createExternalProgressHandler()
          const release = fake.holdPut(id)
          const timestamp = Date.now()
          onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
          await flush()

          release()
          for (let i = 0; i < depth; i++) {
            await null
          }
          onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
          await flush()

          assert.equal(fake.data.get(id)?.status, 'success', `end fed after ${depth} microtasks`)
        }
      })

      it('get() answers a live task before its first write', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-not-written'
        const onLogFct = tasks.createExternalProgressHandler()
        const release = fake.holdPut(id)
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })
        await flush()
        assert.equal(fake.data.has(id), false)

        const log = await tasks.get(id)
        assert.equal(log.status, 'pending')
        assert.equal(log.properties.name, 'backup run')

        // a copy: changing it does not change the live task
        log.status = 'changed'
        assert.equal((await tasks.get(id)).status, 'pending')

        release()
        await flush()
      })

      it('handler.end() does nothing once the root ended, even with subtasks left open by the source', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const updates = []
        const onLogFct = tasks.createExternalProgressHandler({
          onTaskUpdate: (log, event) => updates.push(`${log.id}:${event.type}`),
        })
        const id = 'root-left-child-open'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'start', id: `${id}-child`, parentId: id, timestamp, properties: { name: 'vm' } })
        onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
        await flush()
        updates.length = 0

        onLogFct.end()
        await flush()

        assert.deepEqual(updates, [])
        const log = fake.data.get(id)
        assert.equal(log.status, 'success')
        assert.equal(log.tasks[0].status, 'pending')
      })
    })

    it('keeps answering with the final state when its write to the store failed', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const id = 'ext-write-fails'
      const onLogFct = tasks.createExternalProgressHandler()
      const timestamp = Date.now()
      onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
      await flush()

      fake.failPut(id)
      onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
      await flush()

      // the store keeps the stale pending state: the answer must come from the live log
      assert.equal(fake.data.get(id).status, 'pending')
      const result = await Promise.race([finalState(tasks, id), sleep(200).then(() => 'timeout')])
      assert.equal(result.status, 'success')
    })

    describe('first event arriving while the store is read', () => {
      it('get() answers the live task instead of noSuchObject', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-get-race'
        const onLogFct = tasks.createExternalProgressHandler()
        const release = fake.holdGet(id)
        const pGet = tasks.get(id)

        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })
        release()

        assert.equal((await pGet).status, 'pending')
      })

      it('watch() follows the live task until it ends', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-watch-race'
        const onLogFct = tasks.createExternalProgressHandler()
        const release = fake.holdGet(id)
        let resolveFinal
        const pFinal = new Promise(resolve => (resolveFinal = resolve))
        const pStop = tasks.watch(id, log => {
          if (log.status !== 'pending') {
            resolveFinal(log)
          }
        })

        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        release()
        const stop = await pStop

        onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
        const result = await Promise.race([pFinal, sleep(200).then(() => 'timeout')])
        stop()
        assert.equal(result.status, 'success')
      })
    })

    it('get() copies a live log that holds a circular value, as the store saves it', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      const task = tasks.create({ name: 'circular info' })
      const log = await task.run(async () => {
        const data = { name: 'circular' }
        data.self = data
        task.info('msg', data)
        return tasks.get(task.id)
      })

      assert.equal(log.status, 'pending')
      assert.equal(log.infos[0].data.name, 'circular')
      assert.match(log.infos[0].data.self, /^\[Circular/)
    })

    describe('deleteLog', () => {
      it('keeps the live log of a clear-on-success task when reading the store fails on delete', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'clear on success' }, { clearLogOnSuccess: true })
        const id = task.id
        await task.run(async () => {
          await flush()
          assert.equal(fake.data.get(id).status, 'pending')
          fake.failGet(id)
          return 'ok'
        })
        await flush()

        // the store still holds the pending state: the answer must come from the live log
        assert.equal(fake.data.get(id).status, 'pending')
        const result = await Promise.race([finalState(tasks, id), sleep(200).then(() => 'timeout')])
        assert.equal(result.status, 'success')
      })

      it('deletes the live log of an external task whose first write failed', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-delete-live'
        const onLogFct = tasks.createExternalProgressHandler()
        fake.failPut(id)
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })
        await flush()

        assert.equal(fake.data.has(id), false)
        assert.equal((await tasks.get(id)).status, 'pending')

        const removed = []
        tasks.on('remove', log => removed.push(log.id))
        await tasks.deleteLog(id)

        assert.deepEqual(removed, [id])
        await assert.rejects(tasks.get(id), error => noSuchObject.is(error))
      })

      it('drops the live log of a clear-on-success task even if a remove listener throws', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        tasks.on('remove', () => {
          throw new Error('remove listener boom')
        })
        const task = tasks.create({ name: 'clear on success' }, { clearLogOnSuccess: true })
        const id = task.id
        await task.run(async () => {
          await flush()
          assert.equal(fake.data.get(id).status, 'pending')
          return 'ok'
        })
        await flush()

        assert.equal(fake.data.has(id), false)
        await assert.rejects(tasks.get(id), error => noSuchObject.is(error))
      })

      it('deletes the log even if a remove listener throws', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'stored' })
        await task.run(() => 'ok')
        await flush()

        tasks.on('remove', () => {
          throw new Error('remove listener boom')
        })
        await tasks.deleteLog(task.id)
        assert.equal(fake.data.has(task.id), false)
      })

      it('deletes the log of a running task, which its next event writes again', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-delete-running'
        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        await flush()

        await tasks.deleteLog(id)
        assert.equal(fake.data.has(id), false)
        await assert.rejects(tasks.get(id), error => noSuchObject.is(error))

        onLogFct({ type: 'info', id, timestamp: timestamp + 1, message: 'still running' })
        await flush()
        assert.equal(fake.data.get(id).status, 'pending')
        assert.equal((await tasks.get(id)).status, 'pending')
      })

      it('rethrows a store error other than not found', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'stored' })
        await task.run(() => 'ok')
        await flush()

        fake.failGet(task.id)
        await assert.rejects(tasks.deleteLog(task.id), /read of .* failed/)
        assert.equal(fake.data.get(task.id).status, 'success')
      })
    })

    describe('list()', () => {
      const listAll = async tasks => {
        const logs = []
        for await (const log of tasks.list()) {
          logs.push(log)
        }
        return logs
      }

      it('lists a live task in its latest state while its final write is held', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-list-held'
        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        await flush()
        const release = fake.holdPut(id)
        onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })
        await flush()

        assert.equal(fake.data.get(id).status, 'pending')
        assert.deepEqual(
          (await listAll(tasks)).map(log => [log.id, log.status]),
          [[id, 'success']]
        )

        release()
        await flush()
      })

      it('lists a live task not stored yet, once', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-list-new'
        const onLogFct = tasks.createExternalProgressHandler()
        const release = fake.holdPut(id)
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })
        await flush()

        assert.equal(fake.data.has(id), false)
        assert.deepEqual(
          (await listAll(tasks)).map(log => log.id),
          [id]
        )

        release()
        await flush()
        assert.equal(fake.data.has(id), true)
        assert.deepEqual(
          (await listAll(tasks)).map(log => log.id),
          [id]
        )
      })

      it('lists the final state of a task that ends while the store is being listed', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        onLogFct({ type: 'start', id: 'first', timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'start', id: 'second', timestamp, properties: { name: 'backup run' } })
        await flush()

        // the store is read once, when the listing starts
        const iterator = tasks.list()[Symbol.asyncIterator]()
        const logs = [(await iterator.next()).value]
        onLogFct({ type: 'end', id: 'second', timestamp: timestamp + 1, status: 'success', result: 'done' })
        await flush()
        logs.push((await iterator.next()).value)

        assert.deepEqual(logs.map(log => [log.id, log.status]).sort(), [
          ['first', 'pending'],
          ['second', 'success'],
        ])
      })

      it('does not list a task that is deleted while the store is being listed', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const timestamp = Date.now()
        onLogFct({ type: 'start', id: 'kept', timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'start', id: 'deleted', timestamp, properties: { name: 'backup run' } })
        await flush()

        const iterator = tasks.list()[Symbol.asyncIterator]()
        const logs = [(await iterator.next()).value]
        await tasks.deleteLog('deleted')
        for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
          logs.push(next.value)
        }

        assert.deepEqual(
          logs.map(log => log.id),
          ['kept']
        )
      })

      it('marks the pending logs of the store interrupted at start', async () => {
        const fake = makeApp()
        fake.data.set('old', { id: 'old', properties: { name: 'backup run' }, start: 0, status: 'pending' })
        const tasks = new Tasks(fake.app)
        await fake.start()

        assert.equal((await tasks.get('old')).status, 'interrupted')
      })
    })

    describe('clearLogs', () => {
      it('finishes when a listed log was deleted meanwhile', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'stored' })
        await task.run(() => 'ok')
        await flush()
        // e.g. the log of a clear-on-success task, deleted once its success was notified
        fake.listDeleted('deleted', { id: 'deleted', properties: { name: 'API call' }, start: 0, status: 'success' })

        const result = await Promise.race([tasks.clearLogs().then(() => 'done'), sleep(200).then(() => 'timeout')])
        assert.equal(result, 'done')
        assert.equal(fake.data.has(task.id), false)
      })
    })

    describe('abort errors', () => {
      it('refuses to abort a running external task without abort option, with forbiddenOperation', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const id = 'ext-no-abort'
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })

        await assert.rejects(tasks.abort(id, 'why'), error => {
          assert.equal(forbiddenOperation.is(error), true)
          assert.equal(error.data.operation, 'abort')
          return true
        })
      })

      it('refuses to abort an internal task without the abortable option, with forbiddenOperation', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'internal, not abortable' })
        const isForbidden = error => forbiddenOperation.is(error)
        await assert.rejects(tasks.abort(task.id), isForbidden, 'before its start')
        await task.run(async () => {
          await assert.rejects(tasks.abort(task.id, undefined, { skipCleanup: true }), isForbidden, 'while it runs')
          assert.equal(Task.abortSignal.aborted, false)
          assert.equal(Task.cleanupSignal.aborted, false)
        })
        await flush()

        const log = fake.data.get(task.id)
        assert.equal(log.status, 'success')
        assert.equal(log.abortionRequestedAt, undefined)
        await assert.rejects(tasks.abort(task.id), error => noSuchObject.is(error), 'after its end')
      })

      it('answers noSuchObject for an unknown task', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        await assert.rejects(tasks.abort('unknown', 'why'), error => noSuchObject.is(error))
      })

      it('answers noSuchObject for a finished external task', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const onLogFct = tasks.createExternalProgressHandler()
        const id = 'ext-finished'
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'end', id, timestamp: timestamp + 1, status: 'success', result: 'done' })

        await assert.rejects(tasks.abort(id, 'late'), error => noSuchObject.is(error))
      })

      it('still aborts an internal task through Task#abort', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'internal, abortable' }, { abortable: true })
        const pRun = task.run(
          () =>
            new Promise((resolve, reject) => {
              Task.abortSignal.addEventListener('abort', () => reject(new Error('aborted')))
            })
        )
        await flush()

        await tasks.abort(task.id, 'stop')
        await assert.rejects(pRun, /aborted/)
      })
    })

    describe('abortable flag', () => {
      // `abortable` of the task `id` in each update sent to the watchers
      const recordFlag = (tasks, id) => {
        const flags = []
        tasks.on('update', log => {
          if (log.id === id) {
            flags.push([log.status, log.abortable])
          }
        })
        return flags
      }

      it('is set on a running external task with the abort option, from its first update to its end', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-abortable'
        const flags = recordFlag(tasks, id)
        const startFlags = []
        const onLogFct = tasks.createExternalProgressHandler({
          abort: () => {},
          onRootTaskStart: log => startFlags.push(log.abortable),
        })
        const timestamp = Date.now()
        onLogFct({ type: 'start', id, timestamp, properties: { name: 'backup run' } })
        onLogFct({ type: 'start', id: 'child', parentId: id, timestamp, properties: { name: 'backup VM' } })
        await flush()

        assert.deepEqual(startFlags, [true])
        assert.equal(fake.data.get(id).abortable, true)
        const log = await tasks.get(id)
        assert.equal(log.abortable, true)
        assert.equal('abortable' in log.tasks[0], false, 'only the root task can be aborted')

        onLogFct({ type: 'end', id: 'child', timestamp, status: 'success' })
        onLogFct({ type: 'end', id, timestamp, status: 'success' })
        await flush()

        assert.equal('abortable' in fake.data.get(id), false)
        assert.deepEqual(flags, [
          ['pending', true],
          ['success', undefined],
        ])
      })

      it('is removed from an external task ended with end()', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-abortable-lost'
        const onLogFct = tasks.createExternalProgressHandler({ abort: () => {} })
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'backup run' } })
        await flush()
        onLogFct.end()
        await flush()

        const log = fake.data.get(id)
        assert.equal(log.status, 'interrupted')
        assert.equal('abortable' in log, false)
      })

      it('is not set on an external task without the abort option', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const id = 'ext-not-abortable'
        const onLogFct = tasks.createExternalProgressHandler()
        onLogFct({ type: 'start', id, timestamp: Date.now(), properties: { name: 'metadata backup run' } })

        assert.equal('abortable' in (await tasks.get(id)), false)
      })

      it('is set on a running internal task created with the abortable option, until its end', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'internal' }, { abortable: true })
        const flags = recordFlag(tasks, task.id)
        await task.run(async () => {
          await flush()
          assert.equal((await tasks.get(task.id)).abortable, true)

          await tasks.abort(task.id)
          await flush()
          assert.equal((await tasks.get(task.id)).abortable, true, 'its cleanup can still be aborted')
        })
        await flush()

        assert.equal('abortable' in fake.data.get(task.id), false)
        assert.deepEqual(flags, [
          ['pending', true],
          ['pending', true],
          ['success', undefined],
        ])
      })

      it('is not set on an internal task by default', async () => {
        const fake = makeApp()
        const tasks = new Tasks(fake.app)
        await fake.start()

        const task = tasks.create({ name: 'internal' })
        await task.run(async () => {
          assert.equal('abortable' in (await tasks.get(task.id)), false)
        })
      })

      it('is removed at start from the tasks interrupted by the previous stop', async () => {
        const fake = makeApp()
        fake.data.set('old', {
          abortable: true,
          id: 'old',
          properties: { name: 'backup run' },
          start: 0,
          status: 'pending',
        })
        const tasks = new Tasks(fake.app)
        await fake.start()

        const log = await tasks.get('old')
        assert.equal(log.status, 'interrupted')
        assert.equal('abortable' in log, false)
      })
    })

    it('rejects watching an unknown task with noSuchObject', async () => {
      const fake = makeApp()
      const tasks = new Tasks(fake.app)
      await fake.start()

      await assert.rejects(
        tasks.watch('unknown', () => {}),
        { code: 1 }
      )
    })
  })
})
