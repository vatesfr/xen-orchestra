import { createLogger } from '@xen-orchestra/log'

import { createAbortRequests } from './_abortRequests.mjs'
import { forwardResult } from '../../_handleBackupLog.mjs'

const { warn } = createLogger('xo:xo-mixins:backups-ng')

/**
 * The run task of a backup run outside the xo-server process (a backup worker or an XO Proxy), as an abortable XO
 * task: `onLogFct` receives the events the run sends, and the abort requests (see `createAbortRequests()`) are
 * recorded on its run task. A record made before the start of the run task is recorded then, and one made after its
 * end is dropped.
 *
 * @param {object} params
 * @param {object} params.app
 * @param {() => void | Promise<void>} params.abort aborts the run
 * @param {() => void | Promise<void>} params.abortCleanup skips the cleanup of the run
 * @param {(log: object, event: object) => void} [params.onRootTaskStart]
 * @param {(log: object, event: object) => void} [params.onTaskUpdate]
 */
export function createExternalRun({ app, abort, abortCleanup, onRootTaskStart, onTaskUpdate }) {
  /**
   * the log of the run task, once the run has sent its start
   *
   * @type {{ id: string, result?: unknown } | undefined}
   */
  let rootLog
  /**
   * the end of the run task as the run sent it: the backup log may then compute another status, e.g. `skipped`
   *
   * @type {{ status: string, result: unknown } | undefined}
   */
  let rootEnd

  /** @type {{ type: 'info' | 'warning', message: string, data: object }[]} */
  const pendingRecords = []
  /**
   * @param {'info' | 'warning'} type
   * @param {string} message
   * @param {object} data
   */
  const record = (type, message, data) => {
    if (rootLog === undefined) {
      pendingRecords.push({ type, message, data })
    } else if (rootEnd === undefined) {
      onLogFct({ type, id: rootLog.id, timestamp: Date.now(), message, data })
    }
  }

  const { follow, handle } = createAbortRequests({
    app,
    abort,
    abortCleanup,
    info: (message, data) => record('info', message, data),
    warning: (message, data) => record('warning', message, data),
  })

  const onLogFct = app.tasks.createExternalProgressHandler({
    abort: handle,
    onRootTaskStart: (log, event) => {
      rootLog = log
      onRootTaskStart?.(log, event)
      for (const { type, message, data } of pendingRecords.splice(0)) {
        record(type, message, data)
      }
    },
    onRootTaskEnd: log => {
      rootEnd = { status: log.status, result: log.result }
    },
    onTaskUpdate,
  })

  return {
    follow,
    onLogFct,
    record,

    get rootLog() {
      return rootLog
    },

    get rootEnd() {
      return rootEnd
    },

    /**
     * @returns {unknown} the result of the run task, as the run sent it, `undefined` if it has not ended
     */
    result() {
      if (rootEnd === undefined) {
        return
      }
      // a proxy ends the run task of a dead worker as `interrupted`, and `forwardResult()` returns the result of such
      // a task: the job would return its error as a success
      if (rootEnd.status === 'interrupted') {
        throw rootEnd.result
      }
      return forwardResult(rootEnd)
    },

    /**
     * Ends the run task and the tasks it left open, when the run stopped before sending the end of its run task.
     *
     * @param {'failure' | 'interrupted'} status
     * @param {unknown} error
     */
    end(status, error) {
      try {
        onLogFct.end({ status, reason: error })
      } catch (endError) {
        // the end hook of the run task throws its result, which is the error itself
        if (endError !== rootLog?.result) {
          warn('failure on ending the backup log of an external run', { error: endError, taskId: rootLog?.id })
        }
      }
    },
  }
}
