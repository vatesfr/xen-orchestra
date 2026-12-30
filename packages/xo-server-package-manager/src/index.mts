import type {
  PackageUpgradeCheck,
  PackageUpgradePlan,
  PluginRestRouteDefinition,
  UpgradablePackage,
  XoApp,
} from '@vates/types'
import type { VatesTask } from '@vates/types/lib/vates/task'
import { createLogger } from '@xen-orchestra/log'
import { incorrectState, invalidParameters } from 'xo-common/api-errors.js'
import {
  checkAptAvailable,
  getFreeDiskSpace,
  getInterruptedInstallationReport,
  getRebootRequiredPackages,
  isPackageOperationInProgress,
  isRebootRequired,
  isValidPackageName,
  listUpgradablePackages,
  planUpgrade,
  rebootServer,
  refreshPackageIndexes,
  upgradePackages,
} from './apt.mjs'

const log = createLogger('xo:xo-server-package-manager')

export type PackageUpdates = {
  packages: UpgradablePackage[]
  isRebootRequired: boolean
  /** the upgraded packages which need the reboot */
  rebootRequiredPackages: string[]
  /** when the package indexes were last refreshed by this plugin, undefined before its first refresh */
  lastRefreshedAt: number | undefined
  /** bytes to download to upgrade all the packages, undefined when their upgrade cannot be planned */
  downloadSize: number | undefined
}

// apt runs dpkg several times during an upgrade: these statuses are not about a package
const DPKG_ITEM = 'dpkg-exec'

// lets the task end and its log be written, or the response be sent, before xo-server is stopped by the reboot
const REBOOT_DELAY = 5e3

function scheduleReboot(): void {
  setTimeout(() => {
    rebootServer().catch(error => log.error('failed to reboot the server', { error }))
  }, REBOOT_DELAY)
}

// `rebootRequested` is the option of the upgrade: the server only reboots when a package requires it
type UpgradeOptions = { packageNames?: string[]; rebootRequested: boolean }

/**
 * Upgrade in `task`, which gets the steps of the installation of each package as infos, and what apt reports as
 * failed as warnings
 */
async function upgradeInTask(task: VatesTask, { packageNames, rebootRequested }: UpgradeOptions): Promise<void> {
  await upgradePackages({
    packageNames,
    onProgress: percentage => task.set('progress', percentage),
    onStatus: ({ phase, item, message, isError }) => {
      // the download only repeats `Retrieving file 3 of 4`
      if (phase !== 'install' || item === DPKG_ITEM) {
        return
      }
      if (isError) {
        task.warning(message, undefined)
      } else {
        task.info(message, undefined)
      }
    },
  })

  if (rebootRequested && (await isRebootRequired())) {
    task.info(`rebooting the server in ${REBOOT_DELAY / 1e3} seconds`, undefined)
    scheduleReboot()
  }
}

/**
 * Bytes to download to upgrade all the packages
 *
 * Undefined when the upgrade cannot be planned (unresolvable dependencies): the packages are still worth listing.
 */
async function getUpgradeDownloadSize(): Promise<number | undefined> {
  try {
    const simulation = await planUpgrade()
    return simulation.downloadSize
  } catch (error) {
    log.warn('failed to compute the download size of the upgrade', { error })
    return undefined
  }
}

/**
 * What would get in the way of an upgrade (`required` bytes to download and install)
 *
 * The checks are reported, not enforced: the UI decides what blocks the upgrade.
 */
async function runChecks(xo: XoApp, required: number): Promise<PackageUpgradeCheck[]> {
  let runningTasks = 0
  for await (const _task of xo.tasks.list({ filter: task => task.status === 'pending' })) {
    runningTasks++
  }

  const [lockHeld, interruptedInstallationReport, freeDiskSpace] = await Promise.all([
    isPackageOperationInProgress(),
    getInterruptedInstallationReport(),
    getFreeDiskSpace(),
  ])

  return [
    { id: 'running-tasks', status: runningTasks === 0 ? 'ok' : 'warning', count: runningTasks },
    { id: 'package-lock', status: lockHeld === undefined ? 'unknown' : lockHeld ? 'error' : 'ok' },
    {
      id: 'interrupted-installation',
      status: interruptedInstallationReport === '' ? 'ok' : 'error',
      report: interruptedInstallationReport,
    },
    { id: 'disk-space', status: freeDiskSpace >= required ? 'ok' : 'error', free: freeDiskSpace, required },
  ]
}

