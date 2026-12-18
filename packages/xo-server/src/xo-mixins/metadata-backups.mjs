import asyncMapSettled from '@xen-orchestra/async-map/legacy.js'
import cloneDeep from 'lodash/cloneDeep.js'
import Disposable from 'promise-toolbox/Disposable'
import { timeout } from 'promise-toolbox'
import { createLogger } from '@xen-orchestra/log'
import { createRunner } from '@xen-orchestra/backups/Backup.mjs'
import { parseMetadataBackupId } from '@xen-orchestra/backups/parseMetadataBackupId.mjs'
import { RestoreMetadataBackup } from '@xen-orchestra/backups/RestoreMetadataBackup.mjs'
import { isExpression } from '@xen-orchestra/backups/_expressionPredicate.mjs'
import { resolveBackupPools, resolveBackupRepositories } from './backups-ng/_resolveBackupTargets.mjs'
import { buildRunContext } from '@xen-orchestra/backups/_buildContext.mjs'
import { Task } from '@vates/task'

import { debounceWithKey, REMOVE_CACHE_ENTRY } from '../_pDebounceWithKey.mjs'
import { forwardResult, handleBackupLog } from '../_handleBackupLog.mjs'
import { waitAll } from '../_waitAll.mjs'
import { serializeError, unboxIdsFromPattern } from '../utils.mjs'

const logger = createLogger('xo:xo-mixins:metadata-backups')

// same value as the VM backups listing (see backups-ng): the timeout must be *inside* the debounced
// call, a listing which never settles (it can happen on NFS/SMB) would otherwise stay cached forever
const LISTING_TIMEOUT = 30e3

const METADATA_BACKUP_JOB_TYPE = 'metadataBackup'

export default class metadataBackup {
  get runningMetadataRestores() {
    return this._runningMetadataRestores
  }

  constructor(app) {
    this._app = app
    this._runningMetadataRestores = new Set()

    const debounceDelay = app.config.getDuration('backups.listingDebounce')
    const listXoMetadataBackups = this._listXoMetadataBackups
    this._listXoMetadataBackups = debounceWithKey(
      remoteId => timeout.call(listXoMetadataBackups.call(this, remoteId), LISTING_TIMEOUT),
      debounceDelay,
      remoteId => remoteId
    )
    const listPoolMetadataBackups = this._listPoolMetadataBackups
    this._listPoolMetadataBackups = debounceWithKey(
      remoteId => timeout.call(listPoolMetadataBackups.call(this, remoteId), LISTING_TIMEOUT),
      debounceDelay,
      remoteId => remoteId
    )

    app.hooks.on('start', async () => {
      app.registerJobExecutor(METADATA_BACKUP_JOB_TYPE, this._executor.bind(this))
    })
  }

