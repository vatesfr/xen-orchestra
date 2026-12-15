import ms from 'ms'
import { createLogger } from '@xen-orchestra/log'

const { warn } = createLogger('xo:backups:backupWorker')

// the longest delay of `setTimeout()`, which fires at once for a longer one
const MAX_KILL_DELAY = 2 ** 31 - 1

// above the 30 seconds between two progress reports of a merge (`RemoteDiskLineage` in `@xen-orchestra/backup-archive`),
// with a margin: a worker that merges is never killed
const MIN_KILL_DELAY = 60e3

// the default of `backups.workerKillDelay` in the config of xo-server and of the proxy, used in place of an invalid value:
// a mistake in this setting does not stop the backups
const DEFAULT_KILL_DELAY = 5 * 60e3

/**
 * `backups.workerKillDelay`, the `killDelay` option of `runBackupWorker()`.
 *
 * @param {{ getDuration(key: string): number }} config the config of xo-server or of the proxy
 * @returns {number | undefined} the delay in milliseconds, undefined when it is 0: the worker is then never killed
 */
export function getKillDelay(config) {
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

/**
 * A delay in words, as in the kill info.
 *
 * @param {number} delay in milliseconds
 * @returns {string}
 */
export function formatDelay(delay) {
  // `ms()` rounds the delay: 90 seconds would read "2 minutes"
  const long = ms(delay, { long: true })
  return ms(long) === delay ? long : `${delay / 1e3} seconds`
}

/**
 * The info recorded on the run task right before its worker is killed (the `onKill` option of `runBackupWorker()`).
 *
 * @param {number} delay the `killDelay` of the worker, in milliseconds
 * @returns {{ message: string, data: { type: 'workerKilled', delay: number } }}
 */
export function workerKilledInfo(delay) {
  return {
    message: `backup worker killed: nothing received from it for ${formatDelay(delay)} after the skip of the cleanup`,
    data: { type: 'workerKilled', delay },
  }
}
