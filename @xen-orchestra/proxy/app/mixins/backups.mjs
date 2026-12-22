import Disposable from 'promise-toolbox/Disposable'
import fromCallback from 'promise-toolbox/fromCallback'
import { asyncMap } from '@xen-orchestra/async-map'
import { compose } from '@vates/compose'
import { createLogger } from '@xen-orchestra/log'
import { decorateMethodsWith } from '@vates/decorate-with'
import { deduped } from '@vates/disposable/deduped.js'
import { DurablePartition } from '@xen-orchestra/backups/DurablePartition.mjs'
import { execFile } from 'child_process'
import { formatJournalEvents, formatVmBackups } from '@xen-orchestra/backups/formatVmBackups.mjs'
import { createRunner } from '@xen-orchestra/backups/Backup.mjs'
import { ImportVmBackup } from '@xen-orchestra/backups/ImportVmBackup.mjs'
import { Readable } from 'stream'
import { RemoteAdapter } from '@xen-orchestra/backups/RemoteAdapter.mjs'
import { RestoreMetadataBackup } from '@xen-orchestra/backups/RestoreMetadataBackup.mjs'
import { RunningBackups } from '@xen-orchestra/backups/RunningBackups.mjs'
import { runBackupWorker } from '@xen-orchestra/backups/runBackupWorker.mjs'
import { getKillDelay } from '@xen-orchestra/backups/_workerKill.mjs'
import { Xapi } from '@xen-orchestra/xapi'
import { Task } from '@vates/task'

const noop = Function.prototype

const { warn } = createLogger('xo:proxy:backups')

const runWithLogs = (runner, args, onEnd) =>
  new Readable({
    objectMode: true,
    read() {
      this._read = noop

      runner(args, log => this.push(log))
        .then(
          () => this.push(null),
          error => this.emit('error', error)
        )
        .then(onEnd)
    },
  })[Symbol.asyncIterator]()