  async _executor({ signal, job: job_, jobData, jobUpdateFct, logger: jobsLogger, runJobId, schedule }) {
    const job = cloneDeep(job_)
    const scheduleSettings = job.settings[schedule.id]

    // it also replaces null retentions introduced by the commit
    // https://github.com/vatesfr/xen-orchestra/commit/fea5117ed83b58d3a57715b32d63d46e3004a094#diff-c02703199db2a4c217943cf8e02b91deR40
    if (scheduleSettings?.retentionXoMetadata == null) {
      delete scheduleSettings.retentionXoMetadata
    }
    if (scheduleSettings?.retentionPoolMetadata == null) {
      delete scheduleSettings.retentionPoolMetadata
    }

    const app = this._app
    const runContext = buildRunContext(
      new Date(),
      job.settings[schedule.id]?.timezone ?? job.settings['']?.timezone ?? schedule.timezone
    )

    if (job.xoMetadata) {
      const config = await app.exportConfig()
      job.xoMetadata = typeof config === 'string' ? config : { encoding: 'base64', data: config.toString('base64') }
    }

    if (isExpression(job.remotes)) {
      const {
        backupRepositoryIds: remoteIds,
        proxySkippedIds,
        invalidUrlIds,
      } = resolveBackupRepositories(job, await app.getAllRemotes(), runContext)

      if (proxySkippedIds.length > 0) {
        jobsLogger.warning(
          'some backup repositories matched the expression but are not linked to the proxy of this job, they are skipped',
          {
            event: 'task.warning',
            taskId: runJobId,
            data: { backupRepositories: proxySkippedIds, proxy: job.proxy },
          }
        )
      }

      if (invalidUrlIds.length > 0) {
        jobsLogger.warning(
          'some backup repositories matched the expression but have an invalid URL, they are skipped',
          {
            event: 'task.warning',
            taskId: runJobId,
            data: { backupRepositories: invalidUrlIds },
          }
        )
      }

      job.remotes = { id: { __or: remoteIds } }
    }

    if (isExpression(job.pools)) {
      const poolIds = resolveBackupPools(job, Object.values(app.getObjectsByType('pool')), runContext)

      if (poolIds.length === 0) {
        jobsLogger.warning('no matching pool found', {
          event: 'task.warning',
          taskId: runJobId,
          data: { pools: job.pools },
        })
      }

      job.pools = { id: { __or: poolIds } }
    }

    const remoteIds = unboxIdsFromPattern(job.remotes)
    const proxyId = job.proxy
    try {
      if (proxyId !== undefined) {
        const recordToXapi = {}
        const servers = new Set()
        const handleRecord = uuid => {
          const serverId = app.getXenServerIdByObject(uuid)
          recordToXapi[uuid] = serverId
          servers.add(serverId)
        }
        unboxIdsFromPattern(job.pools).forEach(handleRecord)

        const remotes = {}
        const xapis = {}
        await waitAll([
          asyncMapSettled(remoteIds, async id => {
            const remote = await app.getRemoteWithCredentials(id)
            if (remote.proxy !== proxyId) {
              throw new Error(`The remote ${remote.name} must be linked to the proxy ${proxyId}`)
            }

            remotes[id] = remote
          }),
          asyncMapSettled([...servers], async id => {
            const { allowUnauthorized, host, password, username } = await app.getXenServerWithCredentials(id)
            xapis[id] = {
              allowUnauthorized,
              credentials: {
                username,
                password,
              },
              url: host,
            }
          }),
        ])

        const params = {
          job,
          jobData,
          recordToXapi,
          remotes,
          schedule,
          streamLogs: true,
          xapis,
        }

        const logsStream = await app.callProxyMethod(proxyId, 'backup.run', params, {
          assertType: 'iterator',
        })

        let result
        const onLogFct = app.tasks.createExternalProgressHandler({
          onRootTaskStart: log => {
            jobUpdateFct(log.id).catch(logger.warn) // is async, but makeOnProgress doesn't await onRootTaskXXX functions
          },
          onRootTaskEnd: log => {
            result = forwardResult(log)
          },
          onTaskUpdate: (log, event) => {
            handleBackupLog(log, event)
          },
        })

        for await (const log of logsStream) {
          onLogFct(log)
        }
        return result
      } else {
        signal.throwIfAborted()

        const onLogFct = app.tasks.createExternalProgressHandler({
          onRootTaskStart: log => {
            jobUpdateFct(log.id).catch(logger.warn) // is async, but makeOnProgress doesn't await onRootTaskXXX functions
          },
          onTaskUpdate: (log, event) => {
            handleBackupLog(log, event)
          },
        })
        return Task.run(
          {
            properties: { name: 'backup run', ...jobData },
            onProgress: onLogFct,
          },
          () =>
            createRunner({
              config: this._app.config.get('backups'),
              getAdapter: async remoteId => app.getBackupsRemoteAdapter(await app.getRemoteWithCredentials(remoteId)),

              // `@xen-orchestra/backups/Backup` expect that `getConnectedRecord` returns a promise
              getConnectedRecord: async (xapiType, uuid) => app.getXapiObject(uuid),
              job,
              schedule,
            }).run()
        )
      }
    } finally {
      remoteIds.forEach(id => {
        this._listPoolMetadataBackups(REMOVE_CACHE_ENTRY, id)
        this._listXoMetadataBackups(REMOVE_CACHE_ENTRY, id)
      })
    }
  }

  async createMetadataBackupJob(props, schedules) {
    const app = this._app

    const job = await app.createJob({
      ...props,
      type: METADATA_BACKUP_JOB_TYPE,
    })

    const { id: jobId, settings } = job
    const newSettings = { ...settings }
    await asyncMapSettled(schedules, async (schedule, tmpId) => {
      const { id: scheduleId } = await app.createSchedule({
        ...schedule,
        jobId,
      })
      newSettings[scheduleId] = settings[tmpId]
      delete newSettings[tmpId]
    })
    await app.updateJob({ id: jobId, settings: newSettings })

    return { ...job, settings: newSettings }
  }

  async deleteMetadataBackupJob(id) {
    const app = this._app
    const [schedules] = await Promise.all([
      app.getAllSchedules(),
      // it test if the job is of type metadataBackup
      app.getJob(id, METADATA_BACKUP_JOB_TYPE),
    ])

    await Promise.all([
      app.removeJob(id),
      asyncMapSettled(schedules, schedule => {
        if (schedule.id === id) {
          return app.deleteSchedule(id)
        }
      }),
    ])
  }

