import { createLogger } from '@xen-orchestra/log'

const { info, warn } = createLogger('xo:backups-ng')

// delays before the attempts to follow a backup run again after its stream was lost, the last one is repeated
export const FOLLOW_AGAIN_DELAYS = [1e3, 5e3, 15e3, 30e3, 60e3]

// the proxy answered with an error, e.g. it does not know the run anymore (it restarted) or does not implement
// `backup.watchRun`: trying again would not help, unlike for a failure of the connection
const isProxyError = error => typeof error?.code === 'number'

const sleep = (delay, signal) =>
  new Promise(resolve => {
    if (signal?.aborted) {
      return resolve()
    }
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, delay)
    signal?.addEventListener('abort', onAbort, { once: true })
  })

// thrown when the events of a backup run cannot be received anymore while its root task has not ended
export class BackupRunLostError extends Error {
  constructor(cause) {
    super('the events of the backup run on the proxy have been lost', { cause })
    this.name = 'BackupRunLostError'
  }
}

/**
 * Runs a backup job on a proxy, and feeds the task events of the run to `onEvent` until the end of its root task.
 *
 * The proxy goes on running a job when the stream of its events is lost (network failure, timeout…): the run is then
 * followed again with `backup.watchRun`, from the first event which has not been received, until it ends or
 * `followAgainTimeout` ms have passed without receiving an event.
 *
 * An error thrown by `onEvent` stops following the run and is rethrown.
 *
 * @param {object} opts
 * @param {(method: string, params: object) => Promise<AsyncIterable<object>>} opts.callProxyMethod
 * @param {string} opts.jobId
 * @param {(event: object) => void} opts.onEvent
 * @param {object} opts.params params of `backup.run`
 * @param {number} opts.followAgainTimeout
 * @param {AbortSignal} [opts.signal] stops trying to follow the run again
 * @throws {BackupRunLostError} if the run has not ended and cannot be followed again
 */
export async function followProxyBackupRun({ callProxyMethod, jobId, onEvent, params, followAgainTimeout, signal }) {
  let stream = await callProxyMethod('backup.run', { ...params, streamLogs: true })
  // whether `stream` is the one of `backup.watchRun`, which follows the run until its end
  let watching = false

  // number of events of the run which have been received, see `backup.watchRun`
  let nEvents = 0
  let rootId
  let rootEnded = false

  while (true) {
    let lossError
    const iterator = stream[Symbol.asyncIterator]()
    while (true) {
      let cursor
      try {
        cursor = await iterator.next()
      } catch (error) {
        lossError = error
        break
      }
      if (cursor.done) {
        break
      }

      const event = cursor.value
      if (event?.type === 'watching') {
        // first value of `backup.watchRun`, not an event of the run
        continue
      }
      ++nEvents
      if (rootId === undefined && event.type === 'start' && event.parentId === undefined) {
        rootId = event.id
      }

      try {
        onEvent(event)
      } catch (error) {
        stream.destroy?.()
        throw error
      }

      if (event.type === 'end' && event.id === rootId) {
        rootEnded = true
      }
    }

    if (rootEnded) {
      return
    }

    if (watching && lossError === undefined) {
      // `backup.watchRun` follows the run until its end: the run is over on the proxy without having ended its root
      // task
      throw new BackupRunLostError(new Error('the backup run ended on the proxy without the end of its root task'))
    }

    // the stream failed, or ended (e.g. the proxy restarted) before the end of the run
    lossError ??= new Error('the stream of the backup run ended before the run')

    warn('the events of a backup run on a proxy have been lost, following it again', {
      error: lossError,
      jobId,
      nEvents,
    })

    stream = await followAgain({ callProxyMethod, jobId, lossError, nEvents, followAgainTimeout, signal })
    watching = true
  }
}

async function followAgain({ callProxyMethod, jobId, lossError, nEvents, followAgainTimeout, signal }) {
  const lostAt = Date.now()
  for (let attempt = 0; ; ++attempt) {
    const delay = FOLLOW_AGAIN_DELAYS[Math.min(attempt, FOLLOW_AGAIN_DELAYS.length - 1)]
    if (signal?.aborted || Date.now() + delay - lostAt > followAgainTimeout) {
      throw new BackupRunLostError(lossError)
    }
    await sleep(delay, signal)
    if (signal?.aborted) {
      throw new BackupRunLostError(lossError)
    }

    try {
      const stream = await callProxyMethod('backup.watchRun', { jobId, since: nEvents })
      info('following again a backup run on a proxy', { attempt, jobId, nEvents })
      return stream
    } catch (error) {
      if (isProxyError(error)) {
        warn('cannot follow again a backup run on a proxy', { error, jobId })
        throw new BackupRunLostError(lossError)
      }
      warn('failure while trying to follow again a backup run on a proxy', { attempt, error, jobId })
    }
  }
}
