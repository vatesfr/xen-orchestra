import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { TimeoutError } from 'promise-toolbox'

import { classifyHostUpdateFailure, isUpdaterBusyError } from './_hostUpdateFailure.mjs'

const YUM_COMMAND_FAILED =
  "Command '['yum', 'update', '--disablerepo=*', '--enablerepo=xcp-ng-base,xcp-ng-updates', '-y']' failed with code: 1"
const BACKTRACE = 'Traceback (most recent call last): [...] ProcessException'

const pluginError = (code, ...params) => Object.assign(new Error(`${code}(${params.join(', ')})`), { code, params })

const yumError = ({ stdout = '', stderr = '' }) =>
  pluginError('1', YUM_COMMAND_FAILED, `stdout: '${stdout}', stderr: '${stderr}'`, BACKTRACE)

// captured on a real pool: https://xcp-ng.org/forum/topic/12136
const DOWNLOAD_STDOUT = `Loaded plugins: fastestmirror
Loading mirror speeds from cached hostfile
Excluding mirror: updates.xcp-ng.org
 * xcp-ng-updates: mirrors.xcp-ng.org
Total download size: 157 M
Downloading packages:
`
const DOWNLOAD_STDERR = `http://mirrors.xcp-ng.org/8/8.3/updates/x86_64/Packages/xo-lite-0.20.0-1.xcpng8.3.noarch.rpm: [Errno 14] HTTPS Error 500 - Internal Server Error
Trying other mirror.

Error downloading packages:
  xo-lite-0.20.0-1.xcpng8.3.noarch: [Errno 256] No more mirrors to try.
`

describe('classifyHostUpdateFailure()', () => {
  it('recognizes a package which cannot be downloaded', () => {
    assert.equal(
      classifyHostUpdateFailure(yumError({ stdout: DOWNLOAD_STDOUT, stderr: DOWNLOAD_STDERR })),
      'download-failed'
    )
  })

  it('recognizes repository metadata which cannot be downloaded', () => {
    for (const stderr of [
      'failure: repodata/repomd.xml from xcp-ng-updates: [Errno 256] No more mirrors to try.',
      'Cannot find a valid baseurl for repo: xcp-ng-updates',
    ]) {
      assert.equal(classifyHostUpdateFailure(yumError({ stderr })), 'download-failed')
    }
  })

  it('never reports a failed download once yum has started to change the host', () => {
    for (const stdout of [
      'Running transaction\n',
      '  Updating   : kernel-4.19.19-8.0.44.1.xcpng8.3.x86_64  1/12\n',
      '  Cleanup    : kernel-4.19.19-8.0.43.1.xcpng8.3.x86_64  7/12\n',
    ]) {
      assert.equal(classifyHostUpdateFailure(yumError({ stdout, stderr: DOWNLOAD_STDERR })), 'transaction-started')
    }
  })

  it('does not take the checks which precede the transaction for its start', () => {
    assert.equal(
      classifyHostUpdateFailure(
        yumError({
          stdout: 'Updating:\n kernel x86_64\nRunning transaction check\nRunning transaction test\n',
          stderr: 'Transaction check error:\n  installing package kernel needs 20MB on the / filesystem\n',
        })
      ),
      'unknown'
    )
  })

  it('does not take a mirror yum has fallen back from for a failed download', () => {
    assert.equal(
      classifyHostUpdateFailure(
        yumError({
          stderr:
            '[Errno 14] HTTPS Error 500 - Internal Server Error\nTrying other mirror.\nError: Package: xcp-ng-deps-8.3-14.noarch (requires traceroute)',
        })
      ),
      'unknown'
    )
  })

  it('recognizes an update which exceeded its time limit', () => {
    assert.equal(classifyHostUpdateFailure(new TimeoutError()), 'timed-out')
  })

  it('recognizes an updater plugin which is already in use', () => {
    assert.equal(classifyHostUpdateFailure(pluginError('-1', 'Update already in progress', '', BACKTRACE)), 'busy')
  })

  it('does not guess about any other failure', () => {
    for (const error of [new Error('connect ECONNREFUSED'), pluginError('HOST_OFFLINE', 'OpaqueRef:1'), undefined]) {
      assert.equal(classifyHostUpdateFailure(error), 'unknown')
    }
  })
})

describe('isUpdaterBusyError()', () => {
  // both messages come from the lock of the plugin: the second one when an
  // `update` meets another `update`
  it('recognizes the two messages of the updater plugin', () => {
    for (const message of ['The updater plugin is busy (current operation: update)', 'Update already in progress']) {
      assert.equal(isUpdaterBusyError(pluginError('-1', message, '', BACKTRACE)), true)
    }
  })

  it('ignores the other failures', () => {
    assert.equal(isUpdaterBusyError(pluginError('-1', 'list index out of range', '', BACKTRACE)), false)
    assert.equal(isUpdaterBusyError(yumError({ stderr: DOWNLOAD_STDERR })), false)
  })
})
