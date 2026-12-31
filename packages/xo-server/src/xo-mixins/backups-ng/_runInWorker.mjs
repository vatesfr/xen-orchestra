import {
  isWorkerStopError,
  runBackupWorker as defaultRunBackupWorker,
} from '@xen-orchestra/backups/runBackupWorker.mjs'
import { getKillDelay, workerKilledInfo } from '@xen-orchestra/backups/_workerKill.mjs'
import { Task } from '@vates/task'

import { createExternalRun } from './_externalRun.mjs'

/**
 * Runs a backup in a backup worker process, as an abortable XO task.
 *
 * The run is aborted by the same requests as in the xo-server process (see `runInMainThread()`), which reach the worker
 * through the signals of `runBackupWorker()`. The task lives in the worker: the user who requested the abort is
 * recorded here, through the progress handler, once the worker has sent the start of the run task.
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

  const abortController = new AbortController()
  const cleanupController = new AbortController()

  const run = createExternalRun({
    app,
    abort: () => abortController.abort(),
    abortCleanup: () => cleanupController.abort(),
    onRootTaskStart,
    onTaskUpdate,
  })

  const killDelay = getKillDelay(app.config)

  const unfollow = run.follow({ signals: followedSignals, cleanupSignal: followedCleanupSignal })
  try {
    // a run aborted before it starts still forks the worker: its run task records the abort and ends `interrupted`, as
    // in `runInMainThread()`
    await runBackupWorker(params, run.onLogFct, {
      signal: abortController.signal,
      cleanupSignal: cleanupController.signal,
      killDelay,
      onKill: () => {
        const { message, data } = workerKilledInfo(killDelay)
        run.record('info', message, data)
      },
    })
    return run.result()
  } catch (error) {
    // the worker ended after the end of its run task, before sending its result: the job follows the run task, as
    // with the result
    if (run.rootEnd !== undefined) {
      return run.result()
    }

    if (run.rootLog !== undefined) {
      // killed on abort (`runBackupWorker()` rejects with the reason of the abort), or stopped with xo-server: the tasks
      // it left open are interrupted. They are not ended as a failure with the `AbortError`, which the backup log reads
      // as `interrupted` only for a task that received the abort: a worker stuck in its cleanup may never have
      // received it.
      const interrupted =
        error === abortController.signal.reason || error === cleanupController.signal.reason || isWorkerStopError(error)
      run.end(interrupted ? 'interrupted' : 'failure', error)
    }

    throw error
  } finally {
    unfollow()
  }
}
