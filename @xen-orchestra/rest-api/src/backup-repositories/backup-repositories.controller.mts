import {
  Body,
  Example,
  Extension,
  Get,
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
import { inject } from 'inversify'
import { provide } from 'inversify-binding-decorators'
import { Request as ExRequest, json } from 'express'
import type { XoApp, XoBackupRepository } from '@vates/types'
import { forbiddenOperation } from 'xo-common/api-errors.js'

import { acl, actionsFromBody } from '../middlewares/acl.middleware.mjs'
import {
  asynchronousActionResp,
  badRequestResp,
  createdResp,
  forbiddenOperationResp,
  invalidParameters,
  noContentResp,
  internalServerErrorResp,
  notFoundResp,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
import {
  backupRepositoryIds,
  partialBackupRepositories,
  backupRepository,
  backupRepositoryId,
  backupRepositoryBenchmark,
  backupRepositoryHeath,
  backupRepositoryReclaimSpaceResults,
} from '../open-api/oa-examples/backup-repository.oa-example.mjs'
import type { SendObjects } from '../helpers/helper.type.mjs'
import { XoController } from '../abstract-classes/xo-controller.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { BackupRepositoryService } from './backup-repository.service.mjs'
import { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import { taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import { ApiError } from '../helpers/error.helper.mjs'

type BenchmarkRepositoryResult = Awaited<ReturnType<XoApp['testRemote']>>
type ReclaimSpaceResult = Awaited<ReturnType<XoApp['reclaimSpace']>>

@Route('backup-repositories')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('backup-repositories')
@provide(BackupRepositoryController)
export class BackupRepositoryController extends XoController<XoBackupRepository> {
  #backupRepositoryService: BackupRepositoryService

  constructor(
    @inject(RestApi) restApi: RestApi,
    @inject(BackupRepositoryService) backupRepositoryService: BackupRepositoryService
  ) {
    super('backup-repository', restApi)
    this.#backupRepositoryService = backupRepositoryService
  }

  // --- abstract methods
  getAllCollectionObjects(): Promise<XoBackupRepository[]> {
    return this.restApi.xoApp.getAllRemotes()
  }
  getCollectionObject(id: XoBackupRepository['id']): Promise<XoBackupRepository> {
    return this.restApi.xoApp.getRemote(id)
  }

  /**
   * Returns all backup repositories that match the following privilege:
   * - resource: backup-repository, action: read
   *
   * @example fields "id,name,enabled"
   * @example filter "enabled?"
   * @example limit 42
   */
  @Example(backupRepositoryIds)
  @Example(partialBackupRepositories)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  async getRepositories(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoBackupRepository>>> {
    return this.sendObjects(Object.values(await this.getObjects({ filter })), req, {
      limit,
      privilege: { action: 'read', resource: 'backup-repository' },
    })
  }

  /**
   * Required privilege:
   * - resource: backup-repository, action: create
   *
   * @example body { "name": "NFS Remote", "options": "vers=4", "proxy": "722d17b9-699b-59d2-8193-be1ac573d3de", "url": "nfs://192.168.100.225:/media/nfs" }
   */
  @Example(backupRepositoryId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('')
  @Middlewares([
    json(),
    acl({
      resource: 'backup-repository',
      action: 'create',
      object: ({ req }) => req.body,
    }),
  ])
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async createBackupRepository(
    @Body() body: Unbrand<Parameters<XoApp['createRemote']>[0]>
  ): Promise<{ id: Unbrand<XoBackupRepository>['id'] }> {
    const backupRepository = await this.restApi.xoApp.createRemote(body as Parameters<XoApp['createRemote']>[0])

    return { id: backupRepository.id }
  }

  /**
   * Required privilege:
   * - resource: backup-repository, action: read
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Example(backupRepository)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(
    acl({
      resource: 'backup-repository',
      action: 'read',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getRemote,
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getRepository(@Path() id: string): Promise<Unbrand<XoBackupRepository>> {
    return this.getObject(id as XoBackupRepository['id'])
  }

  /**
   * Forgets a backup repository configuration.
   *
   * A backup repository cannot be forgotten if it is referenced by any backup job (enabled or disabled).
   *
   * Required privilege:
   * - resource: backup-repository, action: forget
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/forget')
  @Middlewares(
    acl({
      resource: 'backup-repository',
      action: 'forget',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getRemote,
    })
  )
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async forgetBackupRepository(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const repositoryId = id as XoBackupRepository['id']

    const action = async () => {
      const referencingJobs = await this.#backupRepositoryService.getReferencingJobs(repositoryId)
      if (referencingJobs.length > 0) {
        throw forbiddenOperation(
          'forget backup repository',
          `repository is referenced by ${referencingJobs.length} backup job(s): ${referencingJobs.join(', ')}`
        )
      }
      await this.restApi.xoApp.removeRemote(repositoryId)
    }
    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: {
        name: 'forget backup repository',
        objectId: repositoryId,
      },
    })
  }
  /** Required privileges:
   * - resource: backup-repository, action: update (grants all fields)
   * - resource: backup-repository, action: update:enabled (if enabled is passed)
   * - resource: backup-repository, action: update:name (if name is passed)
   * - resource: backup-repository, action: update:options (if options is passed)
   * - resource: backup-repository, action: update:proxy (if proxy is passed)
   * - resource: backup-repository, action: update:url (if url is passed)
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * @example body { "enabled": true, "name": "NFS Remote", "options": "vers=4", "proxy": "722d17b9-699b-59d2-8193-be1ac573d3de", "url": "nfs://192.168.100.225:/media/nfs" }
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}')
  @Middlewares([
    json(),
    acl({
      resource: 'backup-repository',
      actions: actionsFromBody(['update:enabled', 'update:name', 'update:options', 'update:proxy', 'update:url']),
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getRemote,
    }),
  ])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async updateBackupRepository(
    @Path() id: string,
    @Body() body: Unbrand<Parameters<XoApp['updateRemote']>[1]>
  ): Promise<void> {
    await this.restApi.xoApp.updateRemote(id as XoBackupRepository['id'], body as Parameters<XoApp['updateRemote']>[1])
  }

  /**
   * Pings the backup-repository to check its health
   *
   * Required privilege:
   * - resource: backup-repository, action: read
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Example(backupRepositoryHeath)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/health')
  @Middlewares(
    acl({
      resource: 'backup-repository',
      action: 'read',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getRemote,
    })
  )
  @SuccessResponse(200, 'OK')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async getBackupRepositoryHealth(@Path() id: string): ReturnType<XoApp['pingRemote']> {
    return this.restApi.xoApp.pingRemote(id as XoBackupRepository['id'])
  }

  /**
   * Runs a benchmark for write and read speed on the Backup-repository.
   * Saves the benchmark result on the BR and returns the results, speeds are in bytes/sec.
   * 502 if the BR cannot be reached, 400 if there was a problem during the benchmark with the error.
   *
   * Required privilege:
   * - resource: backup-repository, action: benchmark
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   */
  @Example(taskLocation)
  @Example(backupRepositoryBenchmark)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/benchmark')
  @Middlewares(
    acl({
      resource: 'backup-repository',
      action: 'benchmark',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getRemote,
    })
  )
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(200, 'Ok')
  @Response(400, 'Benchmark failed')
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(502, 'Backup repository unreachable')
  benchmarkBackupRepository(
    @Path() id: string,
    @Query() sync?: boolean
  ): CreateActionReturnType<BenchmarkRepositoryResult> {
    const backupRepositoryId = id as XoBackupRepository['id']
    const action = async () => {
      let result: BenchmarkRepositoryResult
      try {
        result = await this.restApi.xoApp.testRemote(backupRepositoryId)
      } catch (error) {
        throw new ApiError('Backup repository unreachable', 502)
      }
      if (!result.success) {
        throw new ApiError('Benchmark failed', 400, { data: result })
      }
      return result
    }

    return this.createAction<BenchmarkRepositoryResult>(action, {
      sync,
      statusCode: 200,
      taskProperties: {
        name: 'benchmark backup repository',
        objectId: backupRepositoryId,
      },
    })
  }

  /**
   * Reclaim space from disk when a backup doesnt have its metadata
   *
   * Required privilege:
   * - resource: backup-repository, action: reclaim-space
   *
   * @example id "c4284e12-37c9-7967-b9e8-83ef229c3e03"
   * @example body  {"vmUuid": "9d0d04f7-bb1f-8292-3294-17c6371827c5", "merge": true, "remove": true}
   */
  @Example(taskLocation)
  @Example(backupRepositoryReclaimSpaceResults)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/actions/reclaim-space')
  @Middlewares([
    json(),
    acl({
      resource: 'backup-repository',
      action: 'reclaim-space',
      objectId: 'params.id',
      getObject: ({ restApi }) => restApi.xoApp.getRemote,
    }),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(200, 'OK')
  @Response(badRequestResp.status, 'Reclaim space failed')
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  @Response(502, 'Backup repository unreachable')
  reclaimSpaceBackupRepository(
    @Path() id: string,
    @Body() body?: { vmUuid?: string; merge?: boolean; remove?: boolean },
    @Query() sync?: boolean
  ): CreateActionReturnType<ReclaimSpaceResult> {
    const backupRepositoryId = id as XoBackupRepository['id']
    const vmUuid = body?.vmUuid
    const action = () => {
      return this.#backupRepositoryService.reclaimSpace(backupRepositoryId, body)
    }

    return this.createAction<ReclaimSpaceResult>(action, {
      sync,
      statusCode: 200,
      taskProperties: {
        name: vmUuid !== undefined ? `reclaim space (VM ${vmUuid})` : 'reclaim space',
        objectId: backupRepositoryId,
        params: body,
      },
    })
  }
}
