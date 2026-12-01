/**
 * The abort requests of a backup run, wherever it runs (the xo-server process or a backup worker):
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
 * @param {object} params
 * @param {object} params.app
 * @param {() => void} params.abort aborts the run
 * @param {() => void} params.abortCleanup skips the cleanup of the run
 * @param {(message: string, data: object) => void} params.info records an info on the root task of the run
 */
export function createAbortRequests({ app, abort, abortCleanup, info }) {
  let isAbortRequested = false
  let isCleanupSkipRequested = false

  function handle(_reason, { skipCleanup = false } = {}) {
    // `tasks.abort()` and the abort listeners run synchronously in the context of the request that asked for it
    // only the id of the user: the task can be read by users who must not see the email of another one
    const userId = app.apiContext?.user?.id
    const requester = userId === undefined ? {} : { userId }

    // the run may be aborted in several ways at once, e.g. the cancellation of the job run and of the caller's task
    if (!isAbortRequested) {
      isAbortRequested = true
      info('abort requested', { type: 'abortRequested', ...requester })
      abort()
    }

    if (skipCleanup && !isCleanupSkipRequested) {
      isCleanupSkipRequested = true
      info('cleanup skip requested', { type: 'cleanupSkipRequested', ...requester })
      abortCleanup()
    }
  }

  const onSignalAbort = () => handle()
  const onCleanupSignalAbort = () => handle(undefined, { skipCleanup: true })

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
