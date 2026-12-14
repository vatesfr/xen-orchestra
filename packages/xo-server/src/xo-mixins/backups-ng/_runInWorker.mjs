import ms from 'ms'
import { createLogger } from '@xen-orchestra/log'
import { runBackupWorker as defaultRunBackupWorker } from '@xen-orchestra/backups/runBackupWorker.mjs'
import { Task } from '@vates/task'

import { createAbortRequests } from './_abortRequests.mjs'
import { forwardResult } from '../../_handleBackupLog.mjs'
import { isWorkerStopError } from '../backups-ng-logs.mjs'

const { warn } = createLogger('xo:xo-mixins:backups-ng')

// the longest delay of `setTimeout()`, which fires at once for a longer one
const MAX_KILL_DELAY = 2 ** 31 - 1

// above the 30 seconds between two progress reports of a merge (`RemoteDiskLineage` in `@xen-orchestra/backup-archive`),
// with a margin: a worker that merges is never killed
const MIN_KILL_DELAY = 60e3

// the default of `backups.workerKillDelay` in config.toml, used in place of an invalid value: a mistake in this setting
// does not stop the backups
const DEFAULT_KILL_DELAY = 5 * 60e3

// `backups.workerKillDelay`, undefined when it is 0: the worker is then never killed
function getKillDelay(config) {
  let delay
  try {
    delay = config.getDuration('backups.workerKillDelay')
  } catch (error) {
    warn(`invalid backups.workerKillDelay, ${formatDelay(DEFAULT_KILL_DELAY)} used`, { error })
    return DEFAULT_KILL_DELAY
  }
  if (delay === 0) {
    return
  }
  if (!(delay >= MIN_KILL_DELAY && delay <= MAX_KILL_DELAY)) {
    warn(
      `backups.workerKillDelay must be 0 or between ${MIN_KILL_DELAY} and ${MAX_KILL_DELAY} ms, ${formatDelay(DEFAULT_KILL_DELAY)} used`,
      { delay }
    )
    return DEFAULT_KILL_DELAY
  }
  return delay
}

// `ms()` rounds the delay: 90 seconds would read "2 minutes"
function formatDelay(delay) {
  const long = ms(delay, { long: true })
  return ms(long) === delay ? long : `${delay / 1e3} seconds`
}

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

  // the log of the run task, once the worker has sent its start
  let rootLog
  // the end of the run task as the worker sent it: the backup log may then compute another status, e.g. `skipped`
  let rootEnd
  let result

  const pendingInfos = []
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
    // a run aborted before it starts still forks the worker: its run task records the abort and ends `interrupted`, as
    // in `runInMainThread()`
    await runBackupWorker(params, onLogFct, {
      signal: abortController.signal,
      cleanupSignal: cleanupController.signal,
      killDelay,
      onKill: () =>
        info(
          `backup worker killed: nothing received from it for ${formatDelay(killDelay)} after the skip of the cleanup`,
          {
            type: 'workerKilled',
            delay: killDelay,
          }
        ),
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
