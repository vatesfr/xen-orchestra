import {
  Body,
  Example,
  Extension,
  Get,
  Middlewares,
  Path,
  Post,
  Query,
  Request,
  Response,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa'
import { inject } from 'inversify'
import { provide } from 'inversify-binding-decorators'
import type { Readable } from 'node:stream'
import { json, type Request as ExRequest } from 'express'
import { forbiddenOperation, invalidParameters as invalidParametersError, noSuchObject } from 'xo-common/api-errors.js'
import type {
  AnyXoBackupArchive,
  BackupArchiveDiskMount,
  XoBackupDiskPartition,
  XoBackupRepository,
  XoConfigBackupArchive,
  XoHost,
  XoPool,
  XoPoolBackupArchive,
  XoSr,
  XoVm,
  XoVmBackupArchive,
} from '@vates/types'

import {
  asynchronousActionResp,
  badRequestResp,
  createdResp,
  featureUnauthorized,
  forbiddenOperationResp,
  invalidParameters,
  noContentResp,
  notFoundResp,
  unauthorizedResp,
  Unbrand,
} from '../open-api/common/response.common.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import { XoController } from '../abstract-classes/xo-controller.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import {
  backupArchive,
  backupArchiveDiskMount,
  backupArchiveDiskPartitions,
  backupArchiveFiles,
  backupArchiveIds,
  partialBackupArchives,
  restoredVmId,
} from '../open-api/oa-examples/backup-archive.oa-example.mjs'
import { taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import type { AuthenticatedRequest, SendObjects } from '../helpers/helper.type.mjs'
import { BASE_URL } from '../helpers/utils.helper.mjs'
import { BACKUP_ARCHIVE_TYPES, BackupArchiveService, type BackupArchiveType } from './backup-archive.service.mjs'
import type {
  DeleteBackupArchivesBody,
  HealthCheckBody,
  MountLiveDiskBody,
  RestoreVmBody,
} from './backup-archive.type.mjs'
import { acl, autoBindService } from '../middlewares/acl.middleware.mjs'

// MIME type of the archive streamed by the file-download routes, by requested format.
const DOWNLOAD_CONTENT_TYPES = {
  tgz: 'application/gzip',
  zip: 'application/zip',
} as const

type RestoreVmSettings = NonNullable<Parameters<BackupArchiveService['restoreVm']>[2]>

// ids of the SRs a restore writes to, for the ACL middleware: it runs before the body is validated,
// hence the defensive reads
function getRestoreSrIds({ req }: { req: AuthenticatedRequest }) {
  const srIds: unknown[] = [req.body?.srId]
  for (const target of Object.values<Record<string, unknown> | null>(req.body?.targetByDiskUuid ?? {})) {
    srIds.push(target?.srId, target?.cacheSrId)
  }
  return srIds as XoSr['id'][]
}

/**
 * Id of the pool whose database `restore_pool_metadata` overwrites: `poolId`, or else the pool the archive was
 * backed up from, whose UUID is in the id of the archive (`<BR>/xo-pool-metadata-backups/<schedule>/<pool>/<date>`).
 *
 * The archive privilege is checked first: an id that is not a pool metadata archive is not found before this runs.
 */
function getRestorePoolId({ req }: { req: AuthenticatedRequest }) {
  return (req.body?.poolId ?? String(req.params.id).split('/')[3]) as XoPool['id']
}

/**
 * Ids of the archives on which `POST /backup-archives/actions/delete` checks the privileges of the user.
 *
 * - administrators need no privilege: skip the lookup, which lists the backup repository
 * - the body is validated by tsoa after the middlewares, so `ids` may not be an array yet: check nothing, tsoa
 *   then rejects the body with a 422 before the deletion
 */
export function getArchiveIdsToCheckForDeletion({
  req,
  restApi,
}: {
  req: AuthenticatedRequest
  restApi: RestApi
}): AnyXoBackupArchive['id'][] {
  return restApi.getCurrentUser().permission !== 'admin' && Array.isArray(req.body?.ids) ? req.body.ids : []
}

@Route('backup-archives')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('backup-archives')
@provide(BackupArchiveController)
export class BackupArchiveController extends XoController<AnyXoBackupArchive> {
  #backupArchiveService: BackupArchiveService

  constructor(
    @inject(RestApi) restApi: RestApi,
    @inject(BackupArchiveService) backupArchiveService: BackupArchiveService
  ) {
    super('backup-archive', restApi)
    this.#backupArchiveService = backupArchiveService
  }

  async getAllCollectionObjects({
    backupRepositories = [],
    types = BACKUP_ARCHIVE_TYPES,
  }: {
    backupRepositories?: (XoBackupRepository['id'] | '*')[]
    types?: readonly BackupArchiveType[]
  } = {}): Promise<AnyXoBackupArchive[]> {
    const backupRepositoryIds: XoBackupRepository['id'][] = []

    if (backupRepositories.includes('*')) {
      const allBackupRepositories = await this.restApi.xoApp.getAllRemotes()
      allBackupRepositories.forEach(br => backupRepositoryIds.push(br.id))
    } else {
      for (const brId of backupRepositories) {
        const br = await this.restApi.xoApp.getRemote(brId as XoBackupRepository['id'])
        backupRepositoryIds.push(br.id)
      }
    }

    return this.#backupArchiveService.listBackupArchives(backupRepositoryIds, types)
  }

  getCollectionObject(id: AnyXoBackupArchive['id']): Promise<AnyXoBackupArchive> {
    return this.#backupArchiveService.getBackupArchive(id)
  }

  /**
   * Returns all backup archives that match the following privilege:
   * - resource: backup-archive, action: read
   *
   * You can use the alias "*" in "backup-repository" to select all backup repositories.
   *
   * Archives of every type (`xo-vm-backup`, `xo-config-backup` and `xo-pool-metadata-backup`) are returned
   * unless "type" restricts them. Only the requested types are read from the backup repositories.
   *
   * The fields depend on the type, and "filter" drops every archive that does not have the field it tests:
   * - all types: `id`, `type`, `backupRepository`, `jobId`, `scheduleId`, `timestamp`
   *   (e.g. `timestamp:>1735689600000`, `jobId:<job id>`)
   * - `xo-vm-backup` only: `vm`, `disks`, `mode`, `size`, `withMemory`, `isImmutable`
   *   (e.g. `disks:length:>0` for archives with at least one disk, `mode:delta`, `vm:uuid:<VM uuid>`)
   * - `xo-config-backup` and `xo-pool-metadata-backup` only: `jobName`, `scheduleName`
   * - `xo-pool-metadata-backup` only: `pool`, `poolMaster` (e.g. `pool:uuid:<pool uuid>`)
   *
   * @example backupRepositories ["c4284e12-37c9-7967-b9e8-83ef229c3e03", "1af95910-01b4-4e87-9c2f-d895cafe0776"]
   * @example types ["xo-vm-backup", "xo-config-backup"]
   * @example fields "id,type,backupRepository,timestamp"
   * @example filter "timestamp:>1735689600000"
   * @example limit 42
   */
  @Example(backupArchiveIds)
  @Example(partialBackupArchives)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  @Response(notFoundResp.status, notFoundResp.description)
  async getBackupArchives(
    @Request() req: ExRequest,
    @Query('backup-repository') backupRepositories?: string[],
    @Query('type') types?: BackupArchiveType[],
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<AnyXoBackupArchive>>> {
    const backupArchives = await this.getObjects({ backupRepositories, types, filter })
    return this.sendObjects(Object.values(backupArchives), req, {
      limit,
      privilege: { action: 'read', resource: 'backup-archive' },
    })
  }

  /**
   * Required privilege:
   * - resource: backup-archive, action: read
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   */
  @Example(backupArchive)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      action: 'read',
      objectId: 'params.id',
      getObject: autoBindService(BackupArchiveService, 'getBackupArchive'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async getBackupArchive(@Path() id: string): Promise<Unbrand<AnyXoBackupArchive>> {
    const backupArchive = await this.getObject(id as AnyXoBackupArchive['id'])
    return backupArchive
  }

  /**
   * Restricted to administrators.
   *
   * Serve one disk of this archive as a read-only iSCSI LUN and attach it to a host as an SR, so its
   * content is readable without being restored. Nothing is copied: the disk is read from the backup
   * repository on demand.
   *
   * The returned `id` is the `liveDiskId` to pass to `POST {id}/live_disks/{liveDiskId}/actions/unmount`.
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example body {
   *  "diskId": "/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/vdis/8b650248-ddd6-4188-ad8b-c0502865ac6c/f1f3c902-dcaa-4ec6-943e-6162c9d85fb2/20250801T080832Z.vhd",
   *  "hostId": "b61a5c92-700e-4966-a13b-00633f03eea8"
   * }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/mount_live_disk')
  @Middlewares(json())
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response<BackupArchiveDiskMount>(createdResp.status, createdResp.description, backupArchiveDiskMount)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  mountLiveDisk(
    @Path() id: string,
    @Body() body: MountLiveDiskBody,
    @Query() sync?: boolean
  ): CreateActionReturnType<BackupArchiveDiskMount> {
    const archiveId = id as XoVmBackupArchive['id']

    const action = () =>
      this.restApi.xoApp.mountBackupArchiveDisk({
        archiveId,
        diskId: body.diskId,
        hostId: body.hostId as XoHost['id'],
      })

    return this.createAction<BackupArchiveDiskMount>(action, {
      sync,
      statusCode: createdResp.status,
      taskProperties: { name: 'mount backup archive disk', objectId: archiveId, params: body },
    })
  }

  /**
   * Restricted to administrators.
   *
   * Detach a disk mounted by `POST {id}/actions/mount_live_disk`: the SR is unplugged and forgotten, and the
   * iSCSI target is stopped.
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example liveDiskId "6b1f0e9c2a7d4f83b5c1d9e0a4f76b28"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/live_disks/{liveDiskId}/actions/unmount')
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  unmountLiveDisk(
    @Path() id: string,
    @Path() liveDiskId: string,
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const archiveId = id as XoVmBackupArchive['id']
    // the mount is addressed by its own id, so the archive in the path is only
    // trustworthy once checked against the one the mount was created for
    const { archiveId: ownerArchiveId } = this.restApi.xoApp.getBackupArchiveDiskMountOwner(liveDiskId)
    if (ownerArchiveId !== archiveId) {
      throw noSuchObject(liveDiskId, 'backup-archive-live-disk')
    }

    const action = () => this.restApi.xoApp.unmountBackupArchiveDisk(liveDiskId)

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'unmount backup archive disk',
        objectId: archiveId,
        params: { liveDiskId },
      },
    })
  }

  /**
   * Returns the list of partitions of a disk in a backup archive.
   * Returns an empty array for disks without a partition table (use the files endpoints directly).
   *
   * Required privileges:
   * - resource: backup-archive, action: mount
   * - resource: backup-archive, action: read
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example diskId "/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/vdis/8b650248-ddd6-4188-ad8b-c0502865ac6c/f1f3c902-dcaa-4ec6-943e-6162c9d85fb2/20250801T080832Z.vhd"
   */
  @Example(backupArchiveDiskPartitions)
  @Extension('x-mcp-exposure', 'deny')
  @Get('{id}/disks/{diskId}/partitions')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      actions: ['mount', 'read'],
      objectId: 'params.id',
      getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async getBackupArchiveDiskPartitions(@Path() id: string, @Path() diskId: string): Promise<XoBackupDiskPartition[]> {
    return this.#backupArchiveService.listPartitions(id as XoVmBackupArchive['id'], diskId)
  }

  // tsoa route-collision check (checkForPathParamSignatureDuplicates) is declaration-order
  // sensitive: a `…/files.{format}` route declared AFTER the plain `…/files` route is wrongly
  // flagged as overlapping (it does a startsWith, not an equality, on the last segment). So each
  // `.{format}` download route MUST stay declared before its plain listing sibling. Do not reorder.

  /**
   * Downloads the selected files from a partition of a backup archive disk as a tgz or zip archive.
   * Symbolic links are not supported: a path going through one is refused, and the links found while
   * walking a directory are skipped.
   *
   * Required privileges:
   * - resource: backup-archive, action: mount
   * - resource: backup-archive, action: read
   * - resource: backup-archive, action: export
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example diskId "/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/vdis/8b650248-ddd6-4188-ad8b-c0502865ac6c/f1f3c902-dcaa-4ec6-943e-6162c9d85fb2/20250801T080832Z.vhd"
   * @example partitionId "6c2d1b4a-0f3e-4c8d-9a1b-2e5f7c9d0a3b"
   * @example paths ["/etc/passwd", "/etc/hosts"]
   */
  @Extension('x-mcp-exposure', 'deny')
  @Get('{id}/disks/{diskId}/partitions/{partitionId}/files.{format}')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      actions: ['mount', 'read', 'export'],
      objectId: 'params.id',
      getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @SuccessResponse(200, 'Download started', 'application/octet-stream')
  async downloadBackupArchivePartitionFiles(
    @Request() req: ExRequest,
    @Path() id: string,
    @Path() diskId: string,
    @Path() partitionId: string,
    @Path() format: 'tgz' | 'zip',
    @Query() paths: string[]
  ): Promise<Readable> {
    const { stream, filename } = await this.#backupArchiveService.fetchFiles({
      archiveId: id as XoVmBackupArchive['id'],
      diskId,
      partitionId,
      paths,
      format,
    })
    this.setHeader('content-type', DOWNLOAD_CONTENT_TYPES[format])
    this.setHeader('content-disposition', `attachment; filename="${filename}"`)
    req.on('close', () => stream.destroy())
    return stream
  }

  /**
   * Returns the list of files at the given path inside a partition of a backup archive disk.
   * Symbolic links are not supported: a path going through one is refused, and the links found while
   * walking a directory are skipped.
   *
   * Required privileges:
   * - resource: backup-archive, action: mount
   * - resource: backup-archive, action: read
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example diskId "/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/vdis/8b650248-ddd6-4188-ad8b-c0502865ac6c/f1f3c902-dcaa-4ec6-943e-6162c9d85fb2/20250801T080832Z.vhd"
   * @example partitionId "6c2d1b4a-0f3e-4c8d-9a1b-2e5f7c9d0a3b"
   * @example path "/etc"
   */
  @Example(backupArchiveFiles)
  @Extension('x-mcp-exposure', 'deny')
  @Get('{id}/disks/{diskId}/partitions/{partitionId}/files')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      actions: ['mount', 'read'],
      objectId: 'params.id',
      getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async getBackupArchivePartitionFiles(
    @Path() id: string,
    @Path() diskId: string,
    @Path() partitionId: string,
    @Query() path?: string
  ): Promise<{ name: string; isFile: boolean; size?: number }[]> {
    const rawFiles = await this.#backupArchiveService.listFiles(
      id as XoVmBackupArchive['id'],
      diskId,
      partitionId,
      path ?? '/'
    )
    return Object.entries(rawFiles).map(([name, info]) => ({
      name,
      isFile: !name.endsWith('/'),
      size: info?.size,
    }))
  }

  /**
   * Downloads the selected files from a bare disk (no partition table) of a backup archive as a tgz or zip archive.
   * Symbolic links are not supported: a path going through one is refused, and the links found while
   * walking a directory are skipped.
   *
   * Required privileges:
   * - resource: backup-archive, action: mount
   * - resource: backup-archive, action: read
   * - resource: backup-archive, action: export
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example diskId "/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/vdis/8b650248-ddd6-4188-ad8b-c0502865ac6c/f1f3c902-dcaa-4ec6-943e-6162c9d85fb2/20250801T080832Z.vhd"
   * @example paths ["/etc/passwd"]
   */
  @Extension('x-mcp-exposure', 'deny')
  @Get('{id}/disks/{diskId}/files.{format}')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      actions: ['mount', 'read', 'export'],
      objectId: 'params.id',
      getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @SuccessResponse(200, 'Download started', 'application/octet-stream')
  async downloadBackupArchiveDiskFiles(
    @Request() req: ExRequest,
    @Path() id: string,
    @Path() diskId: string,
    @Path() format: 'tgz' | 'zip',
    @Query() paths: string[]
  ): Promise<Readable> {
    const { stream, filename } = await this.#backupArchiveService.fetchFiles({
      archiveId: id as XoVmBackupArchive['id'],
      diskId,
      paths,
      format,
    })
    this.setHeader('content-type', DOWNLOAD_CONTENT_TYPES[format])
    this.setHeader('content-disposition', `attachment; filename="${filename}"`)
    req.on('close', () => stream.destroy())
    return stream
  }

  /**
   * Returns the list of files at the given path on a bare disk (no partition table) of a backup archive.
   * Symbolic links are not supported: a path going through one is refused, and the links found while
   * walking a directory are skipped.
   *
   * Required privileges:
   * - resource: backup-archive, action: mount
   * - resource: backup-archive, action: read
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example diskId "/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/vdis/8b650248-ddd6-4188-ad8b-c0502865ac6c/f1f3c902-dcaa-4ec6-943e-6162c9d85fb2/20250801T080832Z.vhd"
   * @example path "/etc"
   */
  @Example(backupArchiveFiles)
  @Extension('x-mcp-exposure', 'deny')
  @Get('{id}/disks/{diskId}/files')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      actions: ['mount', 'read'],
      objectId: 'params.id',
      getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async getBackupArchiveDiskFiles(
    @Path() id: string,
    @Path() diskId: string,
    @Query() path?: string
  ): Promise<{ name: string; isFile: boolean; size?: number }[]> {
    const rawFiles = await this.#backupArchiveService.listFiles(
      id as XoVmBackupArchive['id'],
      diskId,
      undefined,
      path ?? '/'
    )
    return Object.entries(rawFiles).map(([name, info]) => ({
      name,
      isFile: !name.endsWith('/'),
      size: info?.size,
    }))
  }

  /**
   * Required privileges:
   * - resource: backup-archive, action: health-check
   * - resource: backup-archive, action: read
   * - resource: sr, action: import:vm (on `srId`)
   *
   * Runs a health check on this archive: the VM is restored on the given SR, started, and the check
   * waits for it to report its guest tools (and the result of its health check script, if the VM has
   * the `xo-backup-health-check-xenstore` tag). The restored VM is destroyed afterwards.
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example body {
   *  "srId": "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/health_check')
  @Middlewares([
    json(),
    // the archive is restored as a VM on the SR for the duration of the check
    acl([
      {
        resource: 'backup-archive',
        actions: ['health-check', 'read'],
        objectId: 'params.id',
        getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
      },
      { resource: 'sr', action: 'import:vm', objectId: 'body.srId' },
    ]),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(featureUnauthorized.status, featureUnauthorized.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  healthCheckBackupArchive(
    @Path() id: string,
    @Body() body: HealthCheckBody,
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const archiveId = id as XoVmBackupArchive['id']

    const action = async () => {
      await this.restApi.xoApp.checkFeatureAuthorization('BACKUP.HEALTHCHECK')
      await this.restApi.xoApp.checkVmBackupNg(archiveId, body.srId as XoSr['id'])
    }

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: { name: 'health check backup archive', objectId: archiveId, params: body },
    })
  }

  /**
   * Restore a VM backup archive on an SR, as a new VM. Only a VM backup archive can be restored this way.
   *
   * By default every disk is copied onto `srId`. On an incremental backup, use `targetByDiskUuid` to copy
   * a disk onto another SR, to live mount it or to leave it out of the restored VM.
   *
   * Returns the id of the restored VM. The VM is not started.
   *
   * Required privileges:
   * - resource: backup-archive, action: restore:vm
   * - resource: backup-archive, action: read
   * - resource: sr, action: import:vm (on `srId`, and on every `srId` of `targetByDiskUuid`)
   *
   * Live mounting a disk is restricted to administrators.
   *
   * @example id "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   * @example body { "srId": "c4284e12-37c9-7967-b9e8-83ef229c3e03", "newMacAddresses": true }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/restore_vm')
  @Middlewares([
    json(),
    acl([
      {
        resource: 'backup-archive',
        actions: ['restore:vm', 'read'],
        objectId: 'params.id',
        getObject: autoBindService(BackupArchiveService, 'getVmBackupArchive'),
      },
      { resource: 'sr', action: 'import:vm', objectIds: getRestoreSrIds },
    ]),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response<{ id: Unbrand<XoVm>['id'] }>(createdResp.status, createdResp.description, restoredVmId)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async restoreVm(
    @Path() id: string,
    @Body() body: RestoreVmBody,
    @Query() sync?: boolean
  ): CreateActionReturnType<{ id: Unbrand<XoVm>['id'] }> {
    const archiveId = id as XoVmBackupArchive['id']
    const { srId, targetByDiskUuid, ...settings } = body

    // same restriction as mount_live_disk: no privilege covers plugging a backup disk on a host
    if (
      this.restApi.getCurrentUser().permission !== 'admin' &&
      Object.values(targetByDiskUuid ?? {}).some(target => target.type === 'live-mount')
    ) {
      throw forbiddenOperation('restore VM backup archive', 'only an administrator can live mount a disk')
    }

    // fail with a 404 instead of a failed task when the archive or the target SR does not exist
    const archive = await this.#backupArchiveService.getVmBackupArchive(archiveId)
    this.restApi.getObject<XoSr>(srId as XoSr['id'], 'SR')
    const mapVdisSrs = targetByDiskUuid && this.#getMapVdisSrs(archive, targetByDiskUuid)

    const action = async () => {
      const vmId = await this.#backupArchiveService.restoreVm(archiveId, srId as XoSr['id'], {
        ...settings,
        ...(mapVdisSrs && { mapVdisSrs }),
      })
      if (sync) {
        this.setHeader('Location', `${BASE_URL}/vms/${vmId}`)
      }

      return { id: vmId }
    }

    return this.createAction<{ id: Unbrand<XoVm>['id'] }>(action, {
      sync,
      statusCode: createdResp.status,
      taskProperties: { name: 'restore VM backup archive', objectId: archiveId, params: body },
    })
  }

  // Checks the disk map against the archive and the known SRs and hosts, and returns it as expected
  // by the restore. Without this, a wrong entry only fails once the task runs, and an unknown disk
  // is silently restored on `srId`.
  #getMapVdisSrs(
    archive: XoVmBackupArchive,
    targetByDiskUuid: NonNullable<RestoreVmBody['targetByDiskUuid']>
  ): RestoreVmSettings['mapVdisSrs'] {
    const targets = Object.entries(targetByDiskUuid)
    if (archive.mode === 'full' && targets.length > 0) {
      throw invalidParametersError('targetByDiskUuid is not supported by a full backup: every disk is restored on srId')
    }

    const getSrId = (id: string) => this.restApi.getObject<XoSr>(id as XoSr['id'], 'SR').id
    const mapVdisSrs: NonNullable<RestoreVmSettings['mapVdisSrs']> = {}
    const liveMountHostIds = new Set<XoHost['id']>()
    for (const [diskId, target] of targets) {
      if (!archive.disks.some(disk => disk.uuid === diskId)) {
        throw invalidParametersError(`disk ${diskId} is not part of the backup archive ${archive.id}`)
      }

      if (target.type === 'restore') {
        mapVdisSrs[diskId] = { type: 'restore', ...(target.srId !== undefined && { sr: getSrId(target.srId) }) }
      } else if (target.type === 'live-mount') {
        const host = this.restApi.getObject<XoHost>(target.hostId as XoHost['id'], 'host').id
        liveMountHostIds.add(host)
        mapVdisSrs[diskId] = {
          type: 'live-mount',
          host,
          ...(target.cacheSrId !== undefined && { cacheSr: getSrId(target.cacheSrId) }),
        }
      } else {
        mapVdisSrs[diskId] = { type: 'ignore' }
      }
    }

    if (liveMountHostIds.size > 1) {
      throw invalidParametersError('every live mounted disk of a restore must use the same host')
    }

    return mapVdisSrs
  }

  /**
   * Delete one or more backup archives, of any type.
   *
   * Other archives of the same chains remain restorable.
   *
   * For an administrator, an archive that no longer exists counts as deleted, so the same request can be sent
   * again after a failure. Other users get a 404 for it.
   *
   * Required privilege on each archive:
   * - resource: backup-archive, action: delete
   *
   * @example body {
   *  "ids": [
   *    "231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json"
   *  ]
   * }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('actions/delete')
  @Middlewares([
    json(),
    acl({
      resource: 'backup-archive',
      action: 'delete',
      objectIds: getArchiveIdsToCheckForDeletion,
      getObject: autoBindService(BackupArchiveService, 'getBackupArchive'),
    }),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  deleteBackupArchives(@Body() body: DeleteBackupArchivesBody, @Query() sync?: boolean): CreateActionReturnType<void> {
    const action = () =>
      this.#backupArchiveService.deleteBackupArchives(body.ids as AnyXoBackupArchive['id'][], {
        immediate: body.immediate,
      })

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: { name: 'delete backup archives', objectId: undefined, params: body },
    })
  }

  /**
   * Required privileges:
   * - resource: backup-archive, action: restore:xo-config
   *
   * An XO config archive holds the users of this Xen Orchestra: a user allowed to restore one can
   * make itself administrator. Only grant `restore:xo-config`, or `*` on `backup-archive`, to
   * trusted users.
   *
   * Only XO config archives (`type: xo-config-backup`) are accepted, any other archive is not found.
   *
   * Import the configuration saved in this archive (users, groups, servers, backup repositories,
   * jobs, settings…) into this Xen Orchestra. The import is a merge: each entry of the archive
   * overwrites the current entry that has the same id, and the entries created after the backup are
   * kept. Back up the current configuration first if needed.
   *
   * A current user that has the same `email` or `username` as a user of the archive but another id
   * is deleted. If it is the user of this request, its session ends and the task of an asynchronous
   * call may no longer be readable: prefer `sync=true`.
   *
   * The import is not atomic: if a section of the archive cannot be imported, the request fails and
   * the sections imported before it stay applied.
   *
   * @example id "1af95910-01b4-4e87-9c2f-d895cafe0776/xo-config-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/20250918T132942Z"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/restore_xo_config')
  @Middlewares(
    acl({
      resource: 'backup-archive',
      action: 'restore:xo-config',
      objectId: 'params.id',
      // any other archive is not found before the privileges are checked
      getObject: autoBindService(BackupArchiveService, 'getConfigBackupArchive'),
    })
  )
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async restoreXoConfig(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const archiveId = id as XoConfigBackupArchive['id']
    // fail with a 404 instead of a failed task when this is not an existing XO config archive
    await this.#backupArchiveService.getConfigBackupArchive(archiveId)

    const action = () => this.#backupArchiveService.restoreXoConfig(archiveId)

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: { name: 'restore XO config', objectId: archiveId },
    })
  }

  /**
   * Required privileges:
   * - resource: backup-archive, action: restore:pool-metadata
   * - resource: pool, action: restore-metadata, on the pool whose database is overwritten
   *
   * Only pool metadata archives (`type: xo-pool-metadata-backup`) are accepted, any other archive
   * is not found.
   *
   * Restore the database of a pool (XAPI metadata: hosts, VMs, storage repositories, networks…)
   * from this archive. The current database of the pool is overwritten.
   *
   * By default, the metadata are restored on the pool they were backed up from, which must be
   * connected to this Xen Orchestra. Pass `poolId` to restore them on another pool, for instance
   * after the hosts have been reinstalled: its database is overwritten with the one of the archive,
   * whatever pool it comes from.
   *
   * @example id "1af95910-01b4-4e87-9c2f-d895cafe0776/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250918T132942Z"
   * @example body { "poolId": "355ee47d-ff4c-4924-3db2-fd86ae629676" }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/restore_pool_metadata')
  @Middlewares([
    json(),
    acl([
      {
        resource: 'backup-archive',
        action: 'restore:pool-metadata',
        objectId: 'params.id',
        // any other archive is not found before the privileges are checked
        getObject: autoBindService(BackupArchiveService, 'getPoolBackupArchive'),
      },
      { resource: 'pool', action: 'restore-metadata', objectId: getRestorePoolId },
    ]),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async restorePoolMetadata(
    @Path() id: string,
    @Body() body?: { poolId?: string },
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const archiveId = id as XoPoolBackupArchive['id']
    const poolId = body?.poolId as XoPool['id'] | undefined
    // fail with a 404 instead of a failed task when the archive or the target pool does not exist
    const archive = await this.#backupArchiveService.getPoolBackupArchive(archiveId)
    this.restApi.getObject<XoPool>(poolId ?? (archive.pool.uuid as XoPool['id']), 'pool')

    const action = () => this.#backupArchiveService.restorePoolMetadata(archiveId, poolId)

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: { name: 'restore pool metadata', objectId: archiveId, params: body },
    })
  }
}
