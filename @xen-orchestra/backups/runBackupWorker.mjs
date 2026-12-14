import { createLogger } from '@xen-orchestra/log'
import { fork } from 'child_process'

const { warn } = createLogger('xo:backups:backupWorker')

const PATH = new URL('_backupWorker.mjs', import.meta.url).pathname

// delay between SIGTERM and SIGKILL when the worker is killed
const SIGKILL_DELAY = 10e3

// delay after SIGKILL before the run stops waiting for the worker to be gone: a process in uninterruptible I/O (hard
// network mount) survives SIGKILL until the I/O returns
const GIVE_UP_DELAY = 10e3

/**
 * The error of a worker that ended without sending its result, and that was not killed on purpose.
 *
 * Exported for the tests.
 *
 * @param {number | null} exitCode
 * @param {string | null} signal
 * @returns {Error}
 */
export function workerExitError(exitCode, signal) {
  let message
  if (signal === 'SIGKILL') {
    message = 'backup worker killed by SIGKILL, possibly by the out-of-memory killer of the system'
  } else if (signal === 'SIGABRT') {
    message = 'backup worker ended by SIGABRT, possibly out of JavaScript heap memory'
  } else if (signal !== null) {
    message = `backup worker killed by ${signal}`
  } else {
    message = `backup worker exited with code ${exitCode} before the end of the backup`
  }
  return Object.assign(new Error(message), { exitCode, signal })
}

/**
 * Whether an error of `workerExitError()` is the stop of the worker by SIGTERM or SIGINT: the service manager or the
 * terminal sends them to the backup workers too when it stops xo-server or the proxy, so the run is interrupted rather
 * than failed.
 *
 * @param {unknown} error
 * @returns {boolean}
 */
export const isWorkerStopError = error => error?.signal === 'SIGTERM' || error?.signal === 'SIGINT'

/**
 * Runs a backup in a dedicated worker process.
 *
 * @param {object} params
 * @param {(data: object) => void} [onLog] receives the events of the tasks of the backup
 * @param {object} [opts]
 * @param {AbortSignal} [opts.signal] aborts the backup. Requires `onLog`.
 * @param {AbortSignal} [opts.cleanupSignal] stops the cleanup of the backup, and aborts it (see `Task#abortCleanup()`).
 *   Requires `onLog`.
 * @param {number} [opts.killDelay] once the cleanup is stopped, the worker is killed (SIGTERM, then SIGKILL) when it
 *   has sent no log for this delay in milliseconds. Without it, the worker is never killed.
 * @param {() => void} [opts.onKill] called right before the worker is killed
 * @param {string} [opts._workerPath] for the tests only
 * @param {number} [opts._sigkillDelay] for the tests only
 * @param {number} [opts._giveUpDelay] for the tests only
 * @param {typeof fork} [opts._fork] for the tests only
 * @returns {Promise<unknown>} the result of the backup. When the worker ends without sending it, rejects with the
 *   reason of the abort if it was killed on purpose, with `workerExitError()` otherwise. A worker that outlives its
 *   SIGKILL does not keep the backup waiting: it rejects with the reason of the abort after a delay, even if the worker
 *   is still there.
 */
export function runBackupWorker(
  params,
  onLog,
  {
    signal,
    cleanupSignal,
    killDelay,
    onKill,
    _workerPath = PATH,
    _sigkillDelay = SIGKILL_DELAY,
    _giveUpDelay = GIVE_UP_DELAY,
    _fork = fork,
  } = {}
) {
  return new Promise((resolve, reject) => {
    // the worker would ignore the abort, and the kill on inactivity would kill a worker that never sends a log
    if (onLog === undefined && (signal !== undefined || cleanupSignal !== undefined)) {
      throw new TypeError('runBackupWorker(): signal and cleanupSignal require onLog')
    }

    const worker = _fork(_workerPath, [])

    let settled = false
    let killedOnPurpose = false
    let killTimeout
    let sigkillTimeout
    let giveUpTimeout

    const send = message => {
      if (settled || !worker.connected) {
        return
      }
      // with a callback, a failure is passed to it instead of being emitted as an `error` event
      worker.send(message, error => {
        if (error != null) {
          warn('message could not be sent to the backup worker', { action: message.action, error })
        }
      })
    }

    const getAbortReason = () => (signal?.aborted ? signal.reason : cleanupSignal.reason)

    const onAbort = () => send({ action: 'abort', skipCleanup: false })

    const kill = () => {
      killTimeout = undefined
      killedOnPurpose = true
      try {
        onKill?.()
      } catch (error) {
        warn('onKill', { error })
      }
      worker.kill('SIGTERM')
      sigkillTimeout = setTimeout(() => {
        worker.kill('SIGKILL')
        giveUpTimeout = setTimeout(() => {
          warn('backup worker still there after SIGKILL, not waiting for it anymore', { pid: worker.pid })
          settle(reject, getAbortReason())
          if (worker.connected) {
            worker.disconnect()
          }
        }, _giveUpDelay)
      }, _sigkillDelay)
    }

    // not `refresh()`, which does nothing on the timers of `mock.timers` used by the tests
    const startKillTimeout = () => {
      clearTimeout(killTimeout)
      killTimeout = setTimeout(kill, killDelay)
    }

    // the worker is killed only when it sends nothing anymore: a merge, which the skip of the cleanup may not stop,
    // reports its progress
    const onCleanupAbort = () => {
      send({ action: 'abort', skipCleanup: true })
      if (killDelay !== undefined && !settled) {
        startKillTimeout()
      }
    }

    const settle = (fn, value) => {
      if (!settled) {
        settled = true
        clearTimeout(killTimeout)
        killTimeout = undefined
        signal?.removeEventListener('abort', onAbort)
        cleanupSignal?.removeEventListener('abort', onCleanupAbort)
        fn(value)
      }
    }

    // `close` rather than `exit`: once the IPC channel is closed, every message sent by the worker has been handled
    worker.on('close', (code, exitSignal) => {
      clearTimeout(sigkillTimeout)
      clearTimeout(giveUpTimeout)
      if (killedOnPurpose) {
        settle(reject, getAbortReason())
      } else {
        settle(reject, workerExitError(code, exitSignal))
      }
    })
    worker.on('error', error => settle(reject, error))

    worker.on('message', message => {
      try {
        if (message.type === 'result') {
          if (message.status === 'success') {
            settle(resolve, message.result)
          } else {
            settle(reject, message.result)
          }
        } else if (message.type === 'log') {
          if (killTimeout !== undefined) {
            startKillTimeout()
          }
          onLog(message.data)
        }
      } catch (error) {
        warn(error)
      }
    })

    worker.send({
      action: 'run',
      data: params,
      runWithLogs: onLog !== undefined,
    })

    // after `run`: the worker receives the messages in order
    for (const [followed, listener] of [
      [signal, onAbort],
      [cleanupSignal, onCleanupAbort],
    ]) {
      if (followed === undefined) {
        continue
      }
      if (followed.aborted) {
        listener()
      } else {
        followed.addEventListener('abort', listener, { once: true })
      }
    }
  })
}
