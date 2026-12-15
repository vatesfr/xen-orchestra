import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setImmediate as nextMacrotask } from 'node:timers/promises'
import { configure } from '@xen-orchestra/log/configure'

import { createAbortRequests } from './_abortRequests.mjs'

const logs = []
configure({ level: 'WARN', transport: log => logs.push(log) })

const USER = { id: 'user-id', email: 'admin@admin.net' }

const ABORT_INFO = ['info', 'abort requested', { type: 'abortRequested', userId: USER.id }]
const SKIP_INFO = ['info', 'cleanup skip requested', { type: 'cleanupSkipRequested', userId: USER.id }]
const ANONYMOUS_ABORT_INFO = ['info', 'abort requested', { type: 'abortRequested' }]
const ANONYMOUS_SKIP_INFO = ['info', 'cleanup skip requested', { type: 'cleanupSkipRequested' }]
const abortFailed = (reason, user = USER) => [
  'warning',
  `abort failed: ${reason}`,
  { type: 'abortFailed', ...(user === null ? {} : { userId: user.id }) },
]
const cleanupSkipFailed = (reason, user = USER) => [
  'warning',
  `cleanup skip failed: ${reason}`,
  { type: 'cleanupSkipFailed', ...(user === null ? {} : { userId: user.id }) },
]

// `abort` and `abortCleanup` record their call, then return what `answers` gives for it, if any; `user: null` for a
// request without a user
function setup({ user = USER, answers = {} } = {}) {
  const calls = []
  const app = { apiContext: user === null ? undefined : { user } }
  const { follow, handle } = createAbortRequests({
    app,
    abort: () => {
      calls.push(['abort'])
      return answers.abort?.()
    },
    abortCleanup: () => {
      calls.push(['abortCleanup'])
      return answers.abortCleanup?.()
    },
    info: (message, data) => calls.push(['info', message, data]),
    warning: (message, data) => calls.push(['warning', message, data]),
  })
  return { calls, follow, handle }
}

const deferred = () => {
  const result = {}
  result.promise = new Promise((resolve, reject) => {
    result.resolve = resolve
    result.reject = reject
  })
  return result
}

const isSettled = async promise => {
  let settled = false
  promise.then(
    () => (settled = true),
    () => (settled = true)
  )
  await nextMacrotask()
  return settled
}

