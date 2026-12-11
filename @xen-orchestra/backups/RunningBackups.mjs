import { createLogger } from '@xen-orchestra/log'
import { makeOnProgress } from '@vates/task/combineEvents'
import { noSuchObject } from 'xo-common/api-errors.js'
import { serializeError, Task } from '@vates/task'

import { isWorkerStopError, runBackupWorker as defaultRunBackupWorker } from './runBackupWorker.mjs'
import { workerKilledInfo } from './_workerKill.mjs'

const { warn } = createLogger('xo:backups:RunningBackups')

/**
 * @param {{ id: string, status: string, tasks?: object[] }} taskLog a task log of `makeOnProgress()`
 * @returns {Generator<{ id: string, status: string }>} its tasks that have not ended, itself included, innermost first
 */
function* openTasks(taskLog) {
  const { tasks } = taskLog
  if (tasks !== undefined) {
    for (const subtask of tasks) {
      yield* openTasks(subtask)
    }
  }
  if (taskLog.status === 'pending') {
    yield taskLog
  }
}

/**
 * The backups an XO Proxy runs for xo-server, which sends their abort by the id of their root task: the id of the run
 * task xo-server sees in the events streamed by the proxy.
 *
 * The abort follows the rules of xo-server for the runs in its own process and in its backup workers: level 1 aborts
 * the run, `skipCleanup` also stops its cleanup (see `Task#abortCleanup()`). Each level applies once.
 */
export class RunningBackups {
  // the abort of each running backup, by the id of its root task
  /** @type {Map<string, (skipCleanup: boolean) => void>} */
  #aborts = new Map()

  /**
   * Aborts a running backup.
   *
   * @param {string} taskId the id of its root task
   * @param {object} [opts]
   * @param {boolean} [opts.skipCleanup] also stop its cleanup, aborting it first if needed
   * @throws {XoError} `noSuchObject` when no running backup has this root task, e.g. it has just ended
   */
  abort(taskId, { skipCleanup = false } = {}) {
    const abort = this.#aborts.get(taskId)
    if (abort === undefined) {
      noSuchObject(taskId, 'task')
    }
    abort(skipCleanup)
  }

  /**
   * Runs a backup in this process (`backups.disableWorkers`), in a root task whose events are sent to `onLog`.
   *
   * As in the xo-server process: the steps of an aborted run are skipped, except its cleanup, and an aborted run fails
   * with the abort, even when the backup resolves.
   *
   * @param {object} params
   * @param {object} params.properties properties of the root task
   * @param {(event: object) => void} params.onLog
   * @param {() => Promise<unknown>} params.run the backup, run inside the root task
   * @returns {Promise<unknown>} the result of the backup
   */
  async runInProcess({ properties, onLog, run }) {
    const task = new Task({ properties, onProgress: onLog, skipSubtasksAfterAbort: true })
    const { id } = task
    this.#aborts.set(id, skipCleanup => {
      task.abort()
      if (skipCleanup) {
        task.abortCleanup()
      }
    })
    try {
      return await task.run(async () => {
        const result = await run()

        // the runners handle the errors of the VM backups in their tasks and resolve: an aborted run must still end
        // with the abort, not as a success
        Task.abortSignal.throwIfAborted()

        return result
      })
    } finally {
      this.#aborts.delete(id)
    }
  }

  /**
   * Runs a backup in a backup worker, whose events are sent to `onLog`.
   *
   * Its root task lives in the worker: the backup can be aborted once the worker has sent its start, until its end.
   * After the skip of its cleanup, the worker is killed when it sends nothing for `killDelay`, and the kill is recorded
   * on the root task first.
   *
   * When the worker ends without sending its result, the tasks it left open are ended here, innermost first, with the
   * error of its end: `interrupted` when it was killed on abort or stopped with the proxy (SIGTERM or SIGINT),
   * `failure` otherwise. Only the proxy has this error: xo-server only sees the end of the events.
   *
   * @param {object} params
   * @param {object} params.params parameters of the worker
   * @param {(event: object) => void} params.onLog
   * @param {number} [params.killDelay] see `runBackupWorker()`
   * @param {typeof defaultRunBackupWorker} [params.runBackupWorker] for the tests
   * @returns {Promise<unknown>} the result of the backup
   */
  async runInWorker({ params, onLog, killDelay, runBackupWorker = defaultRunBackupWorker }) {
    const abortController = new AbortController()
    const cleanupController = new AbortController()

    // the log of the root task, once the worker has sent its start
    let root

    const abort = skipCleanup => {
      abortController.abort()
      if (skipCleanup) {
        cleanupController.abort()
      }
    }
    const follow = makeOnProgress({
      onRootTaskStart: log => {
        root = log
        this.#aborts.set(log.id, abort)
      },
      onRootTaskEnd: log => {
        this.#aborts.delete(log.id)
      },
    })
    const forward = event => {
      try {
        follow(event)
      } catch (error) {
        warn('event of a backup worker not followed', { error, event })
      }
      onLog(event)
    }

    try {
      return await runBackupWorker(params, forward, {
        signal: abortController.signal,
        cleanupSignal: cleanupController.signal,
        killDelay,
        // the kill follows a skip of the cleanup, which needs the root task
        onKill: () => forward({ type: 'info', id: root.id, timestamp: Date.now(), ...workerKilledInfo(killDelay) }),
      })
    } catch (error) {
      if (root?.status === 'pending') {
        const killedOnAbort = error === abortController.signal.reason || error === cleanupController.signal.reason
        const status = killedOnAbort || isWorkerStopError(error) ? 'interrupted' : 'failure'
        // as the events of the worker, which reach xo-server as JSON
        const result = error instanceof Error ? serializeError(error) : error
        for (const { id } of [...openTasks(root)]) {
          forward({ type: 'end', id, timestamp: Date.now(), status, result })
        }
      }
      throw error
    } finally {
      if (root !== undefined) {
        this.#aborts.delete(root.id)
      }
    }
  }
}