export default class Backups {
  constructor(app) {
    this._app = app

    // clean any LVM volumes that might have not been properly
    // unmounted
    app.hooks.on('start', async () => {
      await Promise.all([fromCallback(execFile, 'losetup', ['-D']), fromCallback(execFile, 'vgchange', ['-an'])])
      await fromCallback(execFile, 'pvscan', ['--cache'])
    })

    const runningBackups = new RunningBackups()

    let run = (params, onLog) => {
      // don't change config during backup execution
      const config = app.config.get('backups')
      if (config.disableWorkers) {
        const { recordToXapi, remotes, xapis, ...rest } = params
        return createRunner({
          ...rest,

          config,

          // pass getAdapter in order to mutualize the adapter resources usage
          getAdapter: remoteId => this.getAdapter(remotes[remoteId]),

          getConnectedRecord: Disposable.factory(async function* getConnectedRecord(type, uuid) {
            const xapiId = recordToXapi[uuid]
            if (xapiId === undefined) {
              throw new Error('no XAPI associated to ' + uuid)
            }

            const xapi = yield this.getXapi(xapis[xapiId])
            return xapi.getRecordByUuid(type, uuid)
          }).bind(this),
        }).run()
      } else {
        const workerParams = {
          config,
          remoteOptions: app.config.get('remoteOptions'),
          resourceCacheDelay: app.config.getDuration('resourceCacheDelay'),
          xapiOptions: app.config.get('xapiOptions'),
          ...params,
        }
        if (onLog === undefined) {
          return runBackupWorker(workerParams)
        }
        return runningBackups.runInWorker({ params: workerParams, onLog, killDelay: getKillDelay(app.config) })
      }
    }

    const runningJobs = { __proto__: null }
    run = (run => {
      return async function (params) {
        const jobId = params.job.id
        if (jobId === undefined) {
          return run.apply(this, arguments)
        }
        if (jobId in runningJobs) {
          const error = new Error('job is already running')
          error.jobId = jobId
          throw error
        }
        runningJobs[jobId] = true
        try {
          return await run.apply(this, arguments)
        } finally {
          delete runningJobs[jobId]
        }
      }
    })(run)

    run = (run => async (params, onLog) => {
      if (onLog === undefined || !app.config.get('backups').disableWorkers) {
        return run(params, onLog)
      }

      const { job, schedule } = params
      try {
        await runningBackups.runInProcess({
          properties: {
            ...params.jobData,
            jobId: job.id,
            jobName: job.name,
            mode: job.mode,
            name: 'backup run',
            reportWhen: job.settings['']?.reportWhen,
            scheduleId: schedule.id,
          },
          onLog,
          run: () => run(params),
        })
      } catch (error) {
        // do not rethrow, everything is handled via logging
      }
    })(run)

    app.api.addMethods({
      backup: {
        abort: [
          ({ taskId, skipCleanup }) => {
            runningBackups.abort(taskId, { skipCleanup })
            return true
          },
          {
            description: 'abort a running backup job, by the id of its root task',
            params: {
              taskId: { type: 'string' },
              skipCleanup: { type: 'boolean', optional: true },
            },
          },
        ],
        deleteMetadataBackup: [
          ({ backupId, remote }) =>
            Disposable.use(this.getAdapter(remote), adapter => adapter.deleteMetadataBackup(backupId)),
          {
            description: 'delete Metadata backup',
            params: {
              backupId: { type: 'string' },
              remote: { type: 'object' },
            },
          },
        ],
        deleteVmBackup: [
          ({ filename, remote }) =>
            Disposable.use(this.getAdapter(remote), adapter => adapter.deleteVmBackup(filename)),
          {
            description: 'delete VM backup',
            params: {
              filename: { type: 'string' },
              remote: { type: 'object' },
            },
          },
        ],
        deleteVmBackups: [
          ({ filenames, remote, immediate }) =>
            Disposable.use(this.getAdapter(remote), adapter => adapter.deleteVmBackups(filenames, { immediate })),
          {
            description: 'delete VM backups',
            params: {
              filenames: { type: 'array', items: { type: 'string' } },
              remote: { type: 'object' },
              immediate: { type: 'boolean', optional: true },
            },
          },
        ],
        fetchPartitionFiles: [
          ({ disk: diskId, format, remote, partition: partitionId, paths }) =>
            Disposable.use(this.getAdapter(remote), adapter =>
              adapter.fetchPartitionFiles(diskId, partitionId, paths, format)
            ),
          {
            description: 'fetch files from partition',
            params: {
              disk: { type: 'string' },
              format: { type: 'string', default: 'zip' },
              partition: { type: 'string', optional: true },
              paths: { type: 'array', items: { type: 'string' } },
              remote: { type: 'object' },
            },
          },
        ],
        estimateVmBackupRestoreSize: [
          async ({ backupId, remote, srUuid, settings, xapi: xapiOpts }) => {
            const {
              dispose,
              value: [adapter, xapi],
            } = await Disposable.all([this.getAdapter(remote), this.getXapi(xapiOpts)])
            try {
              const metadata = await adapter.readVmBackupMetadata(backupId)
              // nothing is mounted by an estimate: `liveMount` is not needed
              return await new ImportVmBackup({ adapter, metadata, settings, srUuid, xapi }).estimateRestoreSize()
            } finally {
              await dispose()
            }
          },
          {
            description: 'estimate how much data restoring a VM backup would transfer',
            params: {
              backupId: { type: 'string' },
              remote: { type: 'object' },
              settings: { type: 'object', optional: true },
              srUuid: { type: 'string' },
              xapi: { type: 'object' },
            },
          },
        ],
        importVmBackup: [
          async ({ backupId, cacheXapi, remote, srUuid, settings, streamLogs = false, vm: vmUuid, xapi: xapiOpts }) => {
            const resources = await Disposable.all([this.getAdapter(remote), this.getXapi(xapiOpts)])
            const [adapter, xapi] = resources.value
            // `dispose` is a method: destructuring it loses `this`
            const dispose = async () => resources.dispose()

            const metadata = await adapter.readVmBackupMetadata(backupId)
            const run = () =>
              new ImportVmBackup({
                adapter,
                // a live mount outlives the restore which created it, so it cannot share the
                // resources disposed at the end of this call: `#mountDisk` takes its own and
                // releases them on unmount
                liveMount: {
                  mountDisk: ({ cacheSrUuid, diskPath, hostId, xapiLabels }) =>
                    this.#mountDisk({
                      cacheSrUuid,
                      cacheXapi,
                      diskPath,
                      hostUuid: hostId,
                      remote,
                      vmUuid,
                      xapi: xapiOpts,
                      xapiLabels,
                    }),
                  unmountDisk: mountId => app.liveMount.unmountDisk(mountId),
                },
                metadata,
                settings,
                srUuid,
                xapi,
              }).run()

            if (streamLogs) {
              return runWithLogs(
                async (args, onLog) =>
                  Task.run(
                    {
                      properties: {
                        backupId,
                        jobId: metadata.jobId,
                        name: 'restore',
                        srId: srUuid,
                        time: metadata.timestamp,
                      },
                      onProgress: onLog,
                    },
                    run
                  ).catch(() => {}), // errors are handled by logs,
                dispose
              )
            }

            try {
              return await run()
            } finally {
              await dispose()
            }
          },
          {
            description: 'create a new VM from a backup',
            params: {
              backupId: { type: 'string' },
              // connection options of the pool running this proxy, required by a cached live mount
              cacheXapi: { type: 'object', optional: true },
              remote: { type: 'object' },
              settings: { type: 'object', optional: true },
              srUuid: { type: 'string' },
              streamLogs: { type: 'boolean', optional: true },
              // uuid of this proxy's own VM, required by a cached live mount in `settings.mapVdisSrs`
              vm: { type: 'string', optional: true },
              xapi: { type: 'object' },
            },
          },
        ],
        listDiskPartitions: [
          ({ disk: diskId, remote }) =>
            Disposable.use(this.getAdapter(remote), adapter => adapter.listPartitions(diskId)),
          {
            description: 'list disk partitions',
            params: {
              disk: { type: 'string' },
              remote: { type: 'object' },
            },
          },
        ],
        listPartitionFiles: [
          ({ disk: diskId, remote, partition: partitionId, path }) =>
            Disposable.use(this.getAdapter(remote), adapter => adapter.listPartitionFiles(diskId, partitionId, path)),
          {
            description: 'list partition files',
            params: {
              disk: { type: 'string' },
              partition: { type: 'string', optional: true },
              path: { type: 'string' },
              remote: { type: 'object' },
            },
          },
        ],
        listPoolMetadataBackups: [
          async ({ remotes }) => {
            const backupsByRemote = {}
            await asyncMap(Object.entries(remotes), async ([remoteId, remote]) => {
              try {
                await Disposable.use(this.getAdapter(remote), async adapter => {
                  backupsByRemote[remoteId] = await adapter.listPoolMetadataBackups()
                })
              } catch (error) {
                warn('listPoolMetadataBackups', { error, remote })
              }
            })
            return backupsByRemote
          },
          {
            description: 'list pool metadata backups',
            params: {
              remotes: {
                type: 'object',
                additionalProperties: { type: 'object' },
              },
            },
          },
        ],
        listVmBackups: [
          async ({ remotes, vmId }) => {
            const backups = {}
            await asyncMap(Object.keys(remotes), async remoteId => {
              try {
                await Disposable.use(this.getAdapter(remotes[remoteId]), async adapter => {
                  let vmBackups
                  if (vmId !== undefined) {
                    vmBackups = { [vmId]: await adapter.listVmBackups(vmId) }
                  } else {
                    vmBackups = await adapter.listAllVmBackups()
                  }

                  backups[remoteId] = formatVmBackups(vmBackups, remoteId)
                })
              } catch (error) {
                warn('listVmBackups', { error, remote: remotes[remoteId] })
              }
            })
            return backups
          },
          {
            description: 'list VM backups',
            params: {
              remotes: {
                type: 'object',
                additionalProperties: { type: 'object' },
              },
              vmId: { type: 'string', optional: true },
            },
          },
        ],
        listVmBackupsJournal: [
          async ({ remote, remoteId, cursor, mustExist }) => {
            // unlike `listVmBackups`, a repository which could not be read must reject: the caller
            // purges its cache on failure, and would otherwise keep serving a listing it has no
            // way to refresh
            const { events, cursor: nextCursor } = await Disposable.use(this.getAdapter(remote), adapter =>
              adapter.readBackupJournalEvents(cursor, { mustExist })
            )

            return { events: formatJournalEvents(events, remoteId), cursor: nextCursor }
          },
          {
            description: 'read the backup journal of a remote, with the added and changed backups resolved',
            params: {
              remote: { type: 'object' },
              remoteId: { type: 'string' },
              cursor: { type: 'string', optional: true },
              mustExist: { type: 'boolean', optional: true },
            },
          },
        ],
        listRunningJobs: [
          () => Object.keys(runningJobs),
          {
            description: 'returns a list of running jobs',
          },
        ],
        listXoMetadataBackups: [
          async ({ remotes }) => {
            const backupsByRemote = {}
            await asyncMap(Object.entries(remotes), async ([remoteId, remote]) => {
              try {
                await Disposable.use(this.getAdapter(remote), async adapter => {
                  backupsByRemote[remoteId] = await adapter.listXoMetadataBackups()
                })
              } catch (error) {
                warn('listXoMetadataBackups', { error, remote })
              }
            })
            return backupsByRemote
          },
          {
            description: 'list XO metadata backups',
            params: {
              remotes: {
                type: 'object',
                additionalProperties: { type: 'object' },
              },
            },
          },
        ],
        mountDisk: [
          ({ cacheSr, cacheXapi, disk, host, nameLabel, remote, vm, xapi, xapiLabels = { srNameLabel: nameLabel } }) =>
            this.#mountDisk({
              cacheSrUuid: cacheSr,
              cacheXapi,
              diskPath: disk,
              hostUuid: host,
              remote,
              vmUuid: vm,
              xapi,
              xapiLabels,
            }),
          {
            description:
              'serve a disk of a backup repository as an iSCSI LUN attached to a host as an SR, read-only unless cached',
            params: {
              // uuid of the SR of a local cache VDI, requires `vm` and `cacheXapi`
              cacheSr: { type: 'string', optional: true },
              // connection options of the pool running this proxy, which holds `cacheSr`
              cacheXapi: { type: 'object', optional: true },
              disk: { type: 'string' },
              host: { type: 'string' },
              // name of the SR, superseded by `xapiLabels.srNameLabel`: still sent by older XOs
              nameLabel: { type: 'string', optional: true },
              remote: { type: 'object' },
              // uuid of this proxy's own VM, the cache VDI is plugged onto it
              vm: { type: 'string', optional: true },
              xapi: { type: 'object' },
              // `{ srNameLabel?, vdiNameLabel?, vdiNameDescription? }`, see the live mount mixin
              xapiLabels: { type: 'object', optional: true },
            },
          },
        ],
        purgeVmBackupsJournal: [
          // `before` is computed by the caller: the horizon is the one of XO, whatever the clock of this proxy
          ({ remote, before }) =>
            Disposable.use(this.getAdapter(remote), adapter => adapter.purgeBackupJournal(before)),
          {
            description: 'remove the days of the backup journal of a remote before the one of a date',
            params: {
              remote: { type: 'object' },
              // timestamp in ms
              before: { type: 'number' },
            },
          },
        ],
        restoreMetadataBackup: [
          ({ backupId, remote, xapi: xapiOptions }) =>
            Disposable.use(app.remotes.getHandler(remote), xapiOptions && this.getXapi(xapiOptions), (handler, xapi) =>
              runWithLogs(
                async (args, onLog) =>
                  Task.run(
                    {
                      properties: {
                        name: 'metadataRestore',
                        metadata: JSON.parse(String(await handler.readFile(`${backupId}/metadata.json`))),
                      },
                      onProgress: onLog,
                    },
                    () =>
                      new RestoreMetadataBackup({
                        backupId,
                        handler,
                        xapi,
                      }).run()
                  ).catch(() => {}) // errors are handled by logs
              )
            ),
          {
            description: 'restore a metadata backup',
            params: {
              backupId: { type: 'string' },
              remote: { type: 'object' },
              xapi: { type: 'object', optional: true },
            },
          },
        ],
        run: [
          ({ streamLogs = false, ...rest }) => (streamLogs ? runWithLogs(run, rest) : run(rest)),
          {
            description: 'run a backup job',
            params: {
              job: { type: 'object' },
              remotes: { type: 'object' },
              schedule: { type: 'object' },
              xapis: { type: 'object', optional: true },
              jobData: { type: 'object', optional: true },
              recordToXapi: { type: 'object', optional: true },
              streamLogs: { type: 'boolean', optional: true },
            },
          },
        ],
        unmountDisk: [
          ({ id }) => app.liveMount.unmountDisk(id),
          {
            description: 'detach a disk mounted by mountDisk and stop serving it',
            params: {
              id: { type: 'string' },
            },
          },
        ],
      },
    })

    const durablePartition = new DurablePartition()
    app.hooks.once('stop', () => durablePartition.flushAll())

    app.api.addMethods({
      backup: {
        mountPartition: [
          async ({ disk, partition, remote }) =>
            Disposable.use(this.getAdapter(remote), adapter => durablePartition.mount(adapter, disk, partition)),
          {
            description: 'mount a partition',
            params: {
              disk: { type: 'string' },
              partition: { type: 'string', optional: true },
              remote: { type: 'object' },
            },
          },
        ],
        unmountPartition: [
          async ({ path }) => durablePartition.unmount(path),
          {
            description: 'unmount a partition',
            params: {
              path: { type: 'string' },
            },
          },
        ],
      },
    })
  }

  /**
   * Serve a disk of a backup repository as an iSCSI LUN and attach it, as an SR, to a host of the
   * pool `xapiOpts` points at. Read-only, unless it is cached.
   *
   * The adapter and the XAPI connection are acquired here but released by the unmount, not by the
   * call which created the mount: the mount outlives it and needs both until it is torn down —
   * the handler to serve every read, the XAPI connection to forget the SR.
   *
   * @param {object} params
   * @param {string} params.diskPath - path of the disk on the backup repository
   * @param {string} params.hostUuid - uuid of the host the disk is attached to
   * @param {object} params.remote - backup repository holding the disk
   * @param {object} params.xapi - connection options of the pool owning `hostUuid`
   * @param {string} [params.cacheSrUuid] - SR of a local cache VDI, requires `vmUuid` and `cacheXapi`
   * @param {object} [params.cacheXapi] - connection options of the pool running this proxy, which
   * holds `cacheSrUuid`: it may not be the pool owning `hostUuid`
   * @param {string} [params.vmUuid] - uuid of this proxy's own VM
   * @param {object} [params.xapiLabels] - names of the SR and of the VDI shown to the user
   */
  async #mountDisk({
    cacheSrUuid,
    cacheXapi: cacheXapiOpts,
    diskPath,
    hostUuid,
    remote,
    vmUuid,
    xapi: xapiOpts,
    xapiLabels,
  }) {
    const resources = [this.getAdapter(remote), this.getXapi(xapiOpts)]
    if (cacheXapiOpts !== undefined) {
      resources.push(this.getXapi(cacheXapiOpts))
    }
    const disposable = await Disposable.all(resources)
    const [adapter, xapi, cacheXapi] = disposable.value
    // `dispose` is a method: destructuring it loses `this`, and the live mount mixin calls
    // `release` on its own, long after this method returned
    const dispose = async () => disposable.dispose()
    try {
      return await this._app.liveMount.mountDisk({
        cacheSrUuid,
        cacheXapi,
        diskPath,
        handler: adapter.handler,
        hostRef: await xapi.call('host.get_by_uuid', hostUuid),
        release: dispose,
        vmUuid,
        xapi,
        xapiLabels,
      })
    } catch (error) {
      // the task of the restore carries the error: this log tells which proxy and which disk
      warn('failed to live mount a disk', { cacheSrUuid, diskPath, error, hostUuid })
      try {
        await dispose()
      } catch (disposeError) {
        // never let the cleanup hide the error of the mount
        warn('failed to release the resources of a failed live mount', { diskPath, error: disposeError })
      }
      throw error
    }
  }

  *getAdapter(remote) {
    const app = this._app
    return new RemoteAdapter(yield app.remotes.getHandler(remote), {
      debounceResource: app.debounceResource.bind(app),
      dirMode: app.config.get('backups.dirMode'),
      useGetDiskLegacy: app.config.getOptional('backups.useGetDiskLegacy'),
    })
  }

  async *getXapi({ credentials: { username: user, password }, ...opts }) {
    const xapi = new Xapi({
      ...this._app.config.get('xapiOptions'),
      ...opts,
      auth: {
        user,
        password,
      },
    })

    await xapi.connect()
    try {
      await xapi.objectsFetched

      yield xapi
    } finally {
      await xapi.disconnect()
    }
  }
}

decorateMethodsWith(Backups, {
  getAdapter: compose({ right: true }, [
    // FIXME: invalidate cache on remote option change
    [
      compose,
      function (resource) {
        return this._app.debounceResource(resource)
      },
    ],
    [deduped, remote => [remote.url]],
    Disposable.factory,
  ]),
  getXapi: compose({ right: true }, [
    // FIXME: invalidate cache on remote option change
    [
      compose,
      function (resource) {
        return this._app.debounceResource(resource)
      },
    ],
    [deduped, xapi => [xapi.url]],
    Disposable.factory,
  ]),
})