describe('createAbortRequests()', () => {
  describe('with a synchronous abort', () => {
    it('applies and records each level once, the info before the abort', () => {
      const { calls, handle } = setup()

      assert.equal(handle(), undefined)
      assert.equal(handle(), undefined)
      assert.deepEqual(calls, [ABORT_INFO, ['abort']])

      assert.equal(handle(undefined, { skipCleanup: true }), undefined)
      assert.equal(handle(undefined, { skipCleanup: true }), undefined)
      assert.deepEqual(calls, [ABORT_INFO, ['abort'], SKIP_INFO, ['abortCleanup']])
    })

    it('aborts first on a skip without a previous abort', () => {
      const { calls, handle } = setup()

      handle(undefined, { skipCleanup: true })

      assert.deepEqual(calls, [ABORT_INFO, ['abort'], SKIP_INFO, ['abortCleanup']])
    })

    it('records the infos without a user id when there is no user', () => {
      const { calls, handle } = setup({ user: null })

      handle(undefined, { skipCleanup: true })

      assert.deepEqual(calls, [ANONYMOUS_ABORT_INFO, ['abort'], ANONYMOUS_SKIP_INFO, ['abortCleanup']])
    })

    it('applies a followed signal and the cleanup signal', () => {
      const { calls, follow } = setup({ user: null })
      const signal = new AbortController()
      const cleanupSignal = new AbortController()

      const unfollow = follow({ signals: [signal.signal], cleanupSignal: cleanupSignal.signal })
      signal.abort()
      assert.deepEqual(calls, [ANONYMOUS_ABORT_INFO, ['abort']])
      cleanupSignal.abort()
      assert.deepEqual(calls, [ANONYMOUS_ABORT_INFO, ['abort'], ANONYMOUS_SKIP_INFO, ['abortCleanup']])
      unfollow()
    })
  })

  describe('with an asynchronous abort', () => {
    it('returns the promise of the levels it applied', async () => {
      const abort = deferred()
      const abortCleanup = deferred()
      const { calls, handle } = setup({
        answers: { abort: () => abort.promise, abortCleanup: () => abortCleanup.promise },
      })

      const promise = handle(undefined, { skipCleanup: true })
      assert.ok(promise instanceof Promise)
      assert.deepEqual(calls, [ABORT_INFO, ['abort'], SKIP_INFO, ['abortCleanup']])

      abort.resolve()
      assert.equal(await isSettled(promise), false)
      abortCleanup.resolve()
      assert.equal(await promise, undefined)

      // both levels are applied: nothing more to send
      assert.equal(handle(undefined, { skipCleanup: true }), undefined)
    })

    it('rethrows a rejection, and the next request applies the level again', async () => {
      const error = new Error('the proxy failed')
      let answer = () => Promise.reject(error)
      const { calls, handle } = setup({ answers: { abort: () => answer() } })

      await assert.rejects(handle(), error)
      assert.deepEqual(calls, [ABORT_INFO, ['abort'], abortFailed('the proxy failed')])

      answer = () => Promise.resolve()
      await handle()
      assert.deepEqual(calls.slice(3), [ABORT_INFO, ['abort']])

      assert.equal(handle(), undefined)
    })

    it('gives a request repeated while a level is applied the promise of that level', async () => {
      const abort = deferred()
      const { calls, handle } = setup({ answers: { abort: () => abort.promise } })
      const error = new Error('the proxy failed')

      const first = handle()
      const second = handle()
      abort.reject(error)

      assert.ok(second instanceof Promise)
      await assert.rejects(first, error)
      await assert.rejects(second, error)
      assert.deepEqual(calls, [ABORT_INFO, ['abort'], abortFailed('the proxy failed')])
    })

    it('applies level 2 of a skip without a previous abort whose level 1 fails', async () => {
      const error = new Error('the proxy failed')
      const { calls, handle } = setup({
        answers: { abort: () => Promise.reject(error), abortCleanup: () => Promise.resolve() },
      })

      await assert.rejects(handle(undefined, { skipCleanup: true }), error)
      assert.deepEqual(calls, [ABORT_INFO, ['abort'], SKIP_INFO, ['abortCleanup'], abortFailed('the proxy failed')])

      // only level 1 is sent again
      await assert.rejects(handle(undefined, { skipCleanup: true }), error)
      assert.deepEqual(calls.slice(5), [ABORT_INFO, ['abort'], abortFailed('the proxy failed')])
    })

    it('records the reason of an XO API error in the warning', async () => {
      const error = {
        code: 5,
        message: 'forbidden operation: abort',
        data: { operation: 'abort', reason: 'upgrade it' },
      }
      const { calls, handle } = setup({ answers: { abort: () => Promise.reject(error) } })

      await assert.rejects(handle(), error)
      assert.deepEqual(calls.at(-1), abortFailed('upgrade it'))
    })

    it('records and logs the rejection of a followed signal, with no unhandled rejection', async () => {
      const error = new Error('the proxy failed')
      const { calls, follow } = setup({
        user: null,
        answers: { abort: () => Promise.reject(error), abortCleanup: () => Promise.reject(error) },
      })
      const unhandled = []
      const onUnhandled = reason => unhandled.push(reason)
      process.on('unhandledRejection', onUnhandled)
      logs.length = 0
      try {
        const signal = new AbortController()
        const cleanupSignal = new AbortController()
        const unfollow = follow({ signals: [signal.signal], cleanupSignal: cleanupSignal.signal })
        signal.abort()
        cleanupSignal.abort()
        await nextMacrotask()
        unfollow()
      } finally {
        process.off('unhandledRejection', onUnhandled)
      }

      assert.deepEqual(unhandled, [])
      assert.deepEqual(
        calls.filter(([type]) => type === 'warning'),
        [abortFailed('the proxy failed', null), cleanupSkipFailed('the proxy failed', null)]
      )
      assert.ok(logs.length > 0)
      for (const log of logs) {
        assert.equal(log.level, 40)
        assert.equal(log.data.error, error)
      }
    })
  })
})