  /**
   * xoBackups
   *
   * @param {string} remoteId
   * @returns {{
   * id: string,
   * backupRepository: string,
   * jobId: string,
   * jobName?: string,
   * scheduleId: string,
   * scheduleName?: string,
   * timestamp: number
   * type: "xo-config-backup"
   * }[]}
   */
  async _listXoMetadataBackups(remoteId) {
    const app = this._app
    const remote = await app.getRemoteWithCredentials(remoteId)

    let backups
    if (remote.proxy !== undefined) {
      ;({ [remoteId]: backups } = await app.callProxyMethod(remote.proxy, 'backup.listXoMetadataBackups', {
        remotes: {
          [remoteId]: {
            url: remote.url,
            options: remote.options,
          },
        },
      }))
    } else {
      backups = await Disposable.use(app.getBackupsRemoteAdapter(remote), adapter => adapter.listXoMetadataBackups())
    }

    // inject the remote id on the backup which is needed for restoreMetadataBackup()
    // inject the remote id on the backup to easily retrieve a remote from a backup object
    // inject the backup type on the backup to easily retrieve a backup from a backup object
    backups.forEach(backup => {
      backup.id = `${remoteId}${backup.id}`
      backup.backupRepository = remoteId
      backup.type = 'xo-config-backup'
    })

    return backups
  }

  /**
   * poolBackups
   *
   * @param {string} remoteId
   * @returns {Record<string, {
   * backupRepository: string
   * id: string,
   * jobId: string,
   * jobName?: string,
   * scheduleId: string,
   * scheduleName?: string,
   * timestamp: number,
   * type: "xo-pool-metadata-backup"
   * pool: object
   * poolMaster: object
   * }[]>}
   */
  async _listPoolMetadataBackups(remoteId) {
    const app = this._app
    const remote = await app.getRemoteWithCredentials(remoteId)

    let backupsByPool
    if (remote.proxy !== undefined) {
      ;({ [remoteId]: backupsByPool } = await app.callProxyMethod(remote.proxy, 'backup.listPoolMetadataBackups', {
        remotes: {
          [remoteId]: {
            url: remote.url,
            options: remote.options,
          },
        },
      }))
    } else {
      backupsByPool = await Disposable.use(app.getBackupsRemoteAdapter(remote), adapter =>
        adapter.listPoolMetadataBackups()
      )
    }

    // inject the remote id on the backup which is needed for restoreMetadataBackup()
    // inject the remote id on the backup to easily retrieve a remote from a backup object
    // inject the backup type on the backup to easily retrieve a backup from a backup object
    Object.values(backupsByPool).forEach(backups =>
      backups.forEach(backup => {
        backup.id = `${remoteId}${backup.id}`
        backup.backupRepository = remoteId
        backup.type = 'xo-pool-metadata-backup'
      })
    )

    return backupsByPool
  }

  //  {
  //    xo: {
  //      [remote ID]: xoBackups
  //    },
  //    pool: {
  //      [remote ID]: poolBackups
  //    }
  //  }
  async listMetadataBackups(remoteIds) {
    const xo = {}
    const pool = {}
    await Promise.all(
      remoteIds.map(async remoteId => {
        try {
          const [xoList, poolList] = await Promise.all([
            this._listXoMetadataBackups(remoteId),
            this._listPoolMetadataBackups(remoteId),
          ])
          if (xoList.length !== 0) {
            xo[remoteId] = xoList
          }
          if (Object.keys(poolList).length !== 0) {
            pool[remoteId] = poolList
          }
        } catch (error) {
          logger.warn(`listMetadataBackups for remote ${remoteId}`, { error })
        }
      })
    )

    return {
      xo,
      pool,
    }
  }

  /**
   * Reads a single pool metadata backup from its id, without listing the whole remote.
   *
   * @param {string} id - `<remote id>/xo-pool-metadata-backups/<schedule id>/<pool UUID>/<timestamp>`
   * @returns the backup as listed by `listMetadataBackups()`, `undefined` if it does not exist
   */
  async getPoolMetadataBackup(id) {
    const app = this._app
    const [remoteId, ...path] = id.split('/')
    const remote = await app.getRemoteWithCredentials(remoteId)

    if (remote.proxy !== undefined) {
      // a proxy has no method to read a single backup: use its (cached) listing
      const backupsByPool = await this._listPoolMetadataBackups(remoteId)
      return Object.values(backupsByPool)
        .flat()
        .find(backup => backup.id === id)
    }

    if (!remote.enabled) {
      return
    }

    const handler = await app.getRemoteHandler(remoteId)
    let metadata
    try {
      metadata = JSON.parse(
        String(await timeout.call(handler.readFile(`${path.join('/')}/metadata.json`), LISTING_TIMEOUT))
      )
    } catch (error) {
      if (error.code === 'ENOENT') {
        return
      }
      throw error
    }

    return { ...metadata, id, backupRepository: remoteId, type: 'xo-pool-metadata-backup' }
  }

