import { createLogger } from '@xen-orchestra/log'
import { AbstractRequest } from './abstract.js'

const log = createLogger('xo:qa-test:task')

/**
 * Tells whether fetch stopped waiting for an answer, which it does after 5 minutes (undici's `headersTimeout`).
 *
 * @param {Error} error
 * @returns {boolean}
 */
const isHeadersTimeout = error => error.cause?.code === 'UND_ERR_HEADERS_TIMEOUT'

/**
 * Specialized request handler for XenOrchestra tasks, such as the run task of a backup job.
 *
 * `details(id)` returns a task with its subtasks (`tasks`) and its infos.
 *
 * @class TaskRequest
 * @extends AbstractRequest
 */
export class TaskRequest extends AbstractRequest {
  /**
   * REST API endpoint for tasks
   * @type {string}
   */
  endpoint = 'tasks'

  /**
   * Aborts a task with `POST /rest/v0/tasks/:id/actions/abort?sync=true`, which answers once the abort is requested,
   * not at the end of the task.
   *
   * @param {string} id - Task ID
   * @param {Object} [options]
   * @param {boolean} [options.skipCleanup=false] - Stop the cleanup of a backup run too (level 2), sent in the body
   * @returns {Promise<void>}
   * @throws {Error & {status: number, body: string}} 403 `forbiddenOperation` for a task that cannot be aborted,
   *   404 `noSuchObject` for an ended one
   */
  async abort(id, { skipCleanup = false } = {}) {
    this._ensureConnected()

    log.debug('Aborting task', { id, skipCleanup })
    await this.dispatchClient.restApiClient.post(
      `/rest/v0/tasks/${id}/actions/abort?sync=true`,
      skipCleanup ? { skipCleanup: true } : undefined
    )
  }

  /**
   * Waits for the end of a task with `GET /rest/v0/tasks/:id?wait=true`, which answers once the task is no longer
   * `pending`.
   *
   * @param {string} id - Task ID
   * @param {Object} [options]
   * @param {AbortSignal} [options.signal] - Stops waiting, after an hour by default: node:test does not stop the body
   *   of a test that times out, and a wait for a stuck task would keep the test file running
   * @returns {Promise<Object>} The ended task
   * @throws {Error} When the task has not ended before `signal` is aborted
   */
  async wait(id, { signal = AbortSignal.timeout(60 * 60_000) } = {}) {
    this._ensureConnected()

    for (;;) {
      try {
        return await this.dispatchClient.restApiClient.get(`/rest/v0/tasks/${id}?wait=true`, {
          signal,
          isExpectedError: isHeadersTimeout,
        })
      } catch (error) {
        if (signal.aborted) {
          throw new Error(`stopped waiting for the task ${id}, still pending`, { cause: error })
        }
        if (!isHeadersTimeout(error)) {
          throw error
        }
        log.debug('Still waiting for the task', { id })
      }
    }
  }
}
