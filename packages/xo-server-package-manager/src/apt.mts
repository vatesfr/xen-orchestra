import type { UpgradablePackage } from '@vates/types'
import { createLogger } from '@xen-orchestra/log'
import { execFile, spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { promisify } from 'node:util'
import {
  type AptStatus,
  getOverallPercentage,
  parseDescriptions,
  parseStatusFdLine,
  parseUpgradableList,
} from './parse.mjs'

const log = createLogger('xo:xo-server-package-manager:apt')

const execFileAsync = promisify(execFile)

const APT_GET_PATH = '/usr/bin/apt-get'
const APT_PATH = '/usr/bin/apt'
const APT_CACHE_PATH = '/usr/bin/apt-cache'
const REBOOT_REQUIRED_PATH = '/var/run/reboot-required'

// `apt-get update` fetches the indexes from the mirrors
const UPDATE_TIMEOUT = 5 * 60e3
// a stalled mirror is already covered by apt's own acquire timeout: this is for a hung maintainer script
const UPGRADE_TIMEOUT = 60 * 60e3

// Debian policy: lowercase alphanumerics, `+`, `-` and `.`, starting with an alphanumeric
// apt names the packages of a foreign architecture `name:arch`
const PACKAGE_NAME_RE = /^[a-z0-9][a-z0-9+.-]+(:[a-z0-9-]+)?$/

// `LC_ALL=C`: `parseUpgradableList()` and `upgradePackages()` match apt's English output
const APT_ENV = { ...process.env, DEBIAN_FRONTEND: 'noninteractive', LC_ALL: 'C' }

async function exec(cmd: string, args: string[], { timeout = 0 } = {}): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { env: APT_ENV, maxBuffer: 10 * 1024 * 1024, timeout })
    return stdout
  } catch (err) {
    const error = new Error(`${cmd} ${args.join(' ')} failed`)
    error.cause = err
    Object.assign(error, { stderr: (err as { stderr?: string }).stderr })
    throw error
  }
}

export async function checkAptAvailable(): Promise<void> {
  try {
    await access(APT_GET_PATH)
  } catch (err) {
    const error = new Error(`${APT_GET_PATH} not found, this plugin requires a Debian-based system`)
    error.cause = err
    throw error
  }
}

export function isValidPackageName(name: string): boolean {
  return PACKAGE_NAME_RE.test(name)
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
  return upgradablePackages.map(pkg => ({ ...pkg, description: descriptions.get(pkg.name) ?? '' }))
}

/**
 * Upgrade one package, or all upgradable packages if `packageName` is undefined
 *
 * `apt-get upgrade` never installs new dependencies: a package which needs one stays upgradable until it is upgraded
 * on its own.
 */
export async function upgradePackages({
  packageName,
  onProgress,
  onStatus,
}: {
  readonly packageName?: string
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
  ]
  if (packageName === undefined) {
    args.push('upgrade')
  } else {
    if (!isValidPackageName(packageName)) {
      throw new Error(`invalid package name: ${packageName}`)
    }
    // unlike `upgrade`, `install` can remove a conflicting package: abort instead
    args.push('install', '--only-upgrade', '--no-remove', packageName)
  }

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

  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
    // killed by the timeout: the hung dpkg keeps the pipes open, `close` would never fire
    child.on('exit', code => {
      if (child.killed) {
        resolve(code)
      }
    })
  })

  if (exitCode !== 0) {
    let message: string
    if (child.killed) {
      message = `apt-get killed after ${UPGRADE_TIMEOUT / 60e3} minutes, run \`dpkg --configure -a\` on the appliance if it was interrupted`
    } else if (stderr.includes('Could not get lock') || stderr.includes('Unable to acquire')) {
      message = 'another package operation is in progress'
    } else {
      message = `apt-get failed with exit code ${exitCode}`
    }
    const error = new Error(message)
    Object.assign(error, { packageName, stderr })
    throw error
  }
  onProgress(100)
}
