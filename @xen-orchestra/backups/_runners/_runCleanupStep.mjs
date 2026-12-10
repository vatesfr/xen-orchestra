import { Task } from '@vates/task'

/**
 * Runs a step of the cleanup of a VM backup (retention, removal of snapshots): it still runs after an abort (level 1),
 * and is skipped once the cleanup is skipped (level 2), the next run does it.
 *
 * As the retention of the incremental writers, the step runs inline while the run is not aborted, so a normal run logs
 * no task for it. Once the run is aborted, it runs in a `cleanup: true` subtask, which the library aborts right away
 * once the cleanup is skipped (`skipSubtasksAfterAbort` of the root task). The step then resolves without running: it
 * is not an error, the run already ends with its abort.
 *
 * @template T
 * @param {string} name of the subtask
 * @param {() => Promise<T>} fn
 * @returns {Promise<T | undefined>}
 */
export async function runCleanupStep(name, fn) {
  if (Task.abortSignal?.aborted !== true && Task.cleanupSignal?.aborted !== true) {
    return fn()
  }

  try {
    return await Task.run({ properties: { name }, cleanup: true }, fn)
  } catch (error) {
    const signal = Task.cleanupSignal
    if (signal?.aborted && error === signal.reason) {
      return
    }
    throw error
  }
}
