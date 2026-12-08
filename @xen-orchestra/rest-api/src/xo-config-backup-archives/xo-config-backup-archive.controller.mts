import {
  Example,
  Extension,
  Get,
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
import type { Request as ExRequest } from 'express'
import type { XoConfigBackupArchive } from '@vates/types'

import {
  asynchronousActionResp,
  badRequestResp,
  forbiddenOperationResp,
  noContentResp,
  notFoundResp,
  unauthorizedResp,
  Unbrand,
} from '../open-api/common/response.common.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import { XoController } from '../abstract-classes/xo-controller.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import {
  partialXoConfigBackupArchives,
  xoConfigBackupArchive,
  xoConfigBackupArchiveIds,
} from '../open-api/oa-examples/xo-config-backup-archive.oa-example.mjs'
import { taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import { SendObjects } from '../helpers/helper.type.mjs'
import { XoConfigBackupArchiveService } from './xo-config-backup-archive.service.mjs'

// No ACL middleware and no `acl` security scope on these routes, on purpose: an XO config archive
// holds the whole XO configuration, so they are restricted to administrators and no privilege can
// open them to another user.
@Route('xo-config-backup-archives')
@Security('*')
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
@Tags('xo-config-backup-archives')
@provide(XoConfigBackupArchiveController)
export class XoConfigBackupArchiveController extends XoController<XoConfigBackupArchive> {
  #xoConfigBackupArchiveService: XoConfigBackupArchiveService

  constructor(
    @inject(RestApi) restApi: RestApi,
    @inject(XoConfigBackupArchiveService) xoConfigBackupArchiveService: XoConfigBackupArchiveService
  ) {
    super('xo-config-backup-archive', restApi)
    this.#xoConfigBackupArchiveService = xoConfigBackupArchiveService
  }

  getAllCollectionObjects(): Promise<XoConfigBackupArchive[]> {
    return this.#xoConfigBackupArchiveService.getXoConfigBackupArchives()
  }

  getCollectionObject(id: XoConfigBackupArchive['id']): Promise<XoConfigBackupArchive> {
    return this.#xoConfigBackupArchiveService.getXoConfigBackupArchive(id)
  }

  /**
   * Restricted to administrators.
   *
   * Returns the XO configuration archives found on all the backup repositories. The archives of a
   * backup repository that cannot be listed are omitted.
   *
   * @example fields "id,backupRepository,timestamp"
   * @example filter "timestamp:>1754000000000"
   * @example limit 42
   */
  @Example(xoConfigBackupArchiveIds)
  @Example(partialXoConfigBackupArchives)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  async getXoConfigBackupArchives(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoConfigBackupArchive>>> {
    const archives = await this.getObjects({ filter })
    return this.sendObjects(Object.values(archives), req, { limit })
  }

  /**
   * Restricted to administrators.
   *
   * @example id "1af95910-01b4-4e87-9c2f-d895cafe0776/xo-config-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/20250918T132942Z"
   */
  @Example(xoConfigBackupArchive)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Response(notFoundResp.status, notFoundResp.description)
  async getXoConfigBackupArchive(@Path() id: string): Promise<Unbrand<XoConfigBackupArchive>> {
    return this.getObject(id as XoConfigBackupArchive['id'])
  }

  /**
   * Restricted to administrators.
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
  @Post('{id}/actions/restore')
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async restoreXoConfig(@Path() id: string, @Query() sync?: boolean): CreateActionReturnType<void> {
    const archiveId = id as XoConfigBackupArchive['id']
    // fail with a 404 instead of a failed task when the archive does not exist
    await this.getObject(archiveId)

    const action = () => this.#xoConfigBackupArchiveService.restoreXoConfig(archiveId)

    return this.createAction<void>(action, {
      sync,
      statusCode: noContentResp.status,
      taskProperties: { name: 'restore XO config', objectId: archiveId },
    })
  }
}
