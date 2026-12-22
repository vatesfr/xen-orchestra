import { TimeoutError } from 'promise-toolbox'

// What the failure of the update of a host tells about the state of this host.
//
// The updater plugin reports a failure of yum as
// `[message, "stdout: '…', stderr: '…'", backtrace]`:
// https://github.com/xcp-ng/xcp-ng-xapi-plugins/blob/master/SOURCES/etc/xapi.d/plugins/xcpngutils/__init__.py

// yum downloads every package before it changes anything on the host: when it
// gives up on a download, nothing has been installed.
//
// Only what yum prints when it gives up: an `[Errno 14] HTTPS Error` alone can
// be followed by a successful download from another mirror.
const DOWNLOAD_FAILED_RES = [
  /\[Errno 256\] No more mirrors to try/,
  /Error downloading packages/i,
  /Cannot find a valid baseurl for repo/,
]

// `Running transaction check` and `Running transaction test` come before any change
const TRANSACTION_STARTED_RES = [
  /Running transaction(?! check| test)/,
  /\b(Installing|Updating|Erasing|Cleanup|Verifying)\s+: /,
  /scriptlet failed/,
]

// the second message is the one of an `update` which meets another `update`
export const isUpdaterBusyError = error =>
  error?.code === '-1' &&
  typeof error.params?.[0] === 'string' &&
  /plugin is busy|update already in progress/i.test(error.params[0])

/**
 * @param {unknown} error - failure of the update of a host
 * @returns {'busy' | 'download-failed' | 'timed-out' | 'transaction-started' | 'unknown'}
 *   `download-failed` is the only one which guarantees that nothing has been installed
 */
export function classifyHostUpdateFailure(error) {
  if (error instanceof TimeoutError) {
    return 'timed-out'
  }
  if (isUpdaterBusyError(error)) {
    return 'busy'
  }

  const output = Array.isArray(error?.params) ? error.params.join('\n') : ''
  if (TRANSACTION_STARTED_RES.some(re => re.test(output))) {
    return 'transaction-started'
  }
  if (DOWNLOAD_FAILED_RES.some(re => re.test(output))) {
    return 'download-failed'
  }
  return 'unknown'
}

// what is left to do depends on the state in which the run left the host
const DOWNLOAD_FAILED_HOST_STATES = {
  enabled: 'No package was installed and the host has been enabled again.',
  'already-disabled': 'No package was installed. The host was already disabled before the rolling pool update.',
  'enable-failed': 'No package was installed but the host could not be enabled again: enable it manually.',
  'previous-attempt':
    'This attempt installed no package, but a previous attempt may have installed some: the host has been left disabled.',
}

const FAILURE_MESSAGES = {
  busy: 'another update is running on this host, which has been left disabled. Resume the rolling pool update once the other update is finished.',
  'timed-out':
    'the update did not finish in time and XO stopped waiting for it. It may still be running on the host, which has been left disabled. Check on the host that yum is finished before resuming the rolling pool update, and do not reboot the host until then.',
  'transaction-started':
    'the update failed while it was installing packages. The host is partially updated and has been left disabled. Check the state of yum on the host before resuming the rolling pool update.',
  unknown:
    'the update failed for an unknown reason. The host may be partially updated and has been left disabled. Read the error of the task "Installing patches" and check the host before resuming the rolling pool update.',
}

/**
 * What an operator needs to know to go on after the update of a host failed
 * during a rolling pool update.
 *
 * @param {string} hostName
 * @param {ReturnType<typeof classifyHostUpdateFailure>} failure
 * @param {keyof typeof DOWNLOAD_FAILED_HOST_STATES} [hostState] - only for `download-failed`, the host is left
 *   disabled by every other failure
 * @returns {string}
 */
export function getHostUpdateFailureMessage(hostName, failure, hostState) {
  const message =
    failure === 'download-failed'
      ? `the packages could not be downloaded, a repository may be unreachable. ${DOWNLOAD_FAILED_HOST_STATES[hostState]} Resume the rolling pool update once the repository responds, or finalize it to stop here.`
      : FAILURE_MESSAGES[failure]
  return `Update of host ${hostName} failed: ${message}`
}
