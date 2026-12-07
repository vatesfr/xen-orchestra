import { createLogger } from '@xen-orchestra/log'
import {
  isWorkerStopError,
  runBackupWorker as defaultRunBackupWorker,
} from '@xen-orchestra/backups/runBackupWorker.mjs'
import { getKillDelay, workerKilledInfo } from '@xen-orchestra/backups/_workerKill.mjs'
import { Task } from '@vates/task'

import { createAbortRequests } from './_abortRequests.mjs'
import { forwardResult } from '../../_handleBackupLog.mjs'
import { recordAbortedRun } from './_runInMainThread.mjs'

const { warn } = createLogger('xo:xo-mixins:backups-ng')

/**
 * Runs a backup in a backup worker process, as an abortable XO task.
 *
 * The run is aborted by the same requests as in the xo-server process (see `runInMainThread()`), which reach the worker
 * through the signals of `runBackupWorker()`. The task lives in the worker: the user who requested the abort is
 * recorded here, through the progress handler, once the worker has sent the start of the run task. A run already
 * aborted forks no worker: `recordAbortedRun()` records its run task, as in the xo-server process.
 *
 * When the worker ends without sending its result (killed after the skip of its cleanup, or by something else), the
 * run task and the tasks it left open are ended: `interrupted` when it was killed on abort or stopped with xo-server
 * (SIGTERM or SIGINT), `failure` otherwise. When the run task had already ended, the job follows it.
 *
 * @param {object} params
 * @param {object} params.app
 * @param {(log: object, event: object) => void} [params.onRootTaskStart]
 * @param {(log: object, event: object) => void} [params.onTaskUpdate]
 * @param {object} params.params parameters of the worker
 * @param {typeof defaultRunBackupWorker} [params.runBackupWorker] for the tests
 * @param {AbortSignal} [params.signal] the signal of the job run
 * @returns {Promise<unknown>} the result of the run task, as the worker sent it
 */
export async function runInWorker({
  app,
  onRootTaskStart,
  onTaskUpdate,
  params,
  runBackupWorker = defaultRunBackupWorker,
  signal,
}) {
  // the caller's signals, as in `runInMainThread()`
  const followedSignals = [Task.abortSignal, signal].filter(signal => signal !== undefined)
  const followedCleanupSignal = Task.cleanupSignal

  const aborted = recordAbortedRun({ app, jobData: params.jobData, onRootTaskStart, onTaskUpdate, signal })
  if (aborted !== undefined) {
    return aborted
  }

  const abortController = new AbortController()
  const cleanupController = new AbortController()

  /**
   * the log of the run task, once the worker has sent its start
   *
   * @type {{ id: string, result?: unknown } | undefined}
   */
  let rootLog
  /**
   * the end of the run task as the worker sent it: the backup log may then compute another status, e.g. `skipped`
   *
   * @type {{ status: string, result: unknown } | undefined}
   */
  let rootEnd
  /** @type {unknown} */
  let result

  /** @type {{ message: string, data: object }[]} */
  const pendingInfos = []
  /**
   * @param {string} message
   * @param {object} data
   */
  const info = (message, data) => {
    if (rootLog === undefined) {
      pendingInfos.push({ message, data })
    } else if (rootEnd === undefined) {
      onLogFct({ type: 'info', id: rootLog.id, timestamp: Date.now(), message, data })
    }
  }

  const { follow, handle } = createAbortRequests({
    app,
    abort: () => abortController.abort(),
    abortCleanup: () => cleanupController.abort(),
    info,
  })

  const onLogFct = app.tasks.createExternalProgressHandler({
    abort: handle,
    onRootTaskStart: (log, event) => {
      rootLog = log
      onRootTaskStart?.(log, event)
      for (const { message, data } of pendingInfos.splice(0)) {
        info(message, data)
      }
    },
    onRootTaskEnd: log => {
      rootEnd = { status: log.status, result: log.result }
      result = forwardResult(log)
    },
    onTaskUpdate,
  })

  const killDelay = getKillDelay(app.config)

  const unfollow = follow({ signals: followedSignals, cleanupSignal: followedCleanupSignal })
  try {
    await runBackupWorker(params, onLogFct, {
      signal: abortController.signal,
      cleanupSignal: cleanupController.signal,
      killDelay,
      onKill: () => {
        const { message, data } = workerKilledInfo(killDelay)
        info(message, data)
      },
    })
    return result
  } catch (error) {
    // the worker ended after the end of its run task, before sending its result: the job follows the run task, as
    // with the result
    if (rootEnd !== undefined) {
      return forwardResult(rootEnd)
    }

    if (rootLog !== undefined) {
      // killed on abort (`runBackupWorker()` rejects with the reason of the abort), or stopped with xo-server: the tasks
      // it left open are interrupted. They are not ended as a failure with the `AbortError`, which the backup log reads
      // as `interrupted` only for a task that received the abort: a worker stuck in its cleanup may never have
      // received it.
      const interrupted =
        error === abortController.signal.reason || error === cleanupController.signal.reason || isWorkerStopError(error)
      try {
        onLogFct.end({ status: interrupted ? 'interrupted' : 'failure', reason: error })
      } catch (endError) {
        // the end hook of the run task throws its result, which is the error itself
        if (endError !== rootLog.result) {
          warn('failure on ending the backup log of a worker', { error: endError })
        }
      }
    }

    throw error
  } finally {
    unfollow()
  }
}
