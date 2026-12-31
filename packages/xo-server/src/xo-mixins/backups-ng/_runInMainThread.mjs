import { Task } from '@vates/task'

import { createAbortRequests } from './_abortRequests.mjs'

/**
 * Runs a backup in the xo-server process (`backups.disableWorkers`), as an abortable XO task.
 *
 * The run is aborted by:
 * - `app.tasks.abort(id)` on its root task,
 * - `signal`, the cancellation of the job run (`jobs.cancelJobRun()`),
 * - the abort of the task this function is called from, if any (e.g. the REST action "run schedule"): the backup
 *   task has its own `onProgress`, so it does not follow that task by itself. The same goes for the skip of its
 *   cleanup (`abortCleanup()`), which skips the cleanup of the run.
 *
 * A second request, `app.tasks.abort(id, reason, { skipCleanup: true })`, also stops the cleanup of the run (the
 * cleanup signal of the task, see `Task#abortCleanup()`).
 *
 * How the requests are applied and recorded: see `createAbortRequests()`.
 *
 * @param {object} params
 * @param {object} params.app
 * @param {() => Promise<unknown>} params.fn the backup, run inside the root task
 * @param {(log: object, event: object) => void} [params.onRootTaskStart]
 * @param {(log: object, event: object) => void} [params.onTaskUpdate]
 * @param {object} params.properties properties of the root task
 * @param {AbortSignal} [params.signal] the signal of the job run
 * @returns {Promise<unknown>} the result of `fn`
 */
export async function runInMainThread({ app, fn, onRootTaskStart, onTaskUpdate, properties, signal }) {
  // the caller's signals are read before creating the backup task, which is not a subtask of the caller's task
  const followedSignals = [Task.abortSignal, signal].filter(signal => signal !== undefined)
  const followedCleanupSignal = Task.cleanupSignal

  // only called once the task below has started
  const { follow, handle } = createAbortRequests({
    app,
    abort: () => task.abort(),
    abortCleanup: () => task.abortCleanup(),
    info: (message, data) => task.info(message, data),
  })

  const task = new Task({
    properties,
    onProgress: app.tasks.createExternalProgressHandler({ abort: handle, onRootTaskStart, onTaskUpdate }),
    // the remaining steps of an aborted backup are skipped, except its cleanup
    skipSubtasksAfterAbort: true,
  })

  let unfollow
  try {
    return await task.run(async () => {
      unfollow = follow({ signals: followedSignals, cleanupSignal: followedCleanupSignal })

      // a followed signal already aborted has aborted the run: the backup is not run
      Task.abortSignal.throwIfAborted()

      const result = await fn()

      // the runners handle the errors of the VM backups in their tasks and resolve: an aborted run must still end
      // with the abort, not as a success
      Task.abortSignal.throwIfAborted()

      return result
    })
  } finally {
    unfollow?.()
  }
}

/**
 * A run already aborted by one of the signals `runInMainThread()` follows is not run: its run task is recorded as
 * `runInMainThread()` does, so that its job is `interrupted` as in the xo-server process. Called by `runOnProxy()`
 * before it sends the run to the proxy.
 *
 * @param {object} params
 * @param {object} params.app
 * @param {object} params.jobData
 * @param {(log: object, event: object) => void} [params.onRootTaskStart]
 * @param {(log: object, event: object) => void} [params.onTaskUpdate]
 * @param {AbortSignal} [params.signal] the signal of the job run
 * @returns {Promise<never> | undefined} rejects with the abort, `undefined` when the run is not aborted
 */
export function recordAbortedRun({ app, jobData, onRootTaskStart, onTaskUpdate, signal }) {
  if ([Task.abortSignal, Task.cleanupSignal, signal].some(signal => signal?.aborted)) {
    return runInMainThread({
      app,
      fn: async () => {},
      onRootTaskStart,
      onTaskUpdate,
      properties: { name: 'backup run', ...jobData },
      signal,
    })
  }
}
