import type { PackageUpgradeSimulation, UpgradablePackage } from '@vates/types'
import { createLogger } from '@xen-orchestra/log'
import { execFile, spawn } from 'node:child_process'
import { access, readFile, statfs } from 'node:fs/promises'
import { promisify } from 'node:util'
import {
  type AptStatus,
  getOverallPercentage,
  isSecurityRelease,
  parseDescriptions,
  parsePrintUris,
  parseStatusFdLine,
  parseUpgradableList,
} from './parse.mjs'

const log = createLogger('xo:xo-server-package-manager:apt')

const execFileAsync = promisify(execFile)

const APT_GET_PATH = '/usr/bin/apt-get'
const APT_PATH = '/usr/bin/apt'
const APT_CACHE_PATH = '/usr/bin/apt-cache'
const DPKG_PATH = '/usr/bin/dpkg'
const FLOCK_PATH = '/usr/bin/flock'
const SYSTEMCTL_PATH = '/usr/bin/systemctl'
const REBOOT_REQUIRED_PATH = '/var/run/reboot-required'
// one package name per line, written by dpkg when an upgraded package needs a reboot
const REBOOT_REQUIRED_PACKAGES_PATH = '/var/run/reboot-required.pkgs'
// apt and dpkg both take this lock for the whole operation
const DPKG_LOCK_PATH = '/var/lib/dpkg/lock-frontend'
// where apt downloads the packages before installing them
const APT_ARCHIVES_PATH = '/var/cache/apt/archives'

// `apt-get update` fetches the indexes from the mirrors
const UPDATE_TIMEOUT = 5 * 60e3
// a stalled mirror is already covered by apt's own acquire timeout: this is for a hung maintainer script
const UPGRADE_TIMEOUT = 60 * 60e3
// resolving the dependencies reads the local indexes only
const PLAN_TIMEOUT = 60e3

// Debian policy: lowercase alphanumerics, `+`, `-` and `.`, starting with an alphanumeric
// apt names the packages of a foreign architecture `name:arch`
const PACKAGE_NAME_RE = /^[a-z0-9][a-z0-9+.-]+(:[a-z0-9-]+)?$/

// `LC_ALL=C`: the parsers match apt's English output
const APT_ENV = { ...process.env, DEBIAN_FRONTEND: 'noninteractive', LC_ALL: 'C' }

async function exec(cmd: string, args: string[], { timeout = 0 } = {}): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { env: APT_ENV, maxBuffer: 10 * 1024 * 1024, timeout })
    return stdout
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr
    // apt's own reason is on the last line of stderr (`E: Unable to locate package foo`), the caller shows the message
    const reason = stderr?.trim().split('\n').at(-1)
    const error = new Error(`${cmd} ${args.join(' ')} failed${reason ? `: ${reason}` : ''}`)
    error.cause = err
    Object.assign(error, { stderr })
    throw error
  }
}

export async function checkAptAvailable(): Promise<void> {
  try {
    await access(APT_GET_PATH)
  } catch (err) {
    const error = new Error(
      `${APT_GET_PATH} not found: this plugin manages the packages of a Debian-based system (Debian, Ubuntu…) and cannot run on this one`
    )
    error.cause = err
    throw error
  }
}

export function isValidPackageName(name: string): boolean {
  return PACKAGE_NAME_RE.test(name)
}

function assertValidPackageNames(packageNames: readonly string[]): void {
  for (const packageName of packageNames) {
    if (!isValidPackageName(packageName)) {
      throw new Error(`invalid package name: ${packageName}`)
    }
  }
}

export async function isRebootRequired(): Promise<boolean> {
  try {
    await access(REBOOT_REQUIRED_PATH)
    return true
  } catch (error) {
    // dpkg creates this file when an upgraded package needs a reboot
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.warn('failed to check whether a reboot is required', { error, path: REBOOT_REQUIRED_PATH })
    }
    return false
  }
}

/**
 * The upgraded packages which need a reboot, see `isRebootRequired()`
 */
export async function getRebootRequiredPackages(): Promise<string[]> {
  let content: string
  try {
    content = await readFile(REBOOT_REQUIRED_PACKAGES_PATH, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.warn('failed to list the packages requiring a reboot', { error, path: REBOOT_REQUIRED_PACKAGES_PATH })
    }
    return []
  }
  // a package upgraded twice is listed twice
  return [...new Set(content.split('\n').filter(name => name !== ''))]
}

/**
 * Refresh the package indexes (`apt-get update`)
 */
export async function refreshPackageIndexes(): Promise<void> {
  await exec(APT_GET_PATH, ['update', '-q'], { timeout: UPDATE_TIMEOUT })
}

/**
 * List upgradable packages from the local indexes, see `refreshPackageIndexes()`
 */
export async function listUpgradablePackages(): Promise<UpgradablePackage[]> {
  const upgradablePackages = parseUpgradableList(await exec(APT_PATH, ['list', '--upgradable']))
  if (upgradablePackages.length === 0) {
    return []
  }

  const descriptions = parseDescriptions(await exec(APT_CACHE_PATH, ['show', ...upgradablePackages.map(p => p.name)]))
  return upgradablePackages.map(pkg => ({
    ...pkg,
    description: descriptions.get(pkg.name) ?? '',
    isSecurityUpdate: isSecurityRelease(pkg.release),
  }))
}

