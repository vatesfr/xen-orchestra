import { createLogger } from '@xen-orchestra/log'
import { forbiddenOperation, invalidParameters, noSuchObject } from 'xo-common/api-errors.js'
import { Task } from '@vates/task'

import { createExternalRun } from './_externalRun.mjs'
import { proxyConnectionLostError } from './_proxyConnectionLost.mjs'
import { recordAbortedRun } from './_runInMainThread.mjs'

const { warn } = createLogger('xo:xo-mixins:backups-ng')

const METHOD_NOT_FOUND = -32601

/**
 * Runs a backup on an XO Proxy, as an abortable XO task.
 *
 * The run is aborted by the same requests as in the xo-server process (see `runInMainThread()`), sent to the proxy
 * with `backup.abort` once it has sent the start of the run task, whose id is the one the proxy knows. A request made
 * before is sent then, and settles once sent, so that a failed one is applied again by the next request. If the log
 * stream ends before, the proxy ran nothing and the request is done; if it breaks, the request fails, since the backup
 * may still run on the proxy. A run already aborted is not sent to the proxy: `recordAbortedRun()` records its run
 * task, as in the xo-server process. A proxy too old to stream the logs of the run is too old to abort it as well: the
 * requests fail.
 *
 * When the log stream of the proxy stops before the end of the run task, the run task and the tasks it left open are
 * ended: `failure` when the proxy ended the stream (it is too old to end the tasks of a dead worker, or it has a bug),
 * `interrupted` when the connection was lost, since the backup may still run on the proxy (see
 * `proxyConnectionLostError()`).
 *
 * @param {object} params
 * @param {object} params.app
 * @param {(log: object, event: object) => void} [params.onRootTaskStart]
 * @param {(log: object, event: object) => void} [params.onTaskUpdate]
 * @param {object} params.params parameters of `backup.run`
 * @param {string} params.proxyId
 * @param {AbortSignal} [params.signal] the signal of the job run
 * @returns {Promise<unknown>} the result of the run task, as the proxy sent it
 */
export async function runOnProxy({ app, onRootTaskStart, onTaskUpdate, params, proxyId, signal }) {
  // the caller's signals, as in `runInMainThread()`
  const followedSignals = [Task.abortSignal, signal].filter(signal => signal !== undefined)
  const followedCleanupSignal = Task.cleanupSignal

  const aborted = recordAbortedRun({ app, jobData: params.jobData, onRootTaskStart, onTaskUpdate, signal })
  if (aborted !== undefined) {
    return aborted
  }

  /**
   * @param {unknown} [cause]
   * @returns {Error} `forbiddenOperation`, as the abort of a task that cannot be aborted
   */
  const tooOldError = cause => {
    // the factories of xo-common throw the error they create, and the callers need it as a value
    try {
      forbiddenOperation('abort', `the proxy ${proxyId} is too old to abort a backup, upgrade it`)
    } catch (error) {
      if (cause !== undefined) {
        error.cause = cause
      }
      return error
    }
  }

  /**
   * @param {boolean} skipCleanup
   * @returns {Promise<void>}
   */
  const sendAbort = async skipCleanup => {
    try {
      await app.callProxyMethod(proxyId, 'backup.abort', { taskId: run.rootLog.id, skipCleanup })
    } catch (error) {
      if (error?.code === METHOD_NOT_FOUND) {
        throw tooOldError(error)
      }
      // the run has ended on the proxy, and its end is on its way
      if (!noSuchObject.is(error)) {
        throw error
      }
    }
  }

  /**
   * the requests made before the start of the run task, sent once the proxy has sent it
   *
   * @type {{ skipCleanup: boolean, resolve: () => void, reject: (error: unknown) => void }[]}
   */
  const pendingAborts = []
  let canAbort = true
  /**
   * @param {boolean} skipCleanup
   * @returns {Promise<void>} settles once the request is sent
   */
  const requestAbort = skipCleanup => {
    if (!canAbort) {
      return Promise.reject(tooOldError())
    }
    return run.rootLog === undefined
      ? new Promise((resolve, reject) => pendingAborts.push({ skipCleanup, resolve, reject }))
      : sendAbort(skipCleanup)
  }

  const run = createExternalRun({
    app,
    abort: () => requestAbort(false),
    abortCleanup: () => requestAbort(true),
    onRootTaskStart: (log, event) => {
      onRootTaskStart?.(log, event)
      for (const { skipCleanup, resolve, reject } of pendingAborts.splice(0)) {
        sendAbort(skipCleanup).then(resolve, reject)
      }
    },
    onTaskUpdate,
  })

  const unfollow = run.follow({ signals: followedSignals, cleanupSignal: followedCleanupSignal })
  try {
    /** @type {AsyncIterable<object>} */
    let logsStream
    try {
      logsStream = await app.callProxyMethod(
        proxyId,
        'backup.run',
        { ...params, streamLogs: true },
        { assertType: 'iterator' }
      )
    } catch (error) {
      if (invalidParameters.is(error)) {
        // such a proxy predates `backup.abort`, and its run has no task id to send it with
        canAbort = false
        for (const { reject } of pendingAborts.splice(0)) {
          reject(tooOldError())
        }
        // wait for the result to properly reset backup listing cache in `finally`
        return await app.callProxyMethod(proxyId, 'backup.run', params)
      }
      throw error
    }

    /** @type {unknown} */
    let streamError
    let streamBroken = false
    try {
      for await (const event of logsStream) {
        try {
          run.onLogFct(event)
        } catch (error) {
          // the end of the run task throws its result, which is handled below; any other error is only logged, as for
          // the events of a backup worker (see `runBackupWorker()`)
          if (run.rootEnd === undefined) {
            warn('event of a proxy not handled', { error, event, proxyId })
          }
        }
      }
    } catch (error) {
      streamError = error
      streamBroken = true
    }

    if (run.rootEnd !== undefined) {
      return run.result()
    }

    if (run.rootLog === undefined) {
      if (streamBroken) {
        const error = proxyConnectionLostError(proxyId, streamError)
        for (const { reject } of pendingAborts.splice(0)) {
          reject(error)
        }
        throw streamError
      }
      return
    }

    const [status, error] = streamBroken
      ? ['interrupted', proxyConnectionLostError(proxyId, streamError)]
      : ['failure', new Error(`the proxy ${proxyId} ended the backup log before the end of the backup`)]
    run.end(status, error)
    throw error
  } finally {
    unfollow()
    // the run ended before the proxy sent its run task, and it ran nothing
    for (const { resolve } of pendingAborts.splice(0)) {
      resolve()
    }
  }
}
