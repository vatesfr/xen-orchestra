import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Readable } from 'node:stream'
import { setImmediate as nextMacrotask } from 'node:timers/promises'
import { configure } from '@xen-orchestra/log/configure'
import { forbiddenOperation, invalidParameters, noSuchObject } from 'xo-common/api-errors.js'
import { serializeError, Task } from '@vates/task'
import Tasks from '@xen-orchestra/mixins/Tasks.mjs'

import { handleBackupLog } from '../../_handleBackupLog.mjs'
import { isProxyConnectionLostError } from './_proxyConnectionLost.mjs'
import { runOnProxy } from './_runOnProxy.mjs'

const logs = []
configure({ level: 'WARN', transport: log => logs.push(log) })

const PROXY_ID = 'proxy-id'

// validates the error of a proxy too old to abort a backup, for `assert.rejects()`
const isTooOld = error => {
  assert(forbiddenOperation.is(error), error)
  assert.equal(error.data.reason, `the proxy ${PROXY_ID} is too old to abort a backup, upgrade it`)
  return true
}

const noop = Function.prototype

// the parts of `app` used by `runOnProxy()`, with the real tasks mixin and an in-memory store
async function createApp(proxy) {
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
    callProxyMethod: proxy.callProxyMethod,
    config: {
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

// the log stream of `backup.run`, as an async iterator fed by the test
function createStream() {
  const items = []
  let wake
  const put = item => {
    items.push(item)
    wake?.()
    wake = undefined
  }
  return {
    send: event => put({ event }),
    end: () => put({ done: true }),
    fail: error => put({ error }),
    async *iterate() {
      while (true) {
        while (items.length === 0) {
          await new Promise(resolve => (wake = resolve))
        }
        const { done, error, event } = items.shift()
        if (done) {
          return
        }
        if (error !== undefined) {
          throw error
        }
        yield event
      }
    },
  }
}

// stands for the API of the proxy: `backup.run` returns the next stream of `streams`, and the `backup.abort` calls are
// recorded, then answered by `answerAbort()`
function createProxy() {
  const proxy = {
    aborts: [],
    answerAbort: () => true,
    answerRun: undefined,
    runs: [],
    streams: [],
  }
  proxy.callProxyMethod = async (proxyId, method, params, opts) => {
    assert.equal(proxyId, PROXY_ID)
    if (method === 'backup.run') {
      proxy.runs.push({ params, opts })
      if (proxy.answerRun !== undefined) {
        return proxy.answerRun(params, opts)
      }
      return proxy.streams.shift().iterate()
    }
    if (method === 'backup.abort') {
      proxy.aborts.push(params)
      return proxy.answerAbort(params)
    }
    throw new Error(`unexpected proxy method ${method}`)
  }
  return proxy
}

const startEvent = (id, parentId, name = id) => ({
  type: 'start',
  id,
  parentId,
  timestamp: Date.now(),
  properties: { name },
})
const endEvent = (id, status, result) => ({ type: 'end', id, timestamp: Date.now(), status, result })

// runs a backup with `runOnProxy()` on a new stream of `proxy`, and returns the promise of the run and its root task
// log once started
function run(app, proxy, { signal } = {}) {
  const stream = createStream()
  proxy.streams.push(stream)
  let resolveRoot
  const pRoot = new Promise(resolve => (resolveRoot = resolve))
  const pRun = runOnProxy({
    app,
    onRootTaskStart: log => resolveRoot(log),
    onTaskUpdate: (log, event) => handleBackupLog(log, event),
    params: { jobData: { jobId: 'job' } },
    proxyId: PROXY_ID,
    signal,
  })
  // handled later by the test, possibly after it settled
  pRun.catch(noop)
  return { pRoot, pRun, stream }
}

// a run started on the proxy, with a root task `id` and a subtask `${id}-transfer`
async function runStarted(app, proxy, { id = 'root', signal } = {}) {
  const started = run(app, proxy, { signal })
  started.stream.send(startEvent(id, undefined, 'backup run'))
  started.stream.send(startEvent(`${id}-transfer`, id, 'transfer'))
  await started.pRoot
  return started
}

// the proxy ends the run with success
const finish = async ({ pRun, stream }, id = 'root') => {
  stream.send(endEvent(`${id}-transfer`, 'success'))
  stream.send(endEvent(id, 'success', 'result'))
  stream.end()
  return pRun
}

const infos = log => log.infos?.map(({ message, data }) => ({ message, data }))
const warnings = log => log.warnings?.map(({ message, data }) => ({ message, data }))

// the status of every task of a log tree, by name
function statuses(log, result = {}) {
  result[log.properties.name] = log.status
  for (const subtask of log.tasks ?? []) {
    statuses(subtask, result)
  }
  return result
}

const ABORT_INFO = { message: 'abort requested', data: { type: 'abortRequested', userId: USER.id } }
const SKIP_INFO = { message: 'cleanup skip requested', data: { type: 'cleanupSkipRequested', userId: USER.id } }

const TOO_OLD_WARNING = {
  message: `abort failed: the proxy ${PROXY_ID} is too old to abort a backup, upgrade it`,
  data: { type: 'abortFailed' },
}

const METHOD_NOT_FOUND = { code: -32601, message: 'method not found: backup.abort', data: 'backup.abort' }

describe('runOnProxy()', () => {
  describe('abort', () => {
    it('sends tasks.abort() to the proxy, and records who requested it', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)

      await asUser(app, USER, () => app.tasks.abort('root'))

      assert.deepEqual(proxy.aborts, [{ taskId: 'root', skipCleanup: false }])
      await finish(started)
      assert.deepEqual(infos(await app.tasks.get('root')), [ABORT_INFO])
    })

    it('sends the skip of the cleanup, and records who requested it', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)

      await asUser(app, USER, () => app.tasks.abort('root'))
      await asUser(app, USER, () => app.tasks.abort('root', undefined, { skipCleanup: true }))

      assert.deepEqual(proxy.aborts, [
        { taskId: 'root', skipCleanup: false },
        { taskId: 'root', skipCleanup: true },
      ])
      await finish(started)
      assert.deepEqual(infos(await app.tasks.get('root')), [ABORT_INFO, SKIP_INFO])
    })

    it('sends and records each request once', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)

      await asUser(app, USER, () => app.tasks.abort('root'))
      await asUser(app, USER, () => app.tasks.abort('root'))
      await asUser(app, USER, () => app.tasks.abort('root', undefined, { skipCleanup: true }))
      await asUser(app, USER, () => app.tasks.abort('root', undefined, { skipCleanup: true }))

      assert.equal(proxy.aborts.length, 2)
      await finish(started)
      assert.deepEqual(infos(await app.tasks.get('root')), [ABORT_INFO, SKIP_INFO])
    })

    it('records the info without a user id when the abort is not requested by a user', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)

      await app.tasks.abort('root')

      assert.equal(proxy.aborts.length, 1)
      await finish(started)
      assert.deepEqual(infos(await app.tasks.get('root')), [
        { message: 'abort requested', data: { type: 'abortRequested' } },
      ])
    })
  })

  describe('followed signals', () => {
    it('sends the abort of the signal of the job run, as jobs.cancelJobRun()', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const controller = new AbortController()
      const started = await runStarted(app, proxy, { signal: controller.signal })

      asUser(app, USER, () => controller.abort())

      assert.deepEqual(proxy.aborts, [{ taskId: 'root', skipCleanup: false }])
      await finish(started)
      assert.deepEqual(infos(await app.tasks.get('root')), [ABORT_INFO])
    })

    it('sends the abort and the skip of the cleanup of the task it is called from, as the REST action "run schedule"', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const action = new Task({ onProgress: noop })
      let afterAbort, afterSkip

      await action
        .run(async () => {
          const started = await runStarted(app, proxy)
          action.abort()
          afterAbort = proxy.aborts.slice()
          action.abortCleanup()
          afterSkip = proxy.aborts.slice()
          await finish(started)
        })
        .catch(noop)

      assert.deepEqual(afterAbort, [{ taskId: 'root', skipCleanup: false }])
      assert.deepEqual(afterSkip, [
        { taskId: 'root', skipCleanup: false },
        { taskId: 'root', skipCleanup: true },
      ])
    })
  })

  describe('before the run', () => {
    it('sends a request made before the start of the run task once it starts, with its info', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const controller = new AbortController()
      const started = run(app, proxy, { signal: controller.signal })

      asUser(app, USER, () => controller.abort())
      await nextMacrotask()
      assert.deepEqual(proxy.aborts, [])

      started.stream.send(startEvent('root', undefined, 'backup run'))
      await started.pRoot

      assert.deepEqual(proxy.aborts, [{ taskId: 'root', skipCleanup: false }])
      started.stream.send(endEvent('root', 'success', 'result'))
      started.stream.end()
      await started.pRun
      assert.deepEqual(infos(await app.tasks.get('root')), [ABORT_INFO])
    })

    it('applies again a request whose sending failed once the run task starts, as on a proxy too old', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      proxy.answerAbort = () => Promise.reject(METHOD_NOT_FOUND)
      const controller = new AbortController()
      const started = run(app, proxy, { signal: controller.signal })

      controller.abort()
      started.stream.send(startEvent('root', undefined, 'backup run'))
      await started.pRoot
      logs.length = 0
      await nextMacrotask()

      assert.deepEqual(
        logs.map(({ message }) => message),
        ['failure on aborting a backup run']
      )
      await assert.rejects(app.tasks.abort('root'), isTooOld)
      assert.equal(proxy.aborts.length, 2)
      await finish(started)
      // the abort of the signal has no caller to answer: its failure is on the run task
      assert.deepEqual(warnings(await app.tasks.get('root')), [TOO_OLD_WARNING, TOO_OLD_WARNING])
    })

    it('fails a request made before the start of the run task if the stream breaks, as the backup may run on the proxy', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const failures = () =>
        logs.map(({ message, data }) => ({ message, connectionLost: isProxyConnectionLostError(data.error) }))

      const controller = new AbortController()
      const ended = run(app, proxy, { signal: controller.signal })
      const broken = run(app, proxy, { signal: controller.signal })
      controller.abort()
      logs.length = 0

      ended.stream.end()
      await ended.pRun
      await nextMacrotask()
      assert.deepEqual(failures(), [])

      broken.stream.fail(new Error('socket hang up'))
      await assert.rejects(broken.pRun)
      await nextMacrotask()
      assert.deepEqual(failures(), [{ message: 'failure on aborting a backup run', connectionLost: true }])
      assert.deepEqual(proxy.aborts, [])
    })

    it('does not start the run on the proxy when the job run is already cancelled, and records its run task', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const controller = new AbortController()
      controller.abort()

      const { pRoot, pRun } = run(app, proxy, { signal: controller.signal })

      await assert.rejects(pRun, { name: 'AbortError' })
      assert.deepEqual(proxy.runs, [])
      assert.deepEqual(proxy.aborts, [])
      const log = await app.tasks.get((await pRoot).id)
      assert.deepEqual(log.properties, { name: 'backup run', jobId: 'job' })
      assert.equal(log.status, 'interrupted')
    })
  })

  describe('errors of backup.abort', () => {
    it('reports a proxy too old to abort a backup, on each request', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)
      proxy.answerAbort = () => Promise.reject(METHOD_NOT_FOUND)

      const isTooOldAnswer = error => {
        isTooOld(error)
        assert.equal(error.cause, METHOD_NOT_FOUND)
        return true
      }
      await assert.rejects(
        asUser(app, USER, () => app.tasks.abort('root')),
        isTooOldAnswer
      )
      await assert.rejects(app.tasks.abort('root'), isTooOldAnswer)

      assert.equal(proxy.aborts.length, 2)
      await finish(started)
      assert.deepEqual(warnings(await app.tasks.get('root')), [
        { ...TOO_OLD_WARNING, data: { type: 'abortFailed', userId: USER.id } },
        TOO_OLD_WARNING,
      ])
    })

    it('ignores a run that has already ended on the proxy', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)
      proxy.answerAbort = ({ taskId }) => noSuchObject(taskId, 'task')

      await app.tasks.abort('root')

      await finish(started)
    })

    it('rejects with any other error, and sends the next request again', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)
      const error = new Error('connection refused')
      proxy.answerAbort = () => Promise.reject(error)

      await assert.rejects(app.tasks.abort('root'), error)

      proxy.answerAbort = () => true
      await app.tasks.abort('root')

      assert.equal(proxy.aborts.length, 2)
      await finish(started)
    })
  })

  describe('end of the stream', () => {
    it('returns the result of a run task that has ended with success', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)

      assert.equal(await finish(started), 'result')
      assert.equal((await app.tasks.get('root')).status, 'success')
    })

    it('throws the result of a run task that has ended with failure', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const { pRun, stream } = await runStarted(app, proxy)
      const result = serializeError(new Error('the transfer failed'))

      stream.send(endEvent('root-transfer', 'failure', result))
      stream.send(endEvent('root', 'failure', result))
      stream.end()

      await assert.rejects(pRun, result)
    })

    it('throws the result of a run task that has ended as interrupted', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const { pRun, stream } = await runStarted(app, proxy)
      const result = serializeError(Object.assign(new Error('backup worker killed'), { signal: 'SIGKILL' }))

      stream.send(endEvent('root-transfer', 'interrupted', result))
      stream.send(endEvent('root', 'interrupted', result))
      stream.end()

      await assert.rejects(pRun, result)
      assert.equal((await app.tasks.get('root')).status, 'interrupted')
    })

    it('ends the log as failed when the stream ends before the end of the run task', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const { pRun, stream } = await runStarted(app, proxy)
      const message = `the proxy ${PROXY_ID} ended the backup log before the end of the backup`

      stream.end()

      await assert.rejects(pRun, { message })
      const log = await app.tasks.get('root')
      assert.deepEqual(statuses(log), { 'backup run': 'failure', transfer: 'failure' })
      assert.equal(log.result.message, message)
    })

    it('ends the log as interrupted when the stream breaks before the end of the run task', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const { pRun, stream } = await runStarted(app, proxy)
      const streamError = new Error('socket hang up')
      const message = `connection to the proxy ${PROXY_ID} lost, the backup may still be running on it`

      stream.fail(streamError)

      await assert.rejects(pRun, error => {
        assert.equal(error.message, message)
        assert.equal(error.cause, streamError)
        assert.equal(isProxyConnectionLostError(error), true)
        return true
      })
      const log = await app.tasks.get('root')
      assert.deepEqual(statuses(log), { 'backup run': 'interrupted', transfer: 'interrupted' })
      assert.equal(log.result.message, message)
    })

    it('returns the result of a run task that has ended with success before the stream breaks', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const { pRun, stream } = await runStarted(app, proxy)

      stream.send(endEvent('root-transfer', 'success'))
      stream.send(endEvent('root', 'success', 'result'))
      stream.fail(new Error('socket hang up'))

      assert.equal(await pRun, 'result')
      assert.equal((await app.tasks.get('root')).status, 'success')
    })

    it('ends nothing when the run task never started', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)

      const ended = run(app, proxy)
      ended.stream.end()
      assert.equal(await ended.pRun, undefined)

      const broken = run(app, proxy)
      const streamError = new Error('socket hang up')
      broken.stream.fail(streamError)
      await assert.rejects(broken.pRun, streamError)
    })

    it('logs an event it cannot handle, and handles the next ones', async () => {
      const proxy = createProxy()
      const app = await createApp(proxy)
      const started = await runStarted(app, proxy)
      logs.length = 0

      // a subtask of an unknown parent
      started.stream.send(startEvent('orphan', 'unknown', 'orphan'))

      assert.equal(await finish(started), 'result')
      assert.equal(logs.length, 1)
      assert.deepEqual(statuses(await app.tasks.get('root')), { 'backup run': 'success', transfer: 'success' })
    })
  })

  it('falls back to a run without log stream on a proxy which does not support it', async () => {
    const proxy = createProxy()
    const app = await createApp(proxy)
    proxy.answerRun = async (params, opts) => {
      if (params.streamLogs) {
        assert.deepEqual(opts, { assertType: 'iterator' })
        invalidParameters()
      }
      return 'result'
    }

    const { pRun } = run(app, proxy)

    assert.equal(await pRun, 'result')
    assert.deepEqual(
      proxy.runs.map(({ params }) => params),
      [{ jobData: { jobId: 'job' }, streamLogs: true }, { jobData: { jobId: 'job' } }]
    )
  })

  it('fails the requests on a proxy without log stream, which is too old to abort a backup', async () => {
    // a request made before the proxy answers without log stream, then one made during the run that follows
    for (const abortDuringRun of [false, true]) {
      const proxy = createProxy()
      const app = await createApp(proxy)
      let endRun
      proxy.answerRun = params => (params.streamLogs ? invalidParameters() : new Promise(resolve => (endRun = resolve)))
      const controller = new AbortController()
      logs.length = 0

      const { pRun } = run(app, proxy, { signal: controller.signal })
      if (abortDuringRun) {
        await nextMacrotask()
        assert.notEqual(endRun, undefined, 'the run without log stream has started')
      }
      controller.abort()
      await nextMacrotask()

      assert.deepEqual(
        logs.map(({ data }) => isTooOld(data.error)),
        [true]
      )
      endRun('result')
      assert.equal(await pRun, 'result')
      assert.deepEqual(proxy.aborts, [])
    }
  })

  it('does not affect another run on the same proxy', async () => {
    const proxy = createProxy()
    const app = await createApp(proxy)
    const first = await runStarted(app, proxy, { id: 'first' })
    const second = await runStarted(app, proxy, { id: 'second' })

    await app.tasks.abort('second', undefined, { skipCleanup: true })

    assert.deepEqual(proxy.aborts, [
      { taskId: 'second', skipCleanup: false },
      { taskId: 'second', skipCleanup: true },
    ])
    assert.equal(await finish(first, 'first'), 'result')
    assert.equal(await finish(second, 'second'), 'result')
  })
})
