import { asyncEach } from '@vates/async-each'
import { Task } from '@vates/task'
import { invalidParameters } from 'xo-common/api-errors.js'
import type { VatesTask } from '@vates/types/lib/vates/task'
import {
  V2V_ERROR_CODE,
  V2V_PLATFORM,
  type EsxiConnectionParams,
  type HypervConnectionParams,
  type HypervInventory,
  type VmwareInventory,
  type XoV2vStatus,
  type XoVm,
} from '@vates/types'

import { ApiError } from '../helpers/error.helper.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import { hypervToXoV2vInventory, toXoV2vInventory } from './v2v.inventory.mjs'
import { planMigration, toPlannableHypervVm, type V2vPlannableVm, type V2vVmPlan } from './v2v.plan.mjs'
import type { V2vConnection, V2vInventory, V2vPlatform, V2vStartBody, V2vStartResult } from './v2v.type.mjs'

/** the name of the root task */
export const V2V_TASK_NAME = 'V2V migration'

const DEFAULT_CONCURRENCY = 2

export class V2vService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  /**
   * The SOAP client and the HTTP downloads of the disks both take the port as part of the host
   */
  static toConnectionParams({ host, port, username, password, skipSslCheck = false }: V2vConnection) {
    let address = host.trim()
    // an IPv6 address has to be bracketed to be followed by a port
    const isIpv6 = address.split(':').length > 2 && !address.startsWith('[')
    if (isIpv6) {
      address = `[${address}]`
    }
    if (port !== undefined && port !== 443) {
      address = `${address}:${port}`
    }
    return { host: address, user: username, password, sslVerify: !skipSslCheck } satisfies EsxiConnectionParams
  }

  /**
   * WinRM takes the port apart from the host, and is used over HTTP: there is no certificate to verify
   */
  static toHypervConnectionParams({ host, port, username, password }: V2vConnection) {
    return { host: host.trim(), port, username, password } satisfies HypervConnectionParams
  }

  /**
   * The prerequisites of every platform at once: the wizard asks before the platform is chosen
   */
  async getStatus(): Promise<XoV2vStatus> {
    const { xoApp } = this.#restApi
    const [vmware, hyperv] = await Promise.all([xoApp.checkEsxiDependencies(), xoApp.checkHypervDependencies()])
    return { ...vmware, ...hyperv }
  }

  async getInventory(connection: V2vConnection, platform: V2vPlatform = V2V_PLATFORM.VMWARE): Promise<V2vInventory> {
    return platform === V2V_PLATFORM.HYPERV
      ? hypervToXoV2vInventory(await this.#readHypervInventory(connection))
      : toXoV2vInventory(await this.#readSourceInventory(connection))
  }

  // the import plans against the raw inventory, which keeps what the contract of the wizard leaves out
  async #readSourceInventory(connection: V2vConnection): Promise<VmwareInventory> {
    try {
      return await this.#restApi.xoApp.getEsxiInventory(V2vService.toConnectionParams(connection))
    } catch (error) {
      throw toSourceError(error, connection.host)
    }
  }

  async #readHypervInventory(connection: V2vConnection): Promise<HypervInventory> {
    try {
      return await this.#restApi.xoApp.getHypervInventory(V2vService.toHypervConnectionParams(connection))
    } catch (error) {
      throw toSourceError(error, connection.host)
    }
  }

  /**
   * Everything is checked before the task is created: a refused launch imports nothing
   */
  async prepareStart(body: V2vStartBody, platform: V2vPlatform): Promise<V2vVmPlan[]> {
    const vms: V2vPlannableVm[] =
      platform === V2V_PLATFORM.HYPERV
        ? (await this.#readHypervInventory(body.connection)).vms.map(toPlannableHypervVm)
        : (await this.#readSourceInventory(body.connection)).vms

    const { plans, problems } = planMigration(body, new Map(vms.map(vm => [vm.id, vm])))

    if (problems.length > 0) {
      throw invalidParameters('the migration cannot be started', problems)
    }
    return plans
  }

  /**
   * The import of one VM is the only step of a launch which depends on the platform
   */
  #getVmImporter(connection: V2vConnection, platform: V2vPlatform): (plan: V2vVmPlan) => Promise<XoVm['uuid']> {
    const { xoApp } = this.#restApi
    if (platform === V2V_PLATFORM.HYPERV) {
      const connectionParams = V2vService.toHypervConnectionParams(connection)
      // no `docking`: the planning refuses it for a Hyper-V source
      return ({ id, sr, network, disks, nics, template, stopSource, startVm }) =>
        xoApp.migrationFromHyperv({
          ...connectionParams,
          vm: id,
          sr,
          network,
          disks,
          nics,
          template,
          stopSource,
          startVm,
        })
    }
    const connectionParams = V2vService.toConnectionParams(connection)
    return ({ id, sr, network, disks, nics, template, stopSource, docking, startVm }) =>
      xoApp.migrationfromEsxi({
        ...connectionParams,
        vm: id,
        sr,
        network,
        disks,
        nics,
        template,
        stopSource,
        docking,
        startVm,
      })
  }

  async start(
    task: VatesTask,
    { connection, concurrency = DEFAULT_CONCURRENCY, stopOnError = false }: Readonly<V2vStartBody>,
    plans: readonly V2vVmPlan[],
    platform: V2vPlatform
  ): Promise<V2vStartResult> {
    const importVm = this.#getVmImporter(connection, platform)
    const result: V2vStartResult = {}
    let done = 0
    task.set('total', plans.length)
    task.set('done', 0)
    task.set('progress', 0)

    try {
      await asyncEach(
        plans,
        async plan => {
          const { id, name } = plan
          await Task.run({ properties: { name: `importing VM ${name}`, sourceVmId: id } }, async () => {
            try {
              result[id] = await importVm(plan)
            } finally {
              done++
              task.set('done', done)
              task.set('progress', Math.round((done * 100) / plans.length))
            }
          })
        },
        { concurrency, stopOnError }
      )
      return result
    } catch (error) {
      // same contract as `vm.importMultipleFromEsxi`: the VMs imported before the failure are not lost
      if (error instanceof Error) {
        Object.assign(error, { succeeded: result })
      }
      throw error
    }
  }
}