/**
 * The package names of a request body, undefined when the operation targets all upgradable packages
 */
function getPackageNames(body: unknown): string[] | undefined {
  const packageNames = (body as { packages?: unknown } | undefined)?.packages
  if (packageNames === undefined) {
    return undefined
  }
  if (!Array.isArray(packageNames) || packageNames.length === 0) {
    throw invalidParameters('packages must be a non-empty array')
  }
  for (const packageName of packageNames) {
    if (typeof packageName !== 'string' || !isValidPackageName(packageName)) {
      throw invalidParameters(`invalid package name: ${packageName}`)
    }
  }
  return packageNames
}

const PACKAGES_BODY_FIELD = {
  type: 'array',
  optional: true,
  items: { type: 'string', example: 'curl' },
} satisfies NonNullable<PluginRestRouteDefinition['body']>[string]

const UPGRADE_STARTED_RESPONSE = {
  status: 202,
  description: 'Upgrade started, follow it with the returned task',
  schema: { taskId: { type: 'string', example: '0mhx2k3qf7a' } },
} satisfies NonNullable<PluginRestRouteDefinition['responses']>[number]

const UPGRADE_TASK_NAME = 'upgrade packages'

/**
 * The routes, which read and update the state of the plugin (when the indexes were refreshed)
 *
 * Routes without `acl` middleware are restricted to administrators.
 */