  // Task logs emitted in a restore execution:
  //
  // task.start(message: 'restore', data: <Metadata />)
  // └─ task.end
  async restoreMetadataBackup({ id, poolUuid }) {
    const app = this._app
    const [remoteId, ...path] = id.split('/')
    const backupId = path.join('/')

    const remote = await app.getRemoteWithCredentials(remoteId)
    let type
    if (poolUuid) {
      ;({ type } = parseMetadataBackupId(backupId))
    } else {
      ;({ type, poolUuid } = parseMetadataBackupId(backupId))
    }

    let rootTaskId

    const onProgressFct = app.tasks.createExternalProgressHandler({
      onRootTaskStart: log => {
        this._runningMetadataRestores.add(log.id)
        rootTaskId = log.id
      },
      onTaskUpdate: (log, event) => {
        handleBackupLog(log, event)
      },
    })
    let importError
    const onLogFct = async event => {
      if (type === 'xoConfig' && event.status === 'success' && event.parentId === undefined) {
        try {
          const { result } = event
          await app.importConfig(typeof result === 'string' ? result : Buffer.from(result.data, result.encoding))

          // don't log the XO config
          event.result = undefined
        } catch (error) {
          importError = error
          event.result = serializeError(error)
          event.status = 'failure'
        }
      }
      onProgressFct(event)
    }

    try {
      if (remote.proxy !== undefined) {
        let xapi
        if (poolUuid !== undefined) {
          const { allowUnauthorized, host, password, username } = await app.getXenServerWithCredentials(
            app.getXenServerIdByObject(poolUuid)
          )
          xapi = {
            allowUnauthorized,
            credentials: {
              username,
              password,
            },
            url: host,
          }
        }

        const logsStream = await app.callProxyMethod(
          remote.proxy,
          'backup.restoreMetadataBackup',
          {
            backupId,
            remote: { url: remote.url, options: remote.options },
            xapi,
          },
          {
            assertType: 'iterator',
          }
        )
        try {
          for await (const log of logsStream) {
            await onLogFct(log)
          }
        } catch (error) {
          // the log handler throws the result of a failed root task, which is a serialized error (a
          // plain object) when the task ran on the proxy: prefer the import error itself, and never
          // reject with something that is not an Error
          if (importError !== undefined) {
            throw importError
          }
          if (error instanceof Error) {
            throw error
          }
          const isObject = typeof error === 'object' && error !== null
          throw Object.assign(
            new Error(isObject && typeof error.message === 'string' ? error.message : 'metadata restore failed'),
            isObject ? error : { cause: error }
          )
        }
      } else {
        const handler = await app.getRemoteHandler(remoteId)
        const pendingLogs = []
        await Task.run(
          {
            properties: {
              name: 'metadataRestore',
              metadata: JSON.parse(String(await handler.readFile(`${backupId}/metadata.json`))),
            },
            onProgress: event => {
              pendingLogs.push(onLogFct(event).catch(logger.warn))
            },
          },
          async () =>
            new RestoreMetadataBackup({
              backupId,
              handler,
              xapi: poolUuid !== undefined ? await app.getXapi(poolUuid) : undefined,
            }).run()
        )
        // the XO config is imported by the log handler, after the task itself is done
        await Promise.all(pendingLogs)
      }

      if (importError !== undefined) {
        throw importError
      }
    } finally {
      this._runningMetadataRestores.delete(rootTaskId)
    }
  }

  async deleteMetadataBackup(id) {
    const app = this._app
    const [remoteId, ...path] = id.split('/')
    const backupId = path.join('/')
    const remote = await app.getRemoteWithCredentials(remoteId)

    if (remote.proxy !== undefined) {
      await app.callProxyMethod(remote.proxy, 'backup.deleteMetadataBackup', {
        backupId,
        remote: { url: remote.url, options: remote.options },
      })
    } else {
      await Disposable.use(app.getBackupsRemoteAdapter(remote), adapter => adapter.deleteMetadataBackup(backupId))
    }

    if (parseMetadataBackupId(backupId).type === 'xoConfig') {
      this._listXoMetadataBackups(REMOVE_CACHE_ENTRY, remoteId)
    } else {
      this._listPoolMetadataBackups(REMOVE_CACHE_ENTRY, remoteId)
    }
  }
}