// what to answer to a login refused by the source, by `code` of its error
const REFUSED_LOGIN_MESSAGES: ReadonlyMap<unknown, string> = new Map([
  // fault of VMware
  ['InvalidLogin', 'invalid credentials for the source'],
  // errors of `@vates/winrm`. WinRM answers the same to a wrong password and to an account it does not let in
  [
    'WINRM_AUTH_FAILED',
    'the Hyper-V host refused the login: wrong user name or password, or account not allowed to use WinRM ' +
      '(it must be an administrator of the host, and the remote UAC refuses a local one other than the built-in Administrator)',
  ],
  ['WINRM_ACCESS_DENIED', 'the Hyper-V host accepted the login, but the account is not one of its administrators'],
])

/**
 * Only a refused login is an answer of the source, the one the first step of the wizard waits for: 422
 * rather than 401, which would open the Basic authentication prompt of the browser. Any other failure,
 * like an unreachable host or a refused certificate, is rethrown as is
 */
function toSourceError(error: unknown, host: string): unknown {
  if (!(error instanceof Error)) {
    return error
  }
  const refusedLoginMessage = 'code' in error ? REFUSED_LOGIN_MESSAGES.get(error.code) : undefined
  if (refusedLoginMessage !== undefined) {
    const apiError = new ApiError(refusedLoginMessage, 422, {
      data: { code: V2V_ERROR_CODE.INVALID_CREDENTIALS, host },
    })
    apiError.cause = error
    return apiError
  }
  return error
}
