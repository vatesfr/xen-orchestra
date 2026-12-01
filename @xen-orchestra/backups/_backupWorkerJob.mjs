import { createLogger } from '@xen-orchestra/log'
import { serializeError, Task } from '@vates/task'

const { debug } = createLogger('xo:backups:worker')

/**
 * The run of a backup in a backup worker, driven by the messages of `runBackupWorker()`.
 *
 * Separate from `_backupWorker.mjs`, which configures the process when it is imported.
 */
export class BackupWorkerJob {
  #emitMessage

  // root task of the run, only when its events are sent to xo-server (`runWithLogs`)
  #task

  /**
   * @param {(message: object) => void} emitMessage sends a message to xo-server
   */
  constructor(emitMessage) {
    this.#emitMessage = emitMessage
  }

  /**
   * Runs the backup, sends the events of its tasks (with `runWithLogs`), then its result.
   *
   * The root task is set before the first `await`: an `abort` message, which xo-server sends after `run`, always
   * finds it.
   *
   * @param {{ data: object, runWithLogs: boolean }} message
   * @param {() => Promise<unknown>} runBackup
   */
  async run({ data, runWithLogs }, runBackup) {
    let result, status
    try {
      if (runWithLogs) {
        const task = new Task({
          properties: { name: 'backup run', ...data.jobData },
          // the steps of an aborted backup are skipped, as when the backup runs in the main thread
          skipSubtasksAfterAbort: true,
          onProgress: event => this.#emitMessage({ data: event, type: 'log' }),
        })
        this.#task = task
        result = await task.run(async () => {
          const backupResult = await runBackup()

          // the runners handle the errors of the VM backups in their tasks and resolve: an aborted run must still end
          // with the abort, not as a success
          Task.abortSignal.throwIfAborted()

          return backupResult
        })
      } else {
        result = await runBackup()
      }
      status = 'success'
    } catch (error) {
      // sent as JSON, which drops the properties of an `Error`: xo-server would get `{}` instead of the `AbortError`
      result = serializeError(error)
      status = 'failure'
    }

    this.#emitMessage({ type: 'result', result, status })
  }

  /**
   * Aborts the run without a reason, so that the backup code sees an `AbortError`, then stops its cleanup with
   * `skipCleanup`.
   *
   * @param {{ skipCleanup?: boolean }} message
   */
  abort({ skipCleanup = false }) {
    const task = this.#task
    if (task === undefined || task.status !== 'pending') {
      debug('abort ignored: no running task', { skipCleanup })
      return
    }

    task.abort()
    if (skipCleanup) {
      task.abortCleanup()
    }
  }
}
