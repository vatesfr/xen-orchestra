import {
  AnyXoBackupJob,
  XoVmBackupJob,
  XoMetadataBackupJob,
  XoMirrorBackupJob,
  AnyXoLog,
  XoBackupLog,
  XoMessage,
} from '@vates/types'
import { createLogger } from '@xen-orchestra/log'
import { inject } from 'inversify'
import { noSuchObject } from 'xo-common/api-errors.js'
import {
  Body,
  Delete,
  Deprecated,
  Example,
  Extension,
  Get,
  Hidden,
  Middlewares,
  Patch,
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
import { json, type Request as ExRequest, type Response as ExResponse } from 'express'
import { provide } from 'inversify-binding-decorators'

import { acl, autoBindService } from '../middlewares/acl.middleware.mjs'
import { backupLog, backupLogIds, partialBackupLogs } from '../open-api/oa-examples/backup-log.oa-example.mjs'
import { BackupLogService } from '../backup-logs/backup-log.service.mjs'
import {
  badRequestResp,
  createdResp,
  forbiddenOperationResp,
  invalidParameters,
  noContentResp,
  notFoundResp,
  unauthorizedResp,
  Unbrand,
} from '../open-api/common/response.common.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { BASE_URL, limitAndFilterArray } from '../helpers/utils.helper.mjs'
import type {
  CreateBackupJobBody,
  UnbrandAnyXoBackupJob,
  UpdateBackupJobBody,
  UnbrandXoMetadataBackupJob,
  UnbrandXoMirrorBackupJob,
  UnbrandXoVmBackupJob,
} from './backup-job.type.mjs'
import { SendObjects } from '../helpers/helper.type.mjs'
import { XoController } from '../abstract-classes/xo-controller.mjs'
import {
  backupJobId,
  metadataBackupJob,
  metadataBackupJobIds,
  mirrorBackupJob,
  mirrorBackupJobIds,
  partialMetadataBackupJobs,
  partialMirrorBackupJobs,
  partialVmBackupJobs,
  vmBackupJob,
  vmBackupJobIds,
} from '../open-api/oa-examples/backup-job.oa-example.mjs'
import { BackupJobService } from './backup-job.service.mjs'
import * as CM from 'complex-matcher'

const log = createLogger('xo:rest-api:backupJob-controller')

@Route('backup-jobs')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('backup-jobs')
@provide(BackupJobController)
export class BackupJobController extends XoController<AnyXoBackupJob> {
  #backupJobService: BackupJobService

  constructor(@inject(RestApi) restApi: RestApi, @inject(BackupJobService) backupJobService: BackupJobService) {
    super('backup-job', restApi)
    this.#backupJobService = backupJobService
  }

  async getAllCollectionObjects(): Promise<AnyXoBackupJob[]> {
    const allJobs = await this.restApi.xoApp.getAllJobs()
    const backupJobs = allJobs.filter(job => this.#backupJobService.isBackupJob(job))
    return backupJobs
  }

  getCollectionObject(id: AnyXoBackupJob['id']): Promise<AnyXoBackupJob> {
    return this.#backupJobService.getBackupJob(id)
  }

  /**
   * Returns all backup jobs that match the following privilege:
   * - resource: backup-job, action: read
   *
   * @example fields "name,mode,type,id"
   * @example filter "type:backup"
   * @example limit 42
   */
  @Example(vmBackupJobIds)
  @Example(partialVmBackupJobs)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  async getBackupJobs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<UnbrandAnyXoBackupJob>> {
    const backupJobs = await this.getObjects({ filter })
    return this.sendObjects(Object.values(backupJobs), req, {
      path: 'backup-jobs',
      limit,
      privilege: { action: 'read', resource: 'backup-job' },
    })
  }

  /**
   *
   * Required privilege:
   * - resource: backup-job, action: read
   *
   * @example id "d33f3dc1-92b4-469c-ad58-4c2a106a4721"
   */
  @Example(vmBackupJob)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(
    acl({
      resource: 'backup-job',
      action: 'read',
      objectId: 'params.id',
      getObject: autoBindService(BackupJobService, 'getBackupJob'),
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getBackupJob(@Path() id: string): Promise<UnbrandAnyXoBackupJob> {
    return this.getObject(id as AnyXoBackupJob['id'])
  }

  /**
   * Create a backup job, and optionally its schedules.
   *
   * `schedules` are keyed by temporary IDs that can be used as keys in `settings`,
   * they are replaced by the IDs of the created schedules.
   *
   * Only usable by administrators.
   *
   * @example body {
   *   "type": "backup",
   *   "name": "Daily delta backup",
   *   "mode": "delta",
   *   "vms": { "id": "613f541c-4bed-fc77-7ca8-2db6b68f079c" },
   *   "remotes": { "id": "b2b8a8d8-a7cd-4ac2-8a1b-a3e9ec9a7fe1" },
   *   "settings": {
   *     "": { "reportWhen": "failure" },
   *     "tmp-schedule": { "exportRetention": 7 }
   *   },
   *   "schedules": {
   *     "tmp-schedule": { "cron": "0 0 * * *", "enabled": true, "name": "daily", "timezone": "Europe/Paris" }
   *   }
   * }
   */
  @Example(backupJobId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('')
  @Middlewares(json())
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async createBackupJob(@Body() body: CreateBackupJobBody): Promise<{ id: Unbrand<AnyXoBackupJob>['id'] }> {
    const job = await this.#backupJobService.createBackupJob(body)
    return { id: job.id }
  }

  /**
   * Update a backup job.
   *
   * Root properties are replaced (`settings` must be passed entirely).
   * The type of a job cannot be changed.
   *
   * Only usable by administrators.
   *
   * @example id "d33f3dc1-92b4-469c-ad58-4c2a106a4721"
   * @example body { "name": "new backup job name" }
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}')
  @Middlewares(json())
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async updateBackupJob(@Path() id: string, @Body() body: UpdateBackupJobBody): Promise<void> {
    const job = await this.getObject(id as AnyXoBackupJob['id'])
    this.#backupJobService.assertJobHasValidExpressions(job.type, body)
    await this.restApi.xoApp.updateJob({ ...body, id: job.id })
  }

  /**
   * Delete a backup job and its schedules.
   *
   * Only usable by administrators.
   *
   * @example id "d33f3dc1-92b4-469c-ad58-4c2a106a4721"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}')
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteBackupJob(@Path() id: string): Promise<void> {
    const job = await this.getObject(id as AnyXoBackupJob['id'])
    await this.restApi.xoApp.removeJob(job.id)
  }
}

// ----------- DEPRECATED TO BE REMOVED IN ONE YEAR  (09-12-2026)--------------------
@Route('backup')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Middlewares((_req, _res, next) => {
  log.warn(
    'You are calling a deprecated route. It will be removed in the futur. Please use `/rest/v0/backup-jobs` or `/rest/v0/backup-logs` instead'
  )
  next()
})
@provide(DeprecatedBackupController)
export class DeprecatedBackupController extends XoController<AnyXoBackupJob> {
  #backupLogService: BackupLogService
  #backupJobService: BackupJobService

  constructor(
    @inject(RestApi) restApi: RestApi,
    @inject(BackupLogService) backupLogService: BackupLogService,
    @inject(BackupJobService) backupJobService: BackupJobService
  ) {
    super('backup', restApi)
    this.#backupLogService = backupLogService
    this.#backupJobService = backupJobService
  }

  async getAllCollectionObjects(): Promise<AnyXoBackupJob[]> {
    const backupJobs = await this.restApi.xoApp.getAllJobs()
    return backupJobs.filter(job => this.#backupJobService.isBackupJob(job))
  }

  async getCollectionObject(id: AnyXoBackupJob['id']): Promise<AnyXoBackupJob> {
    const backupJob = await this.restApi.xoApp.getJob(id)
    if (!this.#backupJobService.isBackupJob(backupJob)) {
      throw noSuchObject(id, 'backup-job')
    }

    return backupJob
  }

  override async getObject<T extends AnyXoBackupJob>(id: T['id']): Promise<AnyXoBackupJob>
  override async getObject<T extends AnyXoBackupJob>(
    id: T['id'],
    type: T['type']
  ): Promise<Extract<AnyXoBackupJob, { type: T }>>
  override async getObject<T extends AnyXoBackupJob>(id: T['id'], type?: T['type']): Promise<AnyXoBackupJob> {
    const backupJob = await super.getObject(id)
    if (backupJob.type !== type) {
      throw noSuchObject(id, type)
    }

    return backupJob
  }

  /**
   * Returns all VM backup jobs that match the following privilege:
   * - resource: backup-job, action: read
   *
   * @example fields "name,mode,id"
   * @example filter "mode:delta"
   * @example limit 42
   */
  @Example(vmBackupJobIds)
  @Example(partialVmBackupJobs)
  @Deprecated()
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/vm')
  @Security('*', ['acl'])
  @Tags('backup-jobs')
  async getVmBackupJobs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<UnbrandXoVmBackupJob>> {
    const vmBackupJobs = await this.restApi.xoApp.getAllJobs('backup')

    const predicate = await this.restApi.applyUserFilter(vmBackupJobs, filter)
    return this.sendObjects(limitAndFilterArray(vmBackupJobs, { filter: predicate }), req, {
      path: 'backup-jobs',
      limit,
      privilege: { action: 'read', resource: 'backup-job' },
    })
  }

  // For compatibility, redirect /backup/jobs/:id to /backup/jobs/vm/:id
  @Hidden()
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/{id}')
  @Tags('backup-jobs')
  async redirectToVmBackupJob(@Request() req: ExRequest, @Path() id: string) {
    const res = req.res as ExResponse
    res.redirect(308, BASE_URL + '/backup/jobs/vm/' + id)
  }

  /**
   * @example id "d33f3dc1-92b4-469c-ad58-4c2a106a4721"
   */
  @Example(vmBackupJob)
  @Deprecated()
  @Response(notFoundResp.status, notFoundResp.description)
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/vm/{id}')
  @Tags('backup-jobs')
  getVmBackupJob(@Path() id: string): Promise<UnbrandXoVmBackupJob> {
    return this.getObject(id as XoVmBackupJob['id'], 'backup')
  }

  /**
   * Returns all metadata backup jobs that match the following privilege:
   * - resource: backup-job, action: read
   *
   * @example fields "name,xoMetadata,id"
   * @example filter "xoMetadata?"
   * @example limit 42
   */
  @Example(metadataBackupJobIds)
  @Example(partialMetadataBackupJobs)
  @Deprecated()
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/metadata')
  @Security('*', ['acl'])
  @Tags('backup-jobs')
  async getMetadataBackupJobs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<UnbrandXoMetadataBackupJob>> {
    const metadataBackupJobs = await this.restApi.xoApp.getAllJobs('metadataBackup')

    const predicate = await this.restApi.applyUserFilter(metadataBackupJobs, filter)
    return this.sendObjects(limitAndFilterArray(metadataBackupJobs, { filter: predicate }), req, {
      path: 'backup-jobs',
      limit,
      privilege: { action: 'read', resource: 'backup-job' },
    })
  }

  /**
   * @example id "b50f95fd-f6b7-4027-87b6-6a02c7dcd5f5"
   */
  @Example(metadataBackupJob)
  @Deprecated()
  @Response(notFoundResp.status, notFoundResp.description)
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/metadata/{id}')
  @Tags('backup-jobs')
  getMetadataBackupJob(@Path() id: string): Promise<UnbrandXoMetadataBackupJob> {
    return this.getObject(id as XoMetadataBackupJob['id'], 'metadataBackup')
  }

  /**
   * Returns all mirror backup jobs that match the following privilege:
   * - resource: backup-job, action: read
   *
   * @example fields "name,mode,id"
   * @example filter "mode:delta"
   * @example limit 42
   */
  @Example(mirrorBackupJobIds)
  @Example(partialMirrorBackupJobs)
  @Deprecated()
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/mirror')
  @Security('*', ['acl'])
  @Tags('backup-jobs')
  async getMirrorBackupJobs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<UnbrandXoMirrorBackupJob>> {
    const mirrorBackupJobs = await this.restApi.xoApp.getAllJobs('mirrorBackup')

    const predicate = await this.restApi.applyUserFilter(mirrorBackupJobs, filter)
    return this.sendObjects(limitAndFilterArray(mirrorBackupJobs, { filter: predicate }), req, {
      path: 'backup-jobs',
      limit,
      privilege: { action: 'read', resource: 'backup-job' },
    })
  }

  /**
   * @example id "e680c14c-ab52-45c8-bb0e-bd4ca12ea8f9"
   */
  @Example(mirrorBackupJob)
  @Deprecated()
  @Response(notFoundResp.status, notFoundResp.description)
  @Extension('x-mcp-exposure', 'allow')
  @Get('jobs/mirror/{id}')
  @Tags('backup-jobs')
  getMirrorBackupJob(@Path() id: string): Promise<UnbrandXoMirrorBackupJob> {
    return this.getObject(id as XoMirrorBackupJob['id'], 'mirrorBackup')
  }

  /**
   * Returns all backup logs that match the following privilege:
   * - resource: backup-log, action: read
   *
   * @example fields "jobName,status,data"
   * @example filter "status:success"
   * @example limit 42
   */
  @Example(backupLogIds)
  @Example(partialBackupLogs)
  @Deprecated()
  @Extension('x-mcp-exposure', 'allow')
  @Get('logs')
  @Security('*', ['acl'])
  @Tags('backup-logs')
  async getDeprecatedBackupLogs(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoBackupLog>>> {
    const logs = (await this.restApi.xoApp.getBackupNgLogsSorted({
      filter: (log: AnyXoLog) => this.#backupLogService.isBackupLog(log),
    })) as XoBackupLog[]

    const predicate = await this.restApi.applyUserFilter(logs, filter)

    return this.sendObjects(limitAndFilterArray(logs, { filter: predicate }), req, {
      path: 'backup-logs',
      limit,
      privilege: { action: 'read', resource: 'backup-log' },
    })
  }

  /**
   * @example id "1753776067468"
   */
  @Example(backupLog)
  @Deprecated()
  @Extension('x-mcp-exposure', 'allow')
  @Get('logs/{id}')
  @Tags('backup-logs')
  async getDeprecatedBackupLog(@Path() id: string): Promise<Unbrand<XoBackupLog>> {
    const log = await this.restApi.xoApp.getBackupNgLogs(id as XoBackupLog['id'])
    if (!this.#backupLogService.isBackupLog(log)) {
      throw noSuchObject('backup-log')
    }

    return log
  }
}
// ----------- DEPRECATED TO BE REMOVED IN ONE YEAR  (09-12-2026)--------------------
