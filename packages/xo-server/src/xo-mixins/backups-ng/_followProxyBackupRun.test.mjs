import assert from 'node:assert/strict'
import test from 'node:test'

import {
  BackupRunLostError,
  FOLLOW_AGAIN_DELAYS,
  followProxyBackupRun,
  watchProxyBackupRun,
} from './_followProxyBackupRun.mjs'

const { afterEach, beforeEach, describe, it, mock } = test

const start = { type: 'start', id: 'run', timestamp: 0, properties: { name: 'backup run' } }
const subtaskStart = { type: 'start', id: 'vm', parentId: 'run', timestamp: 0 }
const subtaskEnd = { type: 'end', id: 'vm', timestamp: 1, status: 'success' }
const end = { type: 'end', id: 'run', timestamp: 2, status: 'success' }

// a stream of events which fails with `error` after them, like a lost connection
async function* failingAfter(events, error = Object.assign(new Error('terminated'), { name: 'TypeError' })) {
  yield* events
  throw error
}

async function* streamOf(events) {
  yield* events
}

// a JSON-RPC error answered by the proxy
const proxyError = message => Object.assign(new Error(message), { code: 1 })

const flush = async () => {
  for (let i = 0; i < 10; ++i) {
    await new Promise(resolve => setImmediate(resolve))
  }
}

// `mock.timers.tick()` is synchronous: yield to the event loop before, so that the timers to come are set, and after,
// so that the promise continuations it scheduled have run
const tick = async ms => {
  await flush()
  mock.timers.tick(ms)
  await flush()
}

const follow = ({ answers, followAgainTimeout = 60 * 60e3, signal, stream }) => {
  const calls = []
  const events = []
  const promise = followProxyBackupRun({
    callProxyMethod: async (method, params) => {
      calls.push({ method, params })
      const answer = answers.shift()
      if (answer === undefined) {
        throw new Error(`unexpected call to ${method}`)
      }
      return answer()
    },
    jobId: 'job',
    onEvent: event => events.push(event),
    params: { job: { id: 'job' } },
    stream,
    followAgainTimeout,
    signal,
  })
  // avoids an unhandled rejection before the test awaits it
  promise.catch(() => {})
  return { calls, events, promise }
}

describe('followProxyBackupRun()', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('feeds the events of a run which is not interrupted', async () => {
    const { calls, events, promise } = follow({ answers: [() => streamOf([start, subtaskStart, subtaskEnd, end])] })

    await promise
    assert.deepEqual(events, [start, subtaskStart, subtaskEnd, end])
    assert.deepEqual(calls, [{ method: 'backup.run', params: { job: { id: 'job' }, streamLogs: true } }])
  })

  it('follows the run again from the first event which has not been received', async () => {
    const { calls, events, promise } = follow({
      answers: [
        () => failingAfter([start, subtaskStart]),
        () => streamOf([{ type: 'watching', nEvents: 3 }, subtaskEnd, end]),
      ],
    })

    await tick(FOLLOW_AGAIN_DELAYS[0])
    await promise

    assert.deepEqual(events, [start, subtaskStart, subtaskEnd, end])
    assert.deepEqual(calls[1], { method: 'backup.watchRun', params: { jobId: 'job', since: 2 } })
  })

  it('tries again while the proxy cannot be reached', async () => {
    const { calls, events, promise } = follow({
      answers: [
        () => failingAfter([start]),
        () => Promise.reject(Object.assign(new Error('fetch failed'), { code: 'PROXY_UNREACHABLE' })),
        () => streamOf([{ type: 'watching', nEvents: 1 }, end]),
      ],
    })

    await tick(FOLLOW_AGAIN_DELAYS[0])
    assert.equal(calls.length, 2)
    await tick(FOLLOW_AGAIN_DELAYS[1])
    await promise

    assert.equal(calls.length, 3)
    assert.deepEqual(events, [start, end])
  })

  it('follows the run again when the stream ends before the run', async () => {
    const { events, promise } = follow({
      answers: [() => streamOf([start]), () => streamOf([{ type: 'watching', nEvents: 2 }, end])],
    })

    await tick(FOLLOW_AGAIN_DELAYS[0])
    await promise

    assert.deepEqual(events, [start, end])
  })

  it('gives up when the proxy does not know the run anymore', async () => {
    const { calls, promise } = follow({
      answers: [() => failingAfter([start]), () => Promise.reject(proxyError('no such backup run job'))],
    })

    await tick(FOLLOW_AGAIN_DELAYS[0])
    await assert.rejects(promise, BackupRunLostError)
    assert.equal(calls.length, 2)
  })

  it('gives up when the run ended on the proxy without the end of its root task', async () => {
    const { promise } = follow({
      answers: [() => failingAfter([start]), () => streamOf([{ type: 'watching', nEvents: 1 }])],
    })

    await tick(FOLLOW_AGAIN_DELAYS[0])
    await assert.rejects(promise, BackupRunLostError)
  })

  it('gives up after the timeout', async () => {
    const unreachable = () => Promise.reject(Object.assign(new Error('fetch failed'), { code: 'PROXY_UNREACHABLE' }))
    const { calls, promise } = follow({
      answers: [() => failingAfter([start]), unreachable, unreachable, unreachable],
      followAgainTimeout: FOLLOW_AGAIN_DELAYS[0] + FOLLOW_AGAIN_DELAYS[1] + FOLLOW_AGAIN_DELAYS[2],
    })

    for (const delay of FOLLOW_AGAIN_DELAYS.slice(0, 3)) {
      await tick(delay)
    }
    await assert.rejects(promise, BackupRunLostError)
    assert.equal(calls.length, 4)
  })

  it('gives up when aborted', async () => {
    const controller = new AbortController()
    const { calls, promise } = follow({ answers: [() => failingAfter([start])], signal: controller.signal })

    await tick(0)
    controller.abort()
    await assert.rejects(promise, BackupRunLostError)
    assert.equal(calls.length, 1)
  })

  it('stops and rethrows an error thrown while handling an event', async () => {
    const failure = new Error('the backup failed')
    const promise = followProxyBackupRun({
      callProxyMethod: async () => streamOf([start, end]),
      jobId: 'job',
      onEvent: event => {
        if (event === end) {
          throw failure
        }
      },
      params: {},
      followAgainTimeout: 60e3,
    })

    await assert.rejects(promise, failure)
  })

  it('rethrows the failure of the start of the run', async () => {
    const { promise } = follow({ answers: [() => Promise.reject(proxyError('job is already running'))] })

    await assert.rejects(promise, { message: 'job is already running' })
  })
})

