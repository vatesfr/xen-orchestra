import asyncMapSettled from '@xen-orchestra/async-map/legacy.js'
import Disposable from 'promise-toolbox/Disposable'
import groupBy from 'lodash/groupBy.js'
import merge from 'lodash/merge.js'
import { asyncEach } from '@vates/async-each'
import { createLogger } from '@xen-orchestra/log'
import { createPredicate } from 'value-matcher'
import { decorateWith } from '@vates/decorate-with'
import { hasCachedLiveMountTarget, hasLiveMountTarget } from '@xen-orchestra/backups/_vdiRestoreTargets.mjs'
import { HealthCheckVmBackup } from '@xen-orchestra/backups/HealthCheckVmBackup.mjs'
import { ImportVmBackup } from '@xen-orchestra/backups/ImportVmBackup.mjs'
import { createRunner } from '@xen-orchestra/backups/Backup.mjs'
import { invalidParameters, noMatchingVm } from 'xo-common/api-errors.js'
import { timeout } from 'promise-toolbox'
import { runBackupWorker } from '@xen-orchestra/backups/runBackupWorker.mjs'
import { Task } from '@vates/task'

import { debounceWithKey, REMOVE_CACHE_ENTRY } from '../../_pDebounceWithKey.mjs'
import { getProxyCacheParams, rejectsUnknownParams } from '../backup-disk-mounts.mjs'
import { forwardResult, handleBackupLog } from '../../_handleBackupLog.mjs'
import { serializeError, unboxIdsFromPattern } from '../../utils.mjs'
import { journalPurgeHorizon, serveVmBackups, VmBackupsCache } from './_vmBackupsCache.mjs'
import { VmBackupsSource } from './_vmBackupsSource.mjs'
import { waitAll } from '../../_waitAll.mjs'
import { compileExpression, isExpression } from '@xen-orchestra/backups/_expressionPredicate.mjs'
import { buildRunContext, buildVmContext } from '@xen-orchestra/backups/_buildContext.mjs'
import { resolveBackupSrs, resolveBackupRepositories } from './_resolveBackupTargets.mjs'
import { runInMainThread } from './_runInMainThread.mjs'
import { BackupRunLostError, followProxyBackupRun, watchProxyBackupRun } from './_followProxyBackupRun.mjs'

const logger = createLogger('xo:xo-mixins:backups-ng')

/**
 * @typedef {import('@vates/types').XoBackupRepository} XoBackupRepository
 * @typedef {import('@vates/types').XoVm} XoVm
 * @typedef {import('@vates/types').XoVmBackupArchive} XoVmBackupArchive
 *
 * @typedef {Record<XoVm['id'], XoVmBackupArchive[]>} BackupsByVm
 * @typedef {{ backupsByVm?: BackupsByVm, error?: Error }} RemoteListingResult
 * @typedef {{ _forceRefresh?: boolean, vmId?: XoVm['id'] }} ListVmBackupsOpts
 * @typedef {{ attempt: number, nextAttemptAt: number, error: Error }} ListingRetryState
 */

// a remote whose listing failed is not listed again before this delay
const LISTING_RETRY_DELAY = 30e3
const LISTING_TIMEOUT = 30e3
const LISTING_RETRY_MAX_DELAY = 60 * 60 * 1e3 // cap at 1h

// how often `#pollVmBackupArchives()` reads the repositories: not `backups.listingDebounce`, which a
// user can set to 0, but that debounce still applies, and is the actual delay when it is longer
const VM_BACKUP_ARCHIVES_POLL_INTERVAL = 60e3

// the same for the repositories whose journal cannot be read: each read lists them in full
const VM_BACKUP_ARCHIVES_FULL_POLL_INTERVAL = 10 * 60e3

// how many repositories `#pollVmBackupArchives()` reads at once: reading all of them together would
// put the load of every repository on the same instant
const VM_BACKUP_ARCHIVES_POLL_CONCURRENCY = 2

// the journal is purged by whole UTC days, therefore purging it more than once a day would remove
// nothing more
const VM_BACKUP_JOURNALS_PURGE_INTERVAL = 24 * 60 * 60 * 1e3

// after which `#purgeVmBackupJournalsDaily()` goes on to the next repository: a call to NFS/SMB can
// never settle, and would keep every repository after this one from being purged
const VM_BACKUP_JOURNAL_PURGE_TIMEOUT = 10 * 60e3

/**
 * @param {number} attempt number of consecutive failures so far, `0` for the first one
 * @returns {number} delay in ms before the next attempt is allowed
 */
export function backupsListingRetryDelay(attempt) {
  let prev = 1
  let curr = 1

  for (let i = 0; i < attempt; i++) {
    const next = prev + curr
    prev = curr
    curr = next
  }

  return Math.min(prev * LISTING_RETRY_DELAY, LISTING_RETRY_MAX_DELAY)
}

const parseVmBackupId = id => {
  const i = id.indexOf('/')
  return {
    metadataFilename: id.slice(i + 1),
    remoteId: id.slice(0, i),
  }
}

