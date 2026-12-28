import * as xoData from '@xen-orchestra/xapi/xoData.mjs'
import { createLogger } from '@xen-orchestra/log'
import { type Defer, defer } from 'golike-defer'
import { Task } from '@vates/task'
import {
  AnyXoVm,
  VM_POWER_STATE,
  XapiXoRecord,
  XoAlarm,
  XoBackupLog,
  XoHost,
  XoSr,
  XoUser,
  XoVbd,
  XoVdiSnapshot,
  XoVmBackupJob,
  XoVmController,
  XoVmSnapshot,
  type XenApiVdiWrapped,
  type XenApiVm,
  type XoGroup,
  type XoPool,
  type XoVdi,
  type XoVm,
  type XoVmTemplate,
} from '@vates/types'
import { Response as ExResponse } from 'express'
import { incorrectState, invalidParameters } from 'xo-common/api-errors.js'
import { Readable, Writable } from 'node:stream'

import type { CreateVmAfterCreateParams, CreateVmParams } from '../pools/pool.type.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import { escapeUnsafeComplexMatcher, promiseWriteInStream, vmContainsNoBakTag } from '../helpers/utils.helper.mjs'
import { AlarmService } from '../alarms/alarm.service.mjs'
import { parseDateTime } from '@xen-orchestra/xapi'
import { BackupJobService } from '../backup-jobs/backup-job.service.mjs'
import groupBy from 'lodash/groupBy.js'
import type { UpdateVmRequestBody, VmDashboard } from './vm.type.mjs'
import { BackupLogService } from '../backup-logs/backup-log.service.mjs'

const log = createLogger('xo:rest-api:vm-service')

export class VmService {
  #restApi: RestApi
  #alarmService: AlarmService
  #backupJobService: BackupJobService
  #backupLogService: BackupLogService
  constructor(restApi: RestApi) {
    this.#restApi = restApi
    this.#alarmService = restApi.ioc.get(AlarmService)
    this.#backupJobService = restApi.ioc.get(BackupJobService)
    this.#backupLogService = restApi.ioc.get(BackupLogService)
  }