describe('watchProxyBackupRun()', () => {
  const watch = answer => {
    const calls = []
    const promise = watchProxyBackupRun({
      callProxyMethod: async (method, params) => {
        calls.push({ method, params })
        return answer()
      },
      jobId: 'job',
      runJobId: 'run-1',
    })
    return { calls, promise }
  }

  it('returns the events of the run from the first one, when it is the expected run', async () => {
    const { calls, promise } = watch(() => streamOf([{ type: 'watching', nEvents: 2, runJobId: 'run-1' }, start, end]))

    const stream = await promise
    assert.deepEqual(calls, [{ method: 'backup.watchRun', params: { jobId: 'job', since: 0 } }])
    const events = []
    for await (const event of stream) {
      events.push(event)
    }
    assert.deepEqual(events, [start, end])
  })

  it('returns nothing when the last run of the job is another one', async () => {
    const { promise } = watch(() => streamOf([{ type: 'watching', nEvents: 2, runJobId: 'run-2' }, start]))
    assert.equal(await promise, undefined)
  })

  it('returns nothing when the proxy does not know the job, or does not implement backup.watchRun', async () => {
    const { promise } = watch(async () => {
      throw proxyError('no such backup run')
    })
    assert.equal(await promise, undefined)
  })

  it('rethrows a failure of the connection', async () => {
    const { promise } = watch(async () => {
      throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
    })
    await assert.rejects(promise, { code: 'ECONNREFUSED' })
  })
})

describe('followProxyBackupRun() with the stream of a running run', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('follows it without running the job', async () => {
    const { calls, events, promise } = follow({ answers: [], stream: streamOf([start, subtaskStart, subtaskEnd, end]) })

    await promise
    assert.deepEqual(events, [start, subtaskStart, subtaskEnd, end])
    assert.deepEqual(calls, [])
  })

  it('follows it again from the first event which has not been received', async () => {
    const { calls, events, promise } = follow({
      answers: [() => streamOf([{ type: 'watching', nEvents: 3 }, subtaskEnd, end])],
      stream: failingAfter([start, subtaskStart]),
    })

    await tick(FOLLOW_AGAIN_DELAYS[0])
    await promise
    assert.deepEqual(events, [start, subtaskStart, subtaskEnd, end])
    assert.deepEqual(calls, [{ method: 'backup.watchRun', params: { jobId: 'job', since: 2 } }])
  })

  it('gives up when it ended on the proxy without the end of its root task', async () => {
    const { promise } = follow({ answers: [], stream: streamOf([start]) })
    await assert.rejects(promise, BackupRunLostError)
  })
})
