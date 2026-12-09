import { Task } from '@vates/task'

/**
 * Runs a step of the cleanup of a VM backup (retention, removal of snapshots) in its own subtask, so that the log shows
 * the step while it waits, e.g. on XAPI retrying the destruction of a snapshot still in use.
 *
 * The step still runs after an abort (level 1), and is skipped once the cleanup is skipped (level 2), the next run does
 * it. Once the run is aborted, its subtask is a `cleanup: true` one, which the library aborts right away once the
 * cleanup is skipped (`skipSubtasksAfterAbort` of the root task). The step then resolves without running: it is not an
 * error, the run already ends with its abort.
 *
 * @template T
 * @param {string} name of the subtask
 * @param {() => Promise<T>} fn
 * @returns {Promise<T | undefined>}
 */
export async function runCleanupStep(name, fn) {
  const aborted = Task.abortSignal?.aborted === true || Task.cleanupSignal?.aborted === true

  try {
    return await Task.run({ properties: { name }, cleanup: aborted }, fn)
  } catch (error) {
    const signal = Task.cleanupSignal
    if (signal?.aborted && error === signal.reason) {
      return
    }
    throw error
  }
}