const extractIdsFromSimplePattern = pattern => {
  if (pattern === null || typeof pattern !== 'object') {
    return
  }

  let keys = Object.keys(pattern)
  if (keys.length !== 1 || keys[0] !== 'id') {
    return
  }

  pattern = pattern.id
  if (typeof pattern === 'string') {
    return [pattern]
  }
  if (pattern === null || typeof pattern !== 'object') {
    return
  }

  keys = Object.keys(pattern)
  if (
    keys.length === 1 &&
    keys[0] === '__or' &&
    Array.isArray((pattern = pattern.__or)) &&
    pattern.every(_ => typeof _ === 'string')
  ) {
    return pattern
  }
}

export default class BackupNg {
  #journalRetention
  #vmBackupsCache
  #vmBackupsSource

  get runningRestores() {
    return this._runningRestores
  }

  /**
   * the VM backup archives of the backup repositories, for the other mixins: clients reach them
   * through the `backup-archive` collection, which is only registered once its initial load is done,
   * after the `start` hooks have begun
   *
   * @returns {import('./_vmBackupsCache.mjs').Archives}
   */
  get vmBackupArchives() {
    return this.#vmBackupsCache.archives
  }

  constructor(app) {
    this._app = app
    this._runningRestores = new Set()
    this.#journalRetention = app.config.getDuration('backups.journalRetention')
    this.#vmBackupsSource = new VmBackupsSource(app)
    this.#vmBackupsCache = new VmBackupsCache(this.#vmBackupsSource, {
      minRefreshDelay: app.config.getDuration('backups.listingDebounce'),
    })

    /** @type {Record<XoBackupRepository['id'], ListingRetryState>} */
    this._backupsListingRetry = { __proto__: null }
    /** @type {Record<XoBackupRepository['id'], Promise<BackupsByVm>>} */
    this._trackedBackupsListings = { __proto__: null }
    // remoteId → Set of the `vmId` (possibly `undefined`, for a full listing) debounced for this
    // remote, so that every one of them can be dropped when the listing state is reset
    /** @type {Record<XoBackupRepository['id'], Set<XoVm['id'] | undefined>>} */
    this._trackedVmIdsByRemote = { __proto__: null }

    app.hooks.on('core started', () => {
      app.hooks.emit('registerCollection', { collection: this.#vmBackupsCache.archives, type: 'backup-archive' })
    })

    /** @type {(() => void) | undefined} */
    let stopVmBackupArchivesPoll
    /** @type {(() => void) | undefined} */
    let stopVmBackupArchivesFullPoll
    /** @type {AbortController | undefined} */
    let initialVmBackupArchivesListing
    /** @type {(() => void) | undefined} */
    let stopVmBackupJournalsPurge
    app.hooks.on('start', () => {
      stopVmBackupArchivesPoll = this.#pollVmBackupArchives(
        () => this.#vmBackupsCache.replayableRepositoryIds(),
        VM_BACKUP_ARCHIVES_POLL_INTERVAL
      )
      stopVmBackupArchivesFullPoll = this.#pollVmBackupArchives(
        () => this.#vmBackupsCache.unreplayableRepositoryIds(),
        VM_BACKUP_ARCHIVES_FULL_POLL_INTERVAL
      )
    })
    // once every start hook has run: the one of the remotes mixin invalidates the listing of every
    // repository, which would drop what a listing started before it has read instead of announcing it
    app.hooks.on('started', () => {
      initialVmBackupArchivesListing = new AbortController()
      this.#listAllVmBackupArchives(initialVmBackupArchivesListing.signal).catch(error => {
        logger.warn('failed to list the backup repositories', { error })
      })
      stopVmBackupJournalsPurge = this.#purgeVmBackupJournalsDaily()
    })
    app.hooks.on('stop', () => {
      stopVmBackupArchivesPoll?.()
      stopVmBackupArchivesFullPoll?.()
      initialVmBackupArchivesListing?.abort()
      stopVmBackupJournalsPurge?.()
      this.#vmBackupsCache.removeArchivesListeners()
    })

    app.hooks.on('start', async () => {
      const executor = async ({ signal, data, job, jobData, jobUpdateFct, logger: jobsLogger, runJobId, schedule }) => {
        const backupsConfig = app.config.get('backups')

        let vmIds

        const timezone = job.settings[schedule.id]?.timezone ?? job.settings['']?.timezone ?? schedule.timezone
        const runContext = buildRunContext(new Date(), timezone)

        job = { ...job, runContext }

        const remotesExpression = isExpression(job.remotes) ? job.remotes : undefined
        if (remotesExpression !== undefined) {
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

        if (job.type === 'backup') {
          const srsExpression = isExpression(job.srs) ? job.srs : undefined

          if (isExpression(job.srs)) {
            const srUuids = resolveBackupSrs(job, Object.values(app.getObjectsByType('SR')), runContext)

            job.srs = { id: { __or: srUuids } }
          }

          if (
            (srsExpression !== undefined || remotesExpression !== undefined) &&
            unboxIdsFromPattern(job.srs).length === 0 &&
            unboxIdsFromPattern(job.remotes).length === 0
          ) {
            jobsLogger.warning(
              'no SR or backup repository matched the expressions, nothing will be backed up or replicated',
              {
                event: 'task.warning',
                taskId: runJobId,
                data: { srs: srsExpression, remotes: remotesExpression },
              }
            )
          }

          const vmsPattern = job.vms

          // Make sure we are passing only the VM to run which can be
          // different than the VMs in the job itself.
          vmIds = data?.vms ?? extractIdsFromSimplePattern(vmsPattern)

          await this._checkAuthorizations({ job, schedule, useSmartBackup: vmIds === undefined })
          if (vmIds === undefined) {
            const poolPattern = vmsPattern.$pool

            // Log a failure task when a pool contained in the smart backup
            // pattern doesn't exist
            if (poolPattern !== undefined) {
              const poolIds =
                extractIdsFromSimplePattern({ id: poolPattern }) ??
                poolPattern.__and?.flatMap?.(pattern => extractIdsFromSimplePattern({ id: pattern }) ?? []) ??
                []
              poolIds.forEach(id => {
                try {
                  app.getObject(id)
                } catch (error) {
                  const taskId = jobsLogger.notice('missing pool', {
                    data: {
                      type: 'pool',
                      id,
                    },
                    event: 'task.start',
                    parentId: runJobId,
                  })
                  jobsLogger.error('missing pool', {
                    event: 'task.end',
                    result: serializeError(error),
                    status: 'failure',
                    taskId,
                  })
                }
              })
            }

            vmIds = Object.keys(
              app.getObjects({
                filter: (() => {
                  let isMatchingVm
                  if (isExpression(vmsPattern)) {
                    const predicate = compileExpression(vmsPattern)
                    isMatchingVm = obj => obj.type === 'VM' && predicate(buildVmContext(obj, runContext))
                  } else {
                    isMatchingVm = createPredicate({
                      type: 'VM',
                      ...vmsPattern,
                    })
                  }

                  return obj =>
                    isMatchingVm(obj) &&
                    // don't match replicated VMs created by this very job otherwise
                    // they will be replicated again and again
                    !('start' in obj.blockedOperations && obj.other['xo:backup:job'] === job.id) &&
                    // handle xo:no-bak and xo:no-bak=reason tags. For example : VMs from Health Check
                    !obj.tags.some(t => t.split('=', 1)[0] === 'xo:no-bak')
                })(),
              })
            )
            if (vmIds.length === 0) {
              throw noMatchingVm({ runJobId, jobId: job.id, scheduleId: schedule.id })
            }
          }

          job = {
            ...job,
            vms: { id: { __or: vmIds } },
            settings: merge(job.settings, data?.settings),
          }
        }

        const proxyId = job.proxy
        const useXoProxy = proxyId !== undefined
        const targetRemoteIds = unboxIdsFromPattern(job.remotes)

        const onTaskUpdate = this.#createOnTaskUpdate(job)

        try {
          if (!useXoProxy && backupsConfig.disableWorkers) {
            return await runInMainThread({
              app,
              fn: () =>
                createRunner({
                  config: backupsConfig,
                  getAdapter: async remoteId =>
                    app.getBackupsRemoteAdapter(await app.getRemoteWithCredentials(remoteId)),

                  // `@xen-orchestra/backups/Backup` expect that `getConnectedRecord` returns a promise
                  getConnectedRecord: async (xapiType, uuid) => app.getXapiObject(uuid),
                  job,
                  schedule,
                }).run(),
              onRootTaskStart: log => {
                jobUpdateFct(log.id).catch(logger.warn) // is async, but makeOnProgress doesn't await onRootTaskXXX functions
              },
              onTaskUpdate,
              properties: { name: 'backup run', ...jobData },
              // the cancellation of the job run (`jobs.cancelJobRun()`)
              signal,
            })
          }

          const recordToXapi = {}
          const servers = new Set()
          const handleRecord = uuid => {
            try {
              const serverId = app.getXenServerIdByObject(uuid)
              recordToXapi[uuid] = serverId
              servers.add(serverId)
            } catch (error) {
              logger.warn(error)
            }
          }
          // can be empty for mirror backup job
          vmIds?.forEach(handleRecord)
          unboxIdsFromPattern(job.srs).forEach(handleRecord)

          // add xapi specific to the health check SR if needed
          if (job.settings[schedule.id].healthCheckSr !== undefined) {
            handleRecord(job.settings[schedule.id].healthCheckSr)
          }

          const remotes = {}
          const xapis = {}
          const remoteErrors = {}
          await waitAll([
            asyncMapSettled([...targetRemoteIds, job.sourceRemote], async id => {
              if (id === undefined) {
                // job.sourceRemote is only defined in mirror backups
                return
              }
              let remote
              try {
                remote = await app.getRemoteWithCredentials(id)
              } catch (error) {
                logger.warn('Error while instantiating remote', { error, remoteId: id })
                remoteErrors[id] = error
                return
              }
              if (remote.proxy !== proxyId) {
                throw new Error(
                  proxyId === undefined
                    ? 'The remote must not be linked to a proxy'
                    : `The remote ${remote.name} must be linked to the proxy ${proxyId}`
                )
              }

              remotes[id] = remote
            }),
            asyncMapSettled([...servers], async id => {
              const { allowUnauthorized, httpProxy, password, username } = await app.getXenServerWithCredentials(id)

              const xapi = app.getAllXapis()[id]

              xapis[id] = {
                allowUnauthorized,
                credentials: {
                  username,
                  password,
                },
                url: await xapi.getHostBackupUrl(xapi.pool.$master),

                // Currently, the HTTP proxy configured in XO is not passed to the XO Proxy
                // to avoid issues when the XO Proxy itself is used as an HTTP Proxy.
                //
                // Therefore, it's necessary to ensure that the XO Proxy can access the host
                // directly for the time being.
                httpProxy: useXoProxy ? undefined : httpProxy,
              }
            }),
          ])

          // update remotes list with only the enabled remotes
          // only keep the destination remote in case of a mirror backup
          const enabledTargetRemotes = Object.keys(remotes).filter(remoteId => remoteId !== job.sourceRemote)

          // Fails the job if all the target remotes are disabled
          //
          // TODO: integrate each failure in its own tasks and still proceed
          // with other tasks like rolling snapshot and replication.
          if (targetRemoteIds.length > 0 && enabledTargetRemotes.length === 0) {
            const error = new Error(`couldn't instantiate any remote`)
            error.errors = remoteErrors
            throw error
          }

          if (job.sourceRemote !== undefined && remotes[job.sourceRemote] === undefined) {
            const error = new Error(`couldn't instantiate source remote`)
            error.errors = remoteErrors
            throw error
          }

          job.remotes = {
            id: {
              __or: enabledTargetRemotes,
            },
          }

          const params = {
            job,
            jobData,
            recordToXapi,
            remotes,
            schedule,
            xapis,
          }

          if (useXoProxy) {
            try {
              return await this.#followProxyBackupRun({ job, jobUpdateFct, onTaskUpdate, params, proxyId, signal })
            } catch (error) {
              if (invalidParameters.is(error)) {
                // wait for the result to properly reset backup listing cache in `finally`
                return await app.callProxyMethod(proxyId, 'backup.run', params)
              }
              throw error
            }
          } else {
            let result
            const onLogFct = app.tasks.createExternalProgressHandler({
              onRootTaskStart: log => {
                jobUpdateFct(log.id).catch(logger.warn) // is async, but makeOnProgress doesn't await onRootTaskXXX functions
              },
              onRootTaskEnd: log => {
                result = forwardResult(log)
              },
              onTaskUpdate,
            })

            await runBackupWorker(
              {
                config: backupsConfig,
                jobData,
                remoteOptions: app.config.get('remoteOptions'),
                resourceCacheDelay: app.config.getDuration('resourceCacheDelay'),
                xapiOptions: app.config.get('xapiOptions'),
                ...params,
              },
              onLogFct
            )
            return result
          }
        } finally {
          targetRemoteIds.forEach(id => this._refreshVmBackupsCache(id))
        }
      }
      app.registerJobExecutor('backup', executor)
      app.registerJobExecutor('mirrorBackup', executor)

      // after a restart of XO, follows again the runs of the jobs which are still running on their proxy (or ended
      // while XO was stopped), instead of showing them interrupted
      const resumer = async ({ job, runJobId }) => {
        const proxyId = job.proxy
        if (proxyId === undefined) {
          return
        }
        const stream = await watchProxyBackupRun({
          callProxyMethod: (method, params) => app.callProxyMethod(proxyId, method, params, { assertType: 'iterator' }),
          jobId: job.id,
          runJobId,
        })
        if (stream === undefined) {
          return
        }
        return async ({ jobUpdateFct, signal }) => {
          try {
            return await this.#followProxyBackupRun({
              job,
              jobUpdateFct,
              onTaskUpdate: this.#createOnTaskUpdate(job),
              proxyId,
              signal,
              stream,
            })
          } finally {
            unboxIdsFromPattern(job.remotes).forEach(id => this._refreshVmBackupsCache(id))
          }
        }
      }
      app.registerJobRunResumer('backup', resumer)
      app.registerJobRunResumer('mirrorBackup', resumer)
    })
  }

  #createOnTaskUpdate(job) {
    return (log, event) => {
      // a VM has been backed up on this repository, retention and clean-vm included: its archives
      // are updated now rather than at the end of the job
      if (event.type === 'end' && log.properties?.name === 'export' && log.properties.type === 'remote') {
        this._refreshVmBackupsCache(log.properties.id)
      }
      handleBackupLog(log, event, { app: this._app, jobName: job.name })
    }
  }

  /**
   * Feeds the events of a backup run on a proxy to the tasks of XO, until its end, and returns its result.
   *
   * The run is started with `params`, or is the one already running whose events are in `stream` (see
   * `watchProxyBackupRun()`). The proxy goes on running the job if the stream of its events is lost: the run is then
   * followed again.
   */
  async #followProxyBackupRun({ job, jobUpdateFct, onTaskUpdate, params, proxyId, signal, stream }) {
    const app = this._app
    let result
    const onLogFct = app.tasks.createExternalProgressHandler({
      onRootTaskStart: log => {
        jobUpdateFct(log.id).catch(logger.warn) // is async, but makeOnProgress doesn't await onRootTaskXXX functions
      },
      onRootTaskEnd: log => {
        result = forwardResult(log)
      },
      onTaskUpdate,
    })

    try {
      await followProxyBackupRun({
        callProxyMethod: (method, methodParams) =>
          app.callProxyMethod(proxyId, method, methodParams, { assertType: 'iterator' }),
        jobId: job.id,
        onEvent: onLogFct,
        params,
        stream,
        followAgainTimeout: app.config.getDuration('xo-proxy.backupRunFollowAgainTimeout'),
        signal,
      })
    } catch (error) {
      if (error instanceof BackupRunLostError) {
        // ends the tasks left open, instead of leaving the run pending until the next restart of XO
        onLogFct.end?.({ reason: error })
      }
      throw error
    }
    return result
  }

  async createBackupNgJob(type, props, schedules) {
    const app = this._app
    const job = await app.createJob({ ...props, type, userId: this.apiContext?.user?.id })

    if (schedules !== undefined) {
      const { id, settings } = job
      const tmpIds = Object.keys(schedules)
      await asyncMapSettled(tmpIds, async tmpId => {
        const schedule = schedules[tmpId]
        schedule.jobId = id
        settings[(await app.createSchedule(schedule)).id] = settings[tmpId]
        delete settings[tmpId]
      })
      await app.updateJob({ id, settings })
    }

    return job
  }

  async _checkAuthorizations({ job, useSmartBackup, schedule }) {
    const { _app: app } = this

    if (job.type === 'metadataBackup') {
      await app.checkFeatureAuthorization('BACKUP.METADATA')
      // the other checks does not apply to metadata backups
      return
    }

    if (job.type === 'mirrorBackup') {
      await app.checkFeatureAuthorization('BACKUP.MIRROR')
    }

    if (job.mode === 'full') {
      await app.checkFeatureAuthorization('BACKUP.FULL')
    }

    if (job.mode === 'delta') {
      if (unboxIdsFromPattern(job.srs)?.length > 0) {
        await app.checkFeatureAuthorization('BACKUP.DELTA_REPLICATION')
      } else {
        await app.checkFeatureAuthorization('BACKUP.DELTA')
      }
    }
    if (useSmartBackup) {
      await app.checkFeatureAuthorization('BACKUP.SMART_BACKUP')
    }

    // this won't check a per VM settings
    const config = app.config.get('backups')

    // FIXME: does not take into account default values defined in @xen-orchestra/backups/Backup
    const jobSettings = {
      ...config.defaultSettings,
      ...config.vm?.defaultSettings,
      ...job.settings[''],
      ...job.settings[schedule.id],
    }

    if (jobSettings.checkpointSnapshot === true) {
      await app.checkFeatureAuthorization('BACKUP.WITH_RAM')
    }
    if (jobSettings.healthCheckSr !== undefined) {
      await app.checkFeatureAuthorization('BACKUP.HEALTHCHECK')
    }
  }

  async deleteBackupNgJob(id, type) {
    const app = this._app
    const [schedules] = await Promise.all([app.getAllSchedules(), app.getJob(id, type)])
    await Promise.all([
      app.removeJob(id),
      asyncMapSettled(schedules, schedule => {
        if (schedule.id === id) {
          app.deleteSchedule(schedule.id)
        }
      }),
    ])
  }

  deleteVmBackupNg(id) {
    return this.deleteVmBackupsNg([id])
  }

  async deleteVmBackupsNg(ids, immediate) {
    const app = this._app
    const backupsByRemote = groupBy(ids.map(parseVmBackupId), 'remoteId')
    await asyncMapSettled(Object.entries(backupsByRemote), async ([remoteId, backups]) => {
      const filenames = backups.map(_ => _.metadataFilename)
      const remote = await app.getRemoteWithCredentials(remoteId)
      if (remote.proxy !== undefined) {
        await app.callProxyMethod(remote.proxy, 'backup.deleteVmBackups', {
          filenames,
          remote: {
            url: remote.url,
            options: remote.options,
          },
          immediate,
        })
      } else {
        await Disposable.use(app.getBackupsRemoteAdapter(remote), adapter =>
          adapter.deleteVmBackups(filenames, { immediate })
        )
      }

      this._refreshVmBackupsCache(remoteId)
    })
  }

  /**
   * Record the live mounts a proxy created while restoring a backup on its own.
   *
   * A restore delegated to a proxy mounts the disks *on the proxy*, out of reach of
   * `mountBackupArchiveDisk`: the mounts it reports are recorded here, with the proxy serving
   * them, so they can be unmounted afterwards.
   *
   * @param {XoVmBackupArchive['id']} archiveId
   * @param {string} proxyId
   * @param {{ liveMounts?: { id: string, hostId: string, srUuid?: string }[] }} [result] - result of the restore, as reported by the proxy
   */
  #registerProxyLiveMounts(archiveId, proxyId, result) {
    const mounts = result?.liveMounts
    if (mounts === undefined || mounts.length === 0) {
      return
    }
    this._app.registerProxyBackupArchiveDiskMounts({ archiveId, mounts, proxyId })
  }

  async importVmBackupNg(id, srId, settings) {
    const app = this._app
    const xapi = app.getXapi(srId)
    const sr = xapi.getObject(srId)

    const { metadataFilename, remoteId } = parseVmBackupId(id)
    const remote = await app.getRemoteWithCredentials(remoteId)

    let rootTaskId
    try {
      let result
      if (remote.proxy !== undefined) {
        // httpProxy is ignored when using XO Proxy
        const { allowUnauthorized, host, password, username } = await app.getXenServerWithCredentials(
          app.getXenServerIdByObject(sr.$id)
        )

        const params = {
          // a cached live mount plugs its cache VDI onto the proxy's own VM, in the pool running it.
          // Only sent when needed: an older proxy rejects them, rather than silently mounting the
          // disk read only
          ...(hasCachedLiveMountTarget(settings?.mapVdisSrs) ? await getProxyCacheParams(app, remote.proxy) : {}),
          backupId: metadataFilename,
          remote: {
            url: remote.url,
            options: remote.options,
          },
          settings,
          srUuid: sr.uuid,
          streamLogs: true,
          xapi: {
            allowUnauthorized,
            credentials: {
              username,
              password,
            },
            url: host,
          },
        }

        try {
          const logsStream = await app.callProxyMethod(remote.proxy, 'backup.importVmBackup', params, {
            assertType: 'iterator',
          })

          const onLogFct = app.tasks.createExternalProgressHandler({
            onRootTaskStart: log => {
              this._runningRestores.add(log.id)
              rootTaskId = log.id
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
        } catch (error) {
          // checked first: a proxy too old for both rejects them along with `streamLogs`, and retrying
          // without the logs would then fail all the same
          if (params.vm !== undefined && rejectsUnknownParams(error, ['cacheXapi', 'vm'])) {
            throw new Error(`the proxy ${remote.proxy} is too old to cache a live mounted disk, upgrade it`, {
              cause: error,
            })
          }
          if (rejectsUnknownParams(error, ['streamLogs'])) {
            // this proxy cannot stream the logs, and is therefore too old to live mount a disk:
            // nothing to register below
            delete params.streamLogs
            return app.callProxyMethod(remote.proxy, 'backup.importVmBackup', params)
          }
          throw error
        }

        // the proxy mounted the disks itself, on itself: without this, nothing here would know
        // which proxy to ask to unmount them
        this.#registerProxyLiveMounts(id, remote.proxy, result)
      } else {
        result = await Disposable.use(app.getBackupsRemoteAdapter(remote), async adapter => {
          const metadata = await adapter.readVmBackupMetadata(metadataFilename)

          const onLogFct = app.tasks.createExternalProgressHandler({
            onRootTaskStart: log => {
              this._runningRestores.add(log.id)
              rootTaskId = log.id
            },
            onTaskUpdate: (log, event) => {
              handleBackupLog(log, event)
            },
          })

          return Task.run(
            {
              properties: {
                name: 'restore',
                backupId: id,
                jobId: metadata.jobId,
                srId,
                time: metadata.timestamp,
              },
              onProgress: onLogFct,
            },
            async () =>
              new ImportVmBackup({
                adapter,
                // the mounts outlive this restore, so they get their own handler and their own
                // lifecycle: `mountBackupArchiveDisk` already owns both, and validates the disk
                // path against the archive
                liveMount: {
                  mountDisk: ({ cacheSrUuid, diskPath, hostId }) =>
                    app.mountBackupArchiveDisk({ archiveId: id, cacheSrId: cacheSrUuid, diskId: diskPath, hostId }),
                  unmountDisk: mountId => app.unmountBackupArchiveDisk(mountId),
                },
                metadata,
                settings,
                srUuid: srId,
                xapi: await app.getXapi(srId),
              }).run()
          )
        })
      }

      // without a transfer to wait for, as when every disk is live mounted, the restore ends before
      // XO has seen the VM: a call right after, like starting it, would not find it
      await xapi.barrier()
      return result.id
    } finally {
      this._runningRestores.delete(rootTaskId)
    }
  }

  @decorateWith(
    debounceWithKey,
    function () {
      return this._app.config.getDuration('backups.listingDebounce')
    },
    function keyFn(remoteId, { vmId } = {}) {
      return [this, remoteId, vmId]
    }
  )
  /**
   * rejects when the listing failed, `_listVmBackupsWithBackoff()` is in charge of handling it
   *
   * the timeout must be *inside* the debounced call: a listing which never settles (it can happen
   * on NFS/SMB) would otherwise stay cached forever and each caller would pay `LISTING_TIMEOUT`
   * again
   *
   * @param {XoBackupRepository['id']} remoteId
   * @param {{ vmId?: XoVm['id'] }} [opts]
   * @returns {Promise<BackupsByVm>}
   */
  _listVmBackupsOnRemote(remoteId, opts) {
    return timeout.call(this._listVmBackupsOnRemoteUncached(remoteId, opts), LISTING_TIMEOUT)
  }

  /**
   * the next listing of this repository will replay its journal instead of waiting for the end of the
   * current refresh window
   *
   * to call after a mutation triggered by this process, so that its effect is visible at once
   *
   * also replays its journal at once for the consumers of the archives, unless that means a full listing
   *
   * @param {XoBackupRepository['id']} remoteId
   * @returns {void}
   */
  _refreshVmBackupsCache(remoteId) {
    this.#vmBackupsCache.refresh(remoteId)
    this.#resetVmBackupsListingState(remoteId)

    if (this.#vmBackupsCache.isReplayable(remoteId)) {
      // never rejects
      this._listVmBackupsWithBackoff(remoteId)
    }
  }

  /**
   * lists every enabled repository, so that the collection, and the timers which read its
   * repositories, cover all of them rather than only those a client has listed since the app started
   *
   * one after another: each listing reads the metadata of every VM of the repository, and listing
   * them in sequence also staggers their periodic rebuilds, which count from the listing
   *
   * through `_listVmBackupsWithBackoff()`, which never rejects: a repository which cannot be read is
   * left out until a client lists it
   *
   * @param {AbortSignal} signal stops the listing before the next repository
   * @returns {Promise<void>}
   */
  async #listAllVmBackupArchives(signal) {
    for (const remote of await this._app.getAllRemotes()) {
      if (signal.aborted) {
        return
      }
      if (remote.enabled) {
        await this._listVmBackupsWithBackoff(remote.id)
      }
    }
  }

  /**
   * reads, every `interval`, the repositories `getRemoteIds()` returns, for the changes this process
   * did not make: the size the merge worker rewrites after the job, or another XO sharing the
   * repository
   *
   * `VM_BACKUP_ARCHIVES_POLL_CONCURRENCY` at a time, and a tick which comes before the reads of the
   * previous one are done is skipped rather than adding its reads to theirs
   *
   * without resetting the listing state, unlike `_refreshVmBackupsCache()`: an unreachable repository
   * keeps its retry delay instead of being read on every tick
   *
   * @param {() => Array<XoBackupRepository['id']>} getRemoteIds called on each tick, and again before
   * each read, so that a repository which has left the collection since the tick is not read
   * @param {number} interval in milliseconds
   * @returns {() => void} stops it, the reads still waiting for their turn included
   */
  #pollVmBackupArchives(getRemoteIds, interval) {
    let running = false
    let stopped = false
    const timer = setInterval(async () => {
      if (running) {
        return
      }
      running = true
      try {
        await asyncEach(
          getRemoteIds(),
          async remoteId => {
            // e.g. it has been removed or disabled while it was waiting for its turn: reading it would put
            // its archives back in the collection
            if (stopped || !getRemoteIds().includes(remoteId)) {
              return
            }

            // once the debounce of the previous listing is over, the refresh window of the cache, as long
            // but started a bit later, would still skip the read
            this.#vmBackupsCache.refresh(remoteId)
            // never rejects
            await this._listVmBackupsWithBackoff(remoteId)
          },
          { concurrency: VM_BACKUP_ARCHIVES_POLL_CONCURRENCY }
        )
      } finally {
        running = false
      }
    }, interval)

    return () => {
      clearInterval(timer)
      stopped = true
    }
  }

  /**
   * removes from the journal of every enabled repository the days older than
   * `backups.journalRetention`, see `journalPurgeHorizon()`, at once and then every
   * `VM_BACKUP_JOURNALS_PURGE_INTERVAL`: at once, so that an app restarted more often than that still
   * purges them
   *
   * one repository after another, in the background: it must not compete with the backups for the
   * repositories; one which cannot be purged does not stop the others, the next purge tries it again
   *
   * a repository which does not answer within `VM_BACKUP_JOURNAL_PURGE_TIMEOUT` is left to its purge,
   * which goes on in the background; a tick which comes before the previous purge is done is skipped
   * rather than adding a purge to it
   *
   * @returns {() => void} stops it, before the next repository when a purge is running
   */
  #purgeVmBackupJournalsDaily() {
    let running = false
    let stopped = false
    const purge = async () => {
      if (running) {
        return
      }
      running = true
      try {
        for (const { enabled, id } of await this._app.getAllRemotes()) {
          if (stopped) {
            return
          }
          if (!enabled) {
            continue
          }
          try {
            const remote = await this._app.getRemoteWithCredentials(id)
            await timeout.call(
              this.#vmBackupsSource.purgeJournal(remote, journalPurgeHorizon(remote, this.#journalRetention)),
              VM_BACKUP_JOURNAL_PURGE_TIMEOUT
            )
          } catch (error) {
            logger.warn('failed to purge the backup journal', { remoteId: id, error })
          }
        }
      } catch (error) {
        logger.warn('failed to list the backup repositories', { error })
      } finally {
        running = false
      }
    }

    purge()
    const timer = setInterval(purge, VM_BACKUP_JOURNALS_PURGE_INTERVAL)

    return () => {
      clearInterval(timer)
      stopped = true
    }
  }

  /**
   * @param {XoBackupRepository['id']} remoteId
   * @param {{ vmId?: XoVm['id'] }} [opts]
   * @returns {Promise<BackupsByVm>}
   */
  async _listVmBackupsOnRemoteUncached(remoteId, { vmId } = {}) {
    const remote = await this._app.getRemoteWithCredentials(remoteId)

    const backupsByVm =
      vmId !== undefined ? await this.#vmBackupsCache.getOneVm(remote, vmId) : await this.#vmBackupsCache.get(remote)

    return serveVmBackups(backupsByVm, remoteId, vmId)
  }

  /**
   * @param {XoBackupRepository['id']} remoteId
   * @param {Error} error
   */
  _scheduleVmBackupsListingRetry(remoteId, error) {
    const retries = this._backupsListingRetry
    let state = retries[remoteId]
    if (state === undefined) {
      state = retries[remoteId] = { attempt: 0 }
    }

    const attempt = state.attempt++
    const delay = backupsListingRetryDelay(attempt)
    state.error = error
    state.nextAttemptAt = Date.now() + delay

    // warn on the first failure so that an unreachable backup repository is visible in the
    // logs, then debug to avoid flooding them while it keeps failing
    const log = attempt === 0 ? logger.warn : logger.debug
    log(`listVmBackups for remote ${remoteId} failed, not retrying before ${delay}ms`, { error })
  }

  /**
   * never rejects: a failed listing is reported as `error` so that a caller can tell it apart
   * from a remote which has no backups
   *
   * @param {XoBackupRepository['id']} remoteId
   * @param {{ vmId?: XoVm['id'] }} [opts]
   * @returns {Promise<RemoteListingResult>} `error` is set when the listing failed, took longer
   * than `LISTING_TIMEOUT`, or was skipped because the remote is in its retry delay
   */
  _listVmBackupsWithBackoff(remoteId, { vmId } = {}) {
    const state = this._backupsListingRetry[remoteId]
    if (state !== undefined && state.nextAttemptAt > Date.now()) {
      // report the failure which put this remote in its retry delay
      return Promise.resolve({ error: state.error })
    }

    ;(this._trackedVmIdsByRemote[remoteId] ??= new Set()).add(vmId)

    const promise = this._listVmBackupsOnRemote(remoteId, { vmId })

    // this promise is returned to every caller of the debounce window, even after it has settled:
    // only track its outcome once, and keep tracking it after it settles or a late caller would
    // count it a second time
    if (this._trackedBackupsListings[remoteId] !== promise) {
      this._trackedBackupsListings[remoteId] = promise
      promise.then(
        () => {
          // ignore the outcome of a listing which has been invalidated in the meantime
          if (this._trackedBackupsListings[remoteId] === promise) {
            delete this._backupsListingRetry[remoteId]
          }
        },
        error => {
          if (this._trackedBackupsListings[remoteId] === promise) {
            this._scheduleVmBackupsListingRetry(remoteId, error)
          }
        }
      )
    }

    return promise.then(
      backupsByVm => ({ backupsByVm }),
      error => ({ error })
    )
  }

  /**
   * a backup repository whose listing failed is reported as `null` so that a slow or unreachable
   * one does not prevent the others from being listed
   *
   * `vmId` narrows down the result: the repository is listed for this VM only, and cached
   * apart from the listing of the whole repository
   *
   * @param {XoBackupRepository['id'][]} remotes
   * @param {ListVmBackupsOpts} [opts]
   * @returns {Promise<Record<XoBackupRepository['id'], BackupsByVm | null>>}
   */
  async listVmBackupsNg(remotes, { _forceRefresh = false, vmId } = {}) {
    /** @type {Record<XoBackupRepository['id'], BackupsByVm | null>} */
    const backupsByVmByRemote = {}

    await asyncEach(remotes, async remoteId => {
      if (_forceRefresh) {
        this.invalidateVmBackupsListing(remoteId)
      }

      const { backupsByVm, error } = await this._listVmBackupsWithBackoff(remoteId, { vmId })

      // `null` = the listing failed, an empty object = this repository has no backups
      if (error !== undefined) {
        backupsByVmByRemote[remoteId] = null
      } else {
        backupsByVmByRemote[remoteId] = vmId === undefined ? backupsByVm : { [vmId]: backupsByVm[vmId] ?? [] }
      }
    })

    return backupsByVmByRemote
  }

  async checkVmBackupNg(backupId, srId, settings) {
    if (hasLiveMountTarget(settings?.mapVdisSrs)) {
      // the restored VM is destroyed at the end of the check, which would leave the mount behind
      throw invalidParameters('a backup health check cannot live mount a disk')
    }

    await this._app.tasks
      .create({
        name: 'VM Backup Health Check',
        objectId: backupId,
        type: 'backup.vm.healthCheck',
      })
      .run(async () => {
        const app = this._app
        const xapi = app.getXapi(srId)
        const restoredId = await this.importVmBackupNg(backupId, srId, {
          ...settings,
          additionalVmTag: 'xo:no-bak=Health Check',
          vmNamePrefix: '[Health Check] ',
        })

        const restoredVm = xapi.getObject(restoredId)
        try {
          await new HealthCheckVmBackup({
            restoredVm,
            xapi,
          }).run()
        } finally {
          await xapi.VM_destroy(restoredVm.$ref, { bypassBlockedOperation: true })
        }
      })
  }
  /**
   * drops the debounced listing of a backup repository and its retry state, so that it is listed
   * again on the next call instead of waiting for the current debounce or backoff delay
   *
   * the outcome of a listing which is still running is ignored: it no longer represents the
   * current state of the repository
   *
   * @param {XoBackupRepository['id']} remoteId
   */
  #resetVmBackupsListingState(remoteId) {
    const vmIds = this._trackedVmIdsByRemote[remoteId]
    if (vmIds !== undefined) {
      for (const vmId of vmIds) {
        this._listVmBackupsOnRemote(REMOVE_CACHE_ENTRY, remoteId, { vmId })
      }
      delete this._trackedVmIdsByRemote[remoteId]
    }
    delete this._trackedBackupsListings[remoteId]
    delete this._backupsListingRetry[remoteId]
  }

  /**
   * forgets everything known about a backup repository: its backups are read from scratch on the
   * next listing, instead of being brought up to date from its journal
   *
   * its archives stay in the collection until that listing says what changed, so a repository which
   * will not be listed again must go through `forgetVmBackupRepository()` instead, otherwise they
   * are never removed from it
   *
   * public because it is also called by the remotes mixin when a backup repository is updated
   *
   * @param {XoBackupRepository['id']} remoteId
   */
  invalidateVmBackupsListing(remoteId) {
    this.#vmBackupsCache.delete(remoteId)
    this.#resetVmBackupsListingState(remoteId)
  }

  /**
   * forgets a backup repository which will not be listed again — it has been removed or disabled —
   * and announces that its archives are gone with it
   *
   * public because it is called by the remotes mixin
   *
   * @param {XoBackupRepository['id']} remoteId
   */
  forgetVmBackupRepository(remoteId) {
    this.#vmBackupsCache.remove(remoteId)
    this.#resetVmBackupsListingState(remoteId)
  }
}