function createRestRoutes(xo: XoApp, state: { lastRefreshedAt: number | undefined }): PluginRestRouteDefinition[] {
  return [
    {
      method: 'get',
      endpoint: 'plugins/package-manager/updates',
      description: 'List the upgradable packages of the server running XO, from the local package indexes',
      tags: ['package-manager'],
      responses: [
        {
          status: 200,
          description: 'The upgradable packages, and whether an already upgraded package needs a reboot',
          schema: {
            packages: {
              type: 'array',
              items: {
                type: 'object',
                fields: {
                  name: { type: 'string', example: 'curl' },
                  version: { type: 'string', example: '7.88.1-10+deb12u14' },
                  installedVersion: { type: 'string', example: '7.88.1-10+deb12u12' },
                  release: { type: 'string', example: 'stable-security' },
                  description: { type: 'string', example: 'command line tool for transferring data with URL syntax' },
                  isSecurityUpdate: { type: 'boolean', example: true },
                },
              },
            },
            isRebootRequired: { type: 'boolean', example: false },
            rebootRequiredPackages: { type: 'array', items: { type: 'string', example: 'linux-image-amd64' } },
            lastRefreshedAt: { type: 'number', optional: true, example: 1765980000000 },
            downloadSize: { type: 'number', optional: true, example: 2733956 },
          },
        },
      ],
      callback: async (): Promise<PackageUpdates> => {
        const [packages, rebootRequired, rebootRequiredPackages, downloadSize] = await Promise.all([
          listUpgradablePackages(),
          isRebootRequired(),
          getRebootRequiredPackages(),
          getUpgradeDownloadSize(),
        ])
        return {
          packages,
          isRebootRequired: rebootRequired,
          rebootRequiredPackages,
          lastRefreshedAt: state.lastRefreshedAt,
          downloadSize,
        }
      },
    },
    {
      method: 'post',
      endpoint: 'plugins/package-manager/updates/actions/refresh',
      description: 'Refresh the package indexes (`apt-get update`)',
      tags: ['package-manager'],
      responses: [{ status: 204, description: 'Package indexes refreshed' }],
      callback: async () => {
        await refreshPackageIndexes()
        state.lastRefreshedAt = Date.now()
      },
    },
    {
      method: 'post',
      endpoint: 'plugins/package-manager/updates/actions/plan',
      description:
        'What the upgrade of the given packages (all upgradable packages by default) would do, and what could get in its way',
      tags: ['package-manager'],
      middlewares: [{ name: 'json' }],
      body: { packages: PACKAGES_BODY_FIELD },
      responses: [
        {
          status: 200,
          description: 'The packages the upgrade would touch, its size and the result of the pre-checks',
          schema: {
            upgraded: { type: 'array', items: { type: 'string', example: 'curl' } },
            newlyInstalled: { type: 'array', items: { type: 'string', example: 'libcurl4' } },
            downloadSize: { type: 'number', example: 2733956 },
            additionalDiskSpace: { type: 'number', example: 189000 },
            checks: {
              type: 'array',
              items: {
                type: 'object',
                fields: {
                  id: {
                    type: 'enum',
                    enum: ['running-tasks', 'package-lock', 'interrupted-installation', 'disk-space'],
                    example: 'disk-space',
                  },
                  status: { type: 'enum', enum: ['ok', 'warning', 'error', 'unknown'], example: 'ok' },
                },
              },
            },
          },
        },
        { status: 422, description: 'Invalid package name' },
      ],
      callback: async ({ req }): Promise<PackageUpgradePlan> => {
        const simulation = await planUpgrade(getPackageNames(req.body))
        const checks = await runChecks(xo, simulation.downloadSize + Math.max(simulation.additionalDiskSpace, 0))
        return { ...simulation, checks }
      },
    },
    {
      method: 'post',
      endpoint: 'plugins/package-manager/updates/actions/upgrade',
      description:
        'Upgrade the given packages (all upgradable packages by default), then reboot the server if requested and a package requires it. Returns 202 with a task ID',
      tags: ['package-manager'],
      middlewares: [{ name: 'json' }],
      body: { packages: PACKAGES_BODY_FIELD, reboot: { type: 'boolean', optional: true, example: false } },
      responses: [UPGRADE_STARTED_RESPONSE, { status: 422, description: 'Invalid package name' }],
      callback: ({ req, createAction }) => {
        const packageNames = getPackageNames(req.body)
        const rebootRequested = (req.body as { reboot?: unknown } | undefined)?.reboot === true
        return createAction(task => upgradeInTask(task, { packageNames, rebootRequested }), {
          taskProperties: { name: UPGRADE_TASK_NAME, packages: packageNames, reboot: rebootRequested },
        })
      },
    },
    {
      method: 'post',
      endpoint: 'plugins/package-manager/actions/reboot',
      description: 'Reboot the server running XO, which stops xo-server. The response is sent before the reboot',
      tags: ['package-manager'],
      responses: [
        { status: 204, description: 'Reboot requested' },
        { status: 409, description: 'A package operation is in progress' },
      ],
      callback: async () => {
        // a reboot would interrupt dpkg and leave packages half-installed
        if (await isPackageOperationInProgress()) {
          throw incorrectState({
            actual: 'in progress',
            expected: 'idle',
            object: 'server',
            property: 'packageOperation',
          })
        }
        scheduleReboot()
      },
    },
  ]
}

// same cadence as Debian's apt-daily timer
const REFRESH_INTERVAL = 12 * 60 * 60e3

class PackageManagerPlugin {
  readonly #xo: XoApp
  #refreshInterval: NodeJS.Timeout | undefined
  #unregisterRestRoutes: (() => void) | undefined
  readonly #state: { lastRefreshedAt: number | undefined } = { lastRefreshedAt: undefined }

  constructor(xo: XoApp) {
    this.#xo = xo
  }

  async #refreshInBackground(): Promise<void> {
    try {
      await refreshPackageIndexes()
      this.#state.lastRefreshedAt = Date.now()
    } catch (error) {
      log.warn('failed to refresh the package indexes', { error })
    }
  }

  async load(): Promise<void> {
    await checkAptAvailable()
    this.#unregisterRestRoutes = this.#xo.registerRestRoutes(createRestRoutes(this.#xo, this.#state))

    // without it, the upgradable packages are listed from stale indexes
    void this.#refreshInBackground()
    this.#refreshInterval = setInterval(() => this.#refreshInBackground(), REFRESH_INTERVAL)
    this.#refreshInterval.unref()

    log.info('plugin loaded')
  }

  unload(): void {
    clearInterval(this.#refreshInterval)
    this.#refreshInterval = undefined
    this.#unregisterRestRoutes?.()
    this.#unregisterRestRoutes = undefined
  }
}

export default function pluginFactory({ xo }: { xo: XoApp }): PackageManagerPlugin {
  return new PackageManagerPlugin(xo)
}