  async #create(
    $defer: Defer,
    params: CreateVmParams &
      CreateVmAfterCreateParams & {
        pool: XoPool['id']
        template: XoVmTemplate['uuid']
        group?: XoGroup['id']
      }
  ): Promise<XoVm['id']> {
    const { pool, template, cloud_config, boot, destroy_cloud_config_vdi, network_config, createVtpm, group, ...rest } =
      params
    const xoApp = this.#restApi.xoApp
    const xapi = xoApp.getXapi(pool)
    const currentUser = this.#restApi.getCurrentUser()

    // The VM belongs to one group, the accounting key of XO Director: a non-admin must name a group they are in,
    // or be in a single group
    let groupId = group
    if (currentUser.permission !== 'admin') {
      const userGroups = currentUser.groups ?? []
      if (groupId === undefined) {
        if (userGroups.length > 1) {
          throw invalidParameters('group is required for a user in several groups')
        }
        groupId = userGroups[0]
      } else if (!userGroups.includes(groupId)) {
        throw invalidParameters('the user is not a member of this group')
      }
    }

    const xapiVm = await xapi.createVm(template, rest, undefined, currentUser.id)
    $defer.onFailure(() => xapi.VM_destroy(xapiVm.$ref))

    if (groupId !== undefined) {
      const existing = xoData.extract(xapiVm)
      await xoData.set(xapiVm, { creation: { ...existing?.creation, group: groupId } })
    }
    const xoVm = this.#restApi.getObject<XoVm>(xapiVm.uuid as XoVm['id'], 'VM')

    if (createVtpm) {
      // the VM has inherited a copy of the VTPM of its template and cannot have a second one
      for (const inheritedVtpmRef of await xapi.getField<XenApiVm, 'VTPMs'>('VM', xapiVm.$ref, 'VTPMs')) {
        await xapi.call('VTPM.destroy', inheritedVtpmRef)
      }

      const vtpmRef = await xapi.VTPM_create({ VM: xapiVm.$ref })
      $defer.onFailure(() => xapi.call('VTPM.destroy', vtpmRef))
    }

    let cloudConfigVdi: XenApiVdiWrapped | undefined
    if (cloud_config !== undefined) {
      const cloudConfigVdiUuid = await xapi.VM_createCloudInitConfig(xapiVm.$ref, cloud_config, {
        networkConfig: network_config,
      })
      cloudConfigVdi = xoApp.getXapiObject<XoVdi>(cloudConfigVdiUuid as XoVdi['id'], 'VDI')
    }

    let timeLimit: number | undefined
    if (boot) {
      timeLimit = Date.now() + 10 * 60 * 1000
      await xapiVm.$callAsync('start', false, false)
    }

    if (destroy_cloud_config_vdi && cloudConfigVdi !== undefined && boot) {
      Task.info('Destruction of the cloud config VDI is planned and will be done as soon as possible')
      xapi.VDI_destroyCloudInitConfig(cloudConfigVdi.$ref, { timeLimit }).catch(error => {
        log.error('destroy cloud init config VDI failed', {
          error,
          vdi: {
            uuid: cloudConfigVdi.uuid,
          },
          vm: {
            uuid: xoVm.uuid,
          },
        })
      })
    }
    return xoVm.id
  }
  create = defer(this.#create)

  getVmsStatus(opts?: { filter?: string | ((obj: XoVm) => boolean) }) {
    const vms = this.#restApi.getObjectsByType<XoVm>('VM', opts)

    let nRunning = 0
    let nPaused = 0
    let nSuspended = 0
    let nHalted = 0
    let nUnknown = 0
    let total = 0

    for (const id in vms) {
      total++
      const vm = vms[id as XoVm['id']]

      switch (vm.power_state) {
        case VM_POWER_STATE.RUNNING:
          nRunning++
          break
        case VM_POWER_STATE.HALTED:
          nHalted++
          break
        case VM_POWER_STATE.PAUSED:
          nPaused++
          break
        case VM_POWER_STATE.SUSPENDED:
          nSuspended++
          break
        default:
          log.warn('Invalid VM power_state', { vmId: vm.id, vmPowerState: vm.power_state })
          nUnknown++
          break
      }
    }

    return {
      active: nRunning + nPaused,
      inactive: nHalted + nSuspended,
      running: nRunning,
      halted: nHalted,
      paused: nPaused,
      suspended: nSuspended,
      unknown: nUnknown,
      total,
    }
  }

  getVmVdis(id: XoVm['id'], vmType: 'VM'): XoVdi[]
  getVmVdis(id: XoVmTemplate['id'], vmType: 'VM-template'): XoVdi[]
  getVmVdis(id: XoVmSnapshot['id'], vmType: 'VM-snapshot'): XoVdiSnapshot[]
  getVmVdis(id: XoVmController['id'], vmType: 'VM-controller'): XoVdi[]
  getVmVdis<T extends AnyXoVm, VdiType extends XapiXoRecord = T['type'] extends 'VM-snapshot' ? XoVdiSnapshot : XoVdi>(
    id: T['id'],
    vmType: T['type']
  ): VdiType[] {
    const getObject = this.#restApi.getObject.bind(this.#restApi)
    const vdiType = vmType === 'VM-snapshot' ? 'VDI-snapshot' : 'VDI'
    const vdis: VdiType[] = []

    const vm = getObject<T>(id, vmType)

    for (const vbdId of vm.$VBDs) {
      const vbd = getObject<XoVbd>(vbdId, 'VBD')
      if (vbd.VDI !== undefined) {
        // Search for all VDI types, then push only the VDIs associated with the VM type.
        // This avoids the "no such VDI ..." error if the VM has faulty VDIs. (is_snapshot:false, $snapshot_of: <vdiId>)
        const vdi = getObject<VdiType>(vbd.VDI, ['VDI-snapshot', 'VDI'])
        if (vdi.type === vdiType) {
          vdis.push(vdi)
        }
      }
    }

    return vdis
  }

  async export<Vm extends XoVm | XoVmSnapshot | XoVmTemplate>(
    id: Vm['id'],
    vmType: Vm['type'],
    {
      compress,
      format,
      response,
    }: { compress?: boolean | 'zstd' | 'gzip'; format: 'ova' | 'xva'; response?: ExResponse }
  ): Promise<Readable> {
    const xapiVm = this.#restApi.getXapiObject(id, vmType)

    let stream: Readable
    if (format === 'xva') {
      stream = (await xapiVm.$xapi.VM_export(xapiVm.$ref, { compress })).body
    } else {
      stream = await xapiVm.$xapi.exportVmOva(xapiVm.$ref)
    }

    if (response !== undefined) {
      const headers = new Headers({
        'content-disposition': `attachment; filename=${id}.${format}`,
        'content-type': 'application/octet-stream',
      })

      response.setHeaders(headers)
    }

    return stream
  }

  getVmAlarms(
    id: XoVm['id'],
    { filter, limit }: { filter?: string; limit?: number } = {}
  ): Record<XoAlarm['id'], XoAlarm> {
    const vm = this.#restApi.getObject<XoVm>(id, 'VM')

    const alarms = this.#alarmService.getAlarms({
      filter: `${escapeUnsafeComplexMatcher(filter) ?? ''} object:uuid:${vm.id}`,
      limit,
    })

    return alarms
  }

  async updateVm(id: XoVm['id'], body: UpdateVmRequestBody): Promise<void> {
    const { resourceSet, share, ...editProps } = body

    // Touch the object so 404 is raised before any side effect.
    void this.#restApi.getObject<XoVm>(id, 'VM')
    const xoApp = this.#restApi.xoApp

    if (resourceSet !== undefined) {
      await xoApp.setVmResourceSet(id, resourceSet, true)
    } else if (share) {
      // `share: false` is a no-op.
      await xoApp.shareVmResourceSet(id)
    }

    if (Object.keys(editProps).length === 0) {
      return
    }

    await xoApp.getXapi(id).editVm(id, editProps)
  }

  /**
   * Without `vbdIds`, eject the CD inserted in the VM, if any: when several are inserted, the ones to eject must be
   * chosen with `vbdIds`
   */
  async ejectCd(id: XoVm['id'], vbdIds?: XoVbd['id'][]): Promise<void> {
    const vm = this.#restApi.getObject<XoVm>(id, 'VM')

    // XAPI refuses VBD.eject on a suspended VM, a paused one is refused as well: it has not been tested
    if (vm.power_state !== VM_POWER_STATE.HALTED && vm.power_state !== VM_POWER_STATE.RUNNING) {
      throw incorrectState({
        actual: vm.power_state,
        expected: [VM_POWER_STATE.HALTED, VM_POWER_STATE.RUNNING],
        object: vm.id,
        property: 'power_state',
      })
    }

    if (vbdIds === undefined) {
      // an empty CD drive has no VDI
      const insertedCdIds = vm.$VBDs.filter(vbdId => {
        const vbd = this.#restApi.getObject<XoVbd>(vbdId, 'VBD')
        return vbd.is_cd_drive && vbd.VDI !== undefined
      })

      if (insertedCdIds.length > 1) {
        throw invalidParameters(`several CDs are inserted in VM ${vm.id}, choose the ones to eject with vbdIds`, {
          vbdIds: insertedCdIds,
        })
      }

      vbdIds = insertedCdIds
    } else {
      // check all the VBDs before ejecting any of them
      for (const vbdId of vbdIds) {
        const vbd = this.#restApi.getObject<XoVbd>(vbdId, 'VBD')
        if (vbd.VM !== vm.id) {
          throw invalidParameters(`VBD ${vbdId} does not belong to VM ${vm.id}`)
        }
        if (!vbd.is_cd_drive) {
          throw invalidParameters(`VBD ${vbdId} is not a CD drive`)
        }
      }
    }

    for (const vbdId of vbdIds) {
      const xapiVbd = this.#restApi.getXapiObject<XoVbd>(vbdId, 'VBD')
      await xapiVbd.$xapi.callAsync('VBD.eject', xapiVbd.$ref).catch(error => {
        // the drive is already empty, which is the expected result
        if (error.code !== 'VBD_IS_EMPTY') {
          throw error
        }
      })
    }
  }

  async convertToTemplate(id: XoVm['id']): Promise<void> {
    const vm = this.#restApi.getObject<XoVm>(id, 'VM')
    // Checked before ejecting the media, so a VM that cannot be converted is left untouched
    if (vm.power_state !== VM_POWER_STATE.HALTED) {
      throw incorrectState({
        actual: vm.power_state,
        expected: VM_POWER_STATE.HALTED,
        object: vm.id,
        property: 'power_state',
      })
    }

    const xapiVm = this.#restApi.getXapiObject<XoVm>(id, 'VM')
    await xapiVm.$xapi.VM_convertToTemplate(xapiVm.$ref)
  }

  #getDashboardQuickInfo(id: XoVm['id']): VmDashboard['quickInfo'] {
    const {
      power_state,
      uuid,
      name_description,
      CPUs,
      mainIpAddress,
      os_version,
      memory,
      creation,
      $pool,
      virtualizationMode,
      tags,
      $container,
      startTime,
      pvDriversDetected,
      pvDriversVersion,
      pvDriversUpToDate,
    } = this.#restApi.getObject<XoVm>(id, 'VM')

    return {
      id,
      power_state,
      uuid,
      name_description,
      CPUs: {
        number: CPUs.number,
      },
      mainIpAddress,
      os_version: {
        name: os_version?.name,
      },
      memory: {
        size: memory.size,
      },
      creation: {
        date: creation?.date,
        user: creation?.user as XoUser['id'],
      },
      $pool,
      virtualizationMode,
      tags,
      host: $container === $pool ? undefined : ($container as XoHost['id']),
      pvDriversDetected: pvDriversDetected ?? false,
      pvDriversVersion,
      pvDriversUpToDate,
      startTime,
    }
  }

  #getLastReplication(id: XoVm['id']): VmDashboard['backupsInfo']['replication'] {
    const vm = this.#restApi.getObject<XoVm>(id, 'VM')
    const snapshotReplicas = this.#restApi.getObjectsByType<XoVmSnapshot>('VM-snapshot', {
      filter: obj => obj.other['xo:backup:vm'] === vm.id && obj.$snapshot_of !== vm.id,
    })

    let lastTimestamp: number | undefined
    let lastReplicaId: XoVm['id'] | undefined
    for (const id in snapshotReplicas) {
      const snapshot = snapshotReplicas[id as XoVmSnapshot['id']]
      const timestamp = parseDateTime(snapshot.other['xo:backup:datetime'])
      if (timestamp === null) {
        // the snapshot has no backup date, it can't be the last replication
        continue
      }

      if (lastTimestamp === undefined || lastTimestamp < timestamp) {
        lastTimestamp = timestamp
        lastReplicaId = snapshot.$snapshot_of
      }
    }

    if (lastReplicaId === undefined) {
      return {}
    }

    const replica = this.#restApi.getObject<XoVm>(lastReplicaId, 'VM')
    const vdis = this.getVmVdis(replica.id, 'VM')
    let sr: XoSr['id'] | undefined = undefined
    for (const vdi of vdis) {
      if (sr === undefined) {
        sr = vdi.$SR
        continue
      }

      if (sr !== vdi.$SR) {
        // if the VM has VDIs on multiple SRs, set the sr as undefined
        sr = undefined
        break
      }
    }

    return {
      id: replica.id,
      timestamp: lastTimestamp! * 1000,
      sr,
    }
  }

  async #getBackupsInfo(id: XoVm['id']): Promise<Pick<VmDashboard['backupsInfo'], 'vmProtection' | 'lastRuns'>> {
    const vm = this.#restApi.getObject<XoVm>(id, 'VM')

    const allBackupJobs = await this.#restApi.xoApp.getAllJobs('backup')

    const relevantJobIds: XoVmBackupJob['id'][] = []
    const relevantJobsWithSchedule: XoVmBackupJob[] = []

    for (const backupJob of allBackupJobs) {
      if (await this.#backupJobService.isVmInBackupJob(backupJob.id, vm.id)) {
        relevantJobIds.push(backupJob.id)

        if (await this.#backupJobService.backupJobHasAtLeastOneScheduleEnabled(backupJob.id)) {
          relevantJobsWithSchedule.push(backupJob)
        }
      }
    }

    const backupLogs = (await this.#restApi.xoApp.getBackupNgLogsSorted({
      filter: log =>
        this.#backupLogService.isBackupLog(log) &&
        relevantJobIds.includes(log.jobId as XoVmBackupJob['id']) &&
        this.#backupLogService.isVmInBackupLog(log, id),
    })) as XoBackupLog[]

    const lastBackupRuns = backupLogs
      .slice(-3)
      .reverse()
      .map(log => {
        let status: XoBackupLog['status']
        if (log.status === 'success') {
          status = log.status
        } else {
          const vmTaskLog = this.#backupLogService.getVmBackupTaskLog(log, id)
          status = vmTaskLog!.status
        }

        return {
          backupJobId: log.jobId,
          timestamp: log.end,
          status,
        }
      }) as { backupJobId: XoVmBackupJob['id']; timestamp: number; status: string }[]

    let vmProtection: VmDashboard['backupsInfo']['vmProtection'] = 'not-in-active-job'
    if (!vmContainsNoBakTag(vm)) {
      const backupLogsByJob = groupBy(backupLogs, 'jobId')

      for (const backupJob of relevantJobsWithSchedule) {
        if (vmProtection === 'protected') {
          break
        }

        vmProtection = 'unprotected'
        // can be undefined if the backup did run for now
        const jobLogs: XoBackupLog[] | undefined = backupLogsByJob[backupJob.id]
          ?.filter(log => log.status !== 'pending')
          .slice(-3)

        if (jobLogs !== undefined) {
          vmProtection = jobLogs.every(log => {
            if (log.status === 'success') {
              return true
            }

            const vmTaskLog = this.#backupLogService.getVmBackupTaskLog(log, id)
            return vmTaskLog?.status === 'success'
          })
            ? 'protected'
            : 'unprotected'
        }
      }
    }

    return { lastRuns: lastBackupRuns, vmProtection }
  }

  async #getLastVmBackupArchives(id: XoVm['id']): Promise<VmDashboard['backupsInfo']['backupArchives']> {
    const vm = this.#restApi.getObject<XoVm>(id, 'VM')

    const brIds = (await this.#restApi.xoApp.getAllRemotes()).map(br => br.id)
    const backupArchivesByVmByBr = await this.#restApi.xoApp.listVmBackupsNg(brIds, { vmId: vm.id })

    return Object.values(backupArchivesByVmByBr)
      .filter(backupArchiveByVm => backupArchiveByVm !== null)
      .flatMap(backupArchiveByVm => backupArchiveByVm[vm.id] ?? [])
      .sort((a, b) => b.timestamp - a.timestamp)
      .splice(0, 3)
      .map(ba => ({
        id: ba.id,
        timestamp: ba.timestamp,
        backupRepository: ba.backupRepository,
        size: ba.size,
        sizeOnDisk: ba.sizeOnDisk,
      }))
  }

  async getVmDashboard(id: XoVm['id'], { stream }: { stream?: Writable } = {}): Promise<VmDashboard> {
    const [quickInfo, alarms, lastReplication, { lastRuns, vmProtection }, lastBackupArchives] = await Promise.all([
      promiseWriteInStream({ maybePromise: this.#getDashboardQuickInfo(id), path: 'quickInfo', stream }),
      promiseWriteInStream({ maybePromise: Object.keys(this.getVmAlarms(id)), path: 'alarms', stream }),
      promiseWriteInStream({ maybePromise: this.#getLastReplication(id), path: 'backupsInfo.replication', stream }),
      promiseWriteInStream({ maybePromise: this.#getBackupsInfo(id), path: 'backupsInfo', stream }),
      promiseWriteInStream({
        maybePromise: this.#getLastVmBackupArchives(id),
        path: 'backupsInfo.backupArchives',
        stream,
      }),
    ])

    return {
      quickInfo,
      alarms: alarms as XoAlarm['id'][],
      backupsInfo: {
        lastRuns,
        vmProtection,
        replication: lastReplication,
        backupArchives: lastBackupArchives,
      },
    }
  }
}