/**
 * The arguments of the apt-get operation upgrading `packageNames`, or all upgradable packages if undefined
 *
 * `apt-get upgrade` never installs new dependencies: a package which needs one stays upgradable until it is upgraded
 * by name.
 */
function getUpgradeArgs(packageNames: readonly string[] | undefined): string[] {
  if (packageNames === undefined) {
    return ['upgrade']
  }
  assertValidPackageNames(packageNames)
  // unlike `upgrade`, `install` can remove a conflicting package: abort instead
  return ['install', '--only-upgrade', '--no-remove', ...packageNames]
}

/**
 * What the upgrade of `packageNames` (all upgradable packages if undefined) would do, without doing it
 *
 * Fails like the upgrade would when the dependencies cannot be resolved.
 */
export async function planUpgrade(packageNames?: readonly string[]): Promise<PackageUpgradeSimulation> {
  // `--print-uris` resolves the dependencies and lists the files to download without taking the lock
  const stdout = await exec(APT_GET_PATH, ['-q', '-y', '--print-uris', ...getUpgradeArgs(packageNames)], {
    timeout: PLAN_TIMEOUT,
  })
  return parsePrintUris(stdout)
}

/**
 * Whether apt or dpkg is running: an upgrade started now would fail on the lock
 *
 * Undefined when the lock cannot be checked (not root).
 */
export async function isPackageOperationInProgress(): Promise<boolean | undefined> {
  try {
    await execFileAsync(FLOCK_PATH, ['--nonblock', DPKG_LOCK_PATH, 'true'], { timeout: 10e3 })
    return false
  } catch (error) {
    // flock exits 1 when the lock is held, with other codes when it cannot open the file
    if ((error as { code?: unknown }).code === 1) {
      return true
    }
    log.warn('failed to check the package lock', { error, path: DPKG_LOCK_PATH })
    return undefined
  }
}

/**
 * What `dpkg --audit` reports: packages left half-installed or unconfigured by an interrupted operation, empty when
 * the package database is sane
 */
export async function getInterruptedInstallationReport(): Promise<string> {
  return (await exec(DPKG_PATH, ['--audit'], { timeout: 60e3 })).trim()
}

/**
 * Free bytes where apt downloads the packages (the same file system as the installation on a standard Debian)
 */
export async function getFreeDiskSpace(): Promise<number> {
  const stats = await statfs(APT_ARCHIVES_PATH)
  return stats.bavail * stats.bsize
}

/**
 * Reboot the server, which also stops xo-server
 */
export async function rebootServer(): Promise<void> {
  await exec(SYSTEMCTL_PATH, ['reboot'], { timeout: 10e3 })
}

/**
 * Upgrade the packages, or all upgradable packages if `packageNames` is undefined, see `getUpgradeArgs()`
 */
export async function upgradePackages({
  packageNames,
  onProgress,
  onStatus,
}: {
  readonly packageNames?: readonly string[]
  readonly onProgress: (percentage: number) => void
  readonly onStatus?: (status: AptStatus) => void
}): Promise<void> {
  const args = [
    '-y',
    '-q',
    // keep the local version of modified config files instead of prompting
    '-o',
    'Dpkg::Options::=--force-confdef',
    '-o',
    'Dpkg::Options::=--force-confold',
    '-o',
    'APT::Status-Fd=3',
    ...getUpgradeArgs(packageNames),
  ]

  // the full output is already logged by apt in /var/log/apt/term.log
  const child = spawn(APT_GET_PATH, args, {
    env: APT_ENV,
    stdio: ['ignore', 'ignore', 'pipe', 'pipe'],
    // SIGTERM after the timeout
    timeout: UPGRADE_TIMEOUT,
  })

  let stderr = ''
  child.stderr!.setEncoding('utf8').on('data', (chunk: string) => {
    stderr += chunk
  })

  let hasDownloaded = false
  let pendingStatus = ''
  const statusFd = child.stdio[3] as NodeJS.ReadableStream
  statusFd.setEncoding('utf8')
  statusFd.on('data', (chunk: string) => {
    const lines = (pendingStatus + chunk).split('\n')
    pendingStatus = lines.pop()!
    for (const line of lines) {
      const status = parseStatusFdLine(line)
      if (status !== undefined) {
        hasDownloaded ||= status.phase === 'download'
        onProgress(getOverallPercentage(status, hasDownloaded))
        onStatus?.(status)
      }
    }
  })

  // the signal is set when the process was killed: by the timeout or by something else (the OOM killer…)
  const { exitCode, signal } = await new Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      child.on('error', reject)
      child.on('close', (code, signal) => resolve({ exitCode: code, signal }))
      // killed by the timeout: the hung dpkg keeps the pipes open, `close` would never fire
      child.on('exit', (code, signal) => {
        if (child.killed) {
          resolve({ exitCode: code, signal })
        }
      })
    }
  )

  if (exitCode !== 0) {
    let message: string
    if (child.killed) {
      message = `apt-get killed after ${UPGRADE_TIMEOUT / 60e3} minutes, run \`dpkg --configure -a\` on the server if it was interrupted`
    } else if (signal !== null) {
      message = `apt-get killed by ${signal}, run \`dpkg --configure -a\` on the server if it was interrupted`
    } else if (stderr.includes('Could not get lock') || stderr.includes('Unable to acquire')) {
      message = 'another package operation is in progress'
    } else {
      message = `apt-get failed with exit code ${exitCode}`
    }
    const error = new Error(message)
    Object.assign(error, { packageNames, stderr })
    throw error
  }
  onProgress(100)
}
