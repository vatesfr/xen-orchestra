import { createLogger } from '@xen-orchestra/log'

const { warn } = createLogger('xo:xo-mixins:backups-ng')

const noop = Function.prototype

/**
 * @param {unknown} error
 * @returns {string} the reason of an XO API error that has one (e.g. `forbiddenOperation`), else its message
 */
const describeError = error => error?.data?.reason ?? error?.message ?? String(error)

/**
 * The abort requests of a backup run, wherever it runs (the xo-server process, a backup worker or an XO Proxy):
 *
 * - `handle(reason, { skipCleanup })`, given to `app.tasks.createExternalProgressHandler({ abort })`, is called by
 *   `app.tasks.abort(id, reason, { skipCleanup })`;
 * - `follow({ signals, cleanupSignal })`: the abort of one of `signals` aborts the run (level 1), and the abort of
 *   `cleanupSignal` skips its cleanup, and aborts it as well (level 2). A signal already aborted applies at once.
 *
 * The run is always aborted without a reason, so that the backup code always sees an `AbortError`. Each request is
 * recorded with `info()`, with the type `abortRequested`, then `cleanupSkipRequested` for the skip of the cleanup, and
 * the id of the user who requested it, if any. Each request is applied and recorded once, in any order: repeating one
 * changes nothing.
 *
 * `abort()` and `abortCleanup()` may be asynchronous, e.g. a call to the proxy running the backup: `handle()` then
 * returns the promise of the levels it applied, or that are being applied by a previous request. A level whose promise
 * rejects is not applied: its failure is recorded with `warning()`, with the type `abortFailed` or `cleanupSkipFailed`,
 * the reason in the message and the same user, and the next request applies it again, and records its info again.
 *
 * @param {object} params
 * @param {object} params.app
 * @param {() => void | Promise<void>} params.abort aborts the run
 * @param {() => void | Promise<void>} params.abortCleanup skips the cleanup of the run
 * @param {(message: string, data: object) => void} params.info records an info on the root task of the run
 * @param {(message: string, data: object) => void} [params.warning] records a warning on the root task of the run,
 *   needed when `abort()` or `abortCleanup()` may reject
 */
export function createAbortRequests({ app, abort, abortCleanup, info, warning = noop }) {
  /**
   * @param {() => void | Promise<void>} apply
   * @param {{ message: string, type: string }} requested the info recorded by a request
   * @param {{ message: string, type: string }} failed the warning recorded when `apply()` rejects
   * @returns {(requester: { userId?: string }) => void | Promise<void>} applies and records the level once, and returns
   *   its promise while it is being applied
   */
  function createLevel(apply, requested, failed) {
    let isRequested = false
    /** @type {Promise<void> | undefined} */
    let pending

    return requester => {
      // the run may be aborted in several ways at once, e.g. the cancellation of the job run and of the caller's task
      if (isRequested) {
        return pending
      }
      isRequested = true
      info(requested.message, { type: requested.type, ...requester })
      const promise = apply()
      if (promise !== undefined) {
        pending = promise.then(
          () => {
            pending = undefined
          },
          error => {
            isRequested = false
            pending = undefined
            warning(`${failed.message}: ${describeError(error)}`, { type: failed.type, ...requester })
            throw error
          }
        )
        return pending
      }
    }
  }

  const requestAbort = createLevel(
    abort,
    { message: 'abort requested', type: 'abortRequested' },
    { message: 'abort failed', type: 'abortFailed' }
  )
  const requestCleanupSkip = createLevel(
    abortCleanup,
    { message: 'cleanup skip requested', type: 'cleanupSkipRequested' },
    { message: 'cleanup skip failed', type: 'cleanupSkipFailed' }
  )

  /**
   * @param {unknown} _reason ignored: see above
   * @param {object} [opts]
   * @param {boolean} [opts.skipCleanup]
   * @returns {void | Promise<void>} a promise when one of the levels it applied is asynchronous
   */
  function handle(_reason, { skipCleanup = false } = {}) {
    // `tasks.abort()` and the abort listeners run synchronously in the context of the request that asked for it
    // only the id of the user: the task can be read by users who must not see the email of another one
    const userId = app.apiContext?.user?.id
    const requester = userId === undefined ? {} : { userId }

    const promises = [requestAbort(requester)]
    if (skipCleanup) {
      promises.push(requestCleanupSkip(requester))
    }

    if (promises.some(promise => promise !== undefined)) {
      return Promise.all(promises).then(noop)
    }
  }

  /**
   * @param {void | Promise<void>} promise the result of `handle()`
   * @returns {void | Promise<void>} the same, with its failure logged: the abort of a followed signal has no caller to
   *   report it to (it is also recorded on the root task, see `createLevel()`)
   */
  const logFailure = promise => promise?.catch(error => warn('failure on aborting a backup run', { error }))
  /** @returns {void | Promise<void>} requests level 1, on the abort of one of the followed signals */
  const onSignalAbort = () => logFailure(handle())
  /** @returns {void | Promise<void>} requests level 2, on the abort of the followed cleanup signal */
  const onCleanupSignalAbort = () => logFailure(handle(undefined, { skipCleanup: true }))

  /**
   * @param {object} params
   * @param {AbortSignal[]} [params.signals]
   * @param {AbortSignal} [params.cleanupSignal]
   * @returns {() => void} removes the listeners
   */
  function follow({ signals = [], cleanupSignal }) {
    const followed = signals.map(signal => [signal, onSignalAbort])
    if (cleanupSignal !== undefined) {
      followed.push([cleanupSignal, onCleanupSignalAbort])
    }

    for (const [signal, listener] of followed) {
      if (signal.aborted) {
        listener()
      } else {
        signal.addEventListener('abort', listener, { once: true })
      }
    }

    return () => {
      for (const [signal, listener] of followed) {
        signal.removeEventListener('abort', listener)
      }
    }
  }

  return { follow, handle }
}
