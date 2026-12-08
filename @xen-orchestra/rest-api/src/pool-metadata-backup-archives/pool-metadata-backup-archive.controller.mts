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
import { json, type Request as ExRequest } from 'express'
import type { XoPool, XoPoolBackupArchive } from '@vates/types'

import {
  asynchronousActionResp,
  badRequestResp,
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
  partialPoolMetadataBackupArchives,
  poolMetadataBackupArchive,
  poolMetadataBackupArchiveIds,
} from '../open-api/oa-examples/pool-metadata-backup-archive.oa-example.mjs'
import { taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import { SendObjects } from '../helpers/helper.type.mjs'
import { PoolMetadataBackupArchiveService } from './pool-metadata-backup-archive.service.mjs'

// No ACL middleware and no `acl` security scope on these routes, on purpose: restoring a pool
// metadata archive overwrites the database of a pool, so they are restricted to administrators and
// no privilege can open them to another user.
@Route('pool-metadata-backup-archives')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
@Tags('pool-metadata-backup-archives')
@provide(PoolMetadataBackupArchiveController)
export class PoolMetadataBackupArchiveController extends XoController<XoPoolBackupArchive> {
  #poolMetadataBackupArchiveService: PoolMetadataBackupArchiveService

  constructor(
    @inject(RestApi) restApi: RestApi,
    @inject(PoolMetadataBackupArchiveService) poolMetadataBackupArchiveService: PoolMetadataBackupArchiveService
  ) {
    super('pool-metadata-backup-archive', restApi)
    this.#poolMetadataBackupArchiveService = poolMetadataBackupArchiveService
  }

  getAllCollectionObjects(): Promise<XoPoolBackupArchive[]> {
    return this.#poolMetadataBackupArchiveService.getPoolMetadataBackupArchives()
  }

  getCollectionObject(id: XoPoolBackupArchive['id']): Promise<XoPoolBackupArchive> {
    return this.#poolMetadataBackupArchiveService.getPoolMetadataBackupArchive(id)
  }

  /**
   * Restricted to administrators.
   *
   * Returns the pool metadata archives found on all the backup repositories. The archives of a
   * backup repository that cannot be listed are omitted.
   *
   * @example fields "id,backupRepository,timestamp"
   * @example filter "timestamp:>1754000000000"
   * @example limit 42
   */
  @Example(poolMetadataBackupArchiveIds)
  @Example(partialPoolMetadataBackupArchives)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  async getPoolMetadataBackupArchives(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoPoolBackupArchive>>> {
    const archives = await this.getObjects({ filter })
    return this.sendObjects(Object.values(archives), req, { limit })
  }

  /**
   * Restricted to administrators.
   *
   * @example id "1af95910-01b4-4e87-9c2f-d895cafe0776/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250918T132942Z"
   */
  @Example(poolMetadataBackupArchive)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Response(notFoundResp.status, notFoundResp.description)
  async getPoolMetadataBackupArchive(@Path() id: string): Promise<Unbrand<XoPoolBackupArchive>> {
    return this.getObject(id as XoPoolBackupArchive['id'])
  }

  /**
   * Restricted to administrators.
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
  @Post('{id}/actions/restore')
  @Middlewares(json())
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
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
    const archive = await this.getObject(archiveId)
    this.restApi.getObject<XoPool>(poolId ?? (archive.pool.uuid as XoPool['id']), 'pool')

    const action = () => this.#poolMetadataBackupArchiveService.restorePoolMetadata(archiveId, poolId)

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: { name: 'restore pool metadata', objectId: archiveId, params: body },
    })
  }
}
