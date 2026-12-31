import {
  Body,
  Delete,
  Deprecated,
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
import { createLogger } from '@xen-orchestra/log'
import {
  forbiddenOperation,
  incorrectState,
  invalidParameters as invalidParametersError,
} from 'xo-common/api-errors.js'
import { OBFUSCATED_VALUE } from '@vates/obfuscate'
import { inject } from 'inversify'
import { json, type Request as ExRequest } from 'express'
import { provide } from 'inversify-binding-decorators'
import type { XoAuthenticationToken, XoGroup, XoTask, XoUser } from '@vates/types'

import { acl, actionIfNotSelfUser, actionsFromBody } from '../middlewares/acl.middleware.mjs'
import {
  asynchronousActionResp,
  badRequestResp,
  createdResp,
  forbiddenOperationResp,
  incorrectStateResp,
  internalServerErrorResp,
  invalidParameters,
  noContentResp,
  notFoundResp,
  resourceAlreadyExists,
  tooManyRequestsResp,
  unauthorizedResp,
  type Unbrand,
} from '../open-api/common/response.common.mjs'
import {
  partialUsers,
  user,
  authenticationTokens,
  userId,
  userIds,
  authenticationToken,
} from '../open-api/oa-examples/user.oa-example.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import type { SendObjects } from '../helpers/helper.type.mjs'
import { limitAndFilterArray } from '../helpers/utils.helper.mjs'
import type { ChangeUserPasswordRequestBody, UpdateUserRequestBody } from './user.type.mjs'
import { XoController } from '../abstract-classes/xo-controller.mjs'
import type { CreateActionReturnType } from '../abstract-classes/base-controller.mjs'
import { groupIds, partialGroups } from '../open-api/oa-examples/group.oa-example.mjs'
import { partialTasks, taskIds, taskLocation } from '../open-api/oa-examples/task.oa-example.mjs'
import { redirectMeAlias } from './user.middleware.mjs'
import { UserService } from './user.service.mjs'
import { aclPrivilegeIds, partialAclPrivileges } from '../open-api/oa-examples/acl-privilege.oa-example.mjs'
import type { AnyPrivilege } from '@xen-orchestra/acl'
import { verifyTotp } from '@vates/otp'

const log = createLogger('xo:rest-api:user-controller')
const aclMiddlewareGetUser =
  ({ restApi }) =>
  (id: XoUser['id']) =>
    restApi.xoApp.getUser(id, { obfuscate: true })

@Route('users')
@Security('*')
@Middlewares(redirectMeAlias)
@Response(badRequestResp.status, badRequestResp.description)
@Response(unauthorizedResp.status, unauthorizedResp.description)
@Tags('users')
@provide(UserController)
export class UserController extends XoController<XoUser> {
  #userService: UserService

  constructor(@inject(RestApi) restApi: RestApi, @inject(UserService) userService: UserService) {
    super('user', restApi)
    this.#userService = userService
  }

  // --- abstract methods
  async getAllCollectionObjects(): Promise<XoUser[]> {
    return this.restApi.xoApp.getAllUsers({ obfuscate: true })
  }

  async getCollectionObject(id: XoUser['id']): Promise<XoUser> {
    return this.restApi.xoApp.getUser(id, { obfuscate: true })
  }

  /**
   * Returns all users that match the following privilege:
   * - resource: user, action: read
   *
   * @example fields "permission,name,id"
   * @example filter "permission:none"
   * @example limit 42
   */
  @Example(userIds)
  @Example(partialUsers)
  @Extension('x-mcp-exposure', 'allow')
  @Get('')
  @Security('*', ['acl'])
  async getUsers(
    @Request() req: ExRequest,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoUser>>> {
    const users = Object.values(await this.getObjects({ filter }))
    return this.sendObjects(users, req, {
      limit,
      privilege: { action: 'read', resource: 'user' },
    })
  }

  /**
   * Required privilege:
   * - resource: user, action: read (if not self)
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   */
  @Example(user)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}')
  @Middlewares(
    acl({
      resource: 'user',
      action: actionIfNotSelfUser('read'),
      objectId: 'params.id',
      getObject: aclMiddlewareGetUser,
    })
  )
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  getUser(@Path() id: string): Promise<Unbrand<XoUser>> {
    return this.getObject(id as XoUser['id'])
  }

  /**
   * You cannot change your own `permission` (even with the right privilege)
   *
   * `preferences` replaces all the existing preferences, except OTP, which is kept unchanged and must not be sent.
   * use the `enable_otp` and `disable_otp` actions to manage it.
   * Obfuscated values (e.g. `xsCredentials.apikey`) can be sent back as is to keep them unchanged
   *
   * Required privileges:
   * - resource: user, action: update (grants all fields)
   * - resource: user, action: update:firstname (if firstname is passed)
   * - resource: user, action: update:lastname (if lastname is passed)
   * - resource: user, action: update:name (if name is passed)
   * - resource: user, action: update:permission (if permission is passed)
   * - resource: user, action: update:preferences (if preferences is passed)
   * - resource: user, action: update:username (if username is passed)
   *
   * To change a password, use `POST /users/{id}/actions/change_password`
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   * @example body {
   *   "name": "updated user name",
   *   "permission": "admin",
   *   "preferences": { "sshKeys": [{ "key": "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI...", "title": "laptop" }] }
   *  }
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}')
  @Middlewares([
    json(),
    acl({
      resource: 'user',
      actions: actionsFromBody([
        'update:firstname',
        'update:lastname',
        'update:name',
        'update:permission',
        'update:preferences',
        'update:username',
      ]),
      objectId: 'params.id',
      getObject: aclMiddlewareGetUser,
    }),
  ])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(resourceAlreadyExists.status, resourceAlreadyExists.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  async updateUser(@Path() id: string, @Body() body: UpdateUserRequestBody): Promise<void> {
    const currentUser = this.restApi.getCurrentUser()

    if (body.permission !== undefined && currentUser.id === id) {
      throw forbiddenOperation('update user', 'cannot change own permission')
    }

    const user = await this.getObject(id as XoUser['id'])

    if (user.authProviders !== undefined && Object.keys(user.authProviders).length > 0) {
      const noEditFields = this.restApi.xoApp.getUserIdentityFields()
      const unallowedEdits = noEditFields.filter(key => body[key] !== undefined)
      if (unallowedEdits.length > 0) {
        throw forbiddenOperation('update user', `cannot change ${unallowedEdits.join(' or ')} of synchronized user`)
      }
    }

    let preferences: Record<string, unknown> | undefined
    if (body.preferences !== undefined) {
      // replace all preferences, except OTP which is managed by the enable_otp and disable_otp actions
      preferences = {
        ...Object.fromEntries(
          Object.keys(user.preferences)
            .filter(key => key !== 'otp')
            .map(key => [key, null])
        ),
        ...body.preferences,
      }
    }

    await this.restApi.xoApp.updateUser(user.id, { ...body, preferences })
  }

  /**
   * Changing your own password requires no privilege, but `oldPassword` is required.
   *
   * Changing the password of another user does not require `oldPassword`.
   *
   * A wrong `oldPassword` counts as a failed sign-in attempt and is throttled like one.
   *
   * All the authentication tokens of the user are deleted, API tokens included.
   * When changing your own password, the token used by the current request (cookie) is kept;
   * with basic authentication, no token is kept.
   *
   * Required privilege:
   * - resource: user, action: update:password (if not self)
   *
   * Not run through `createAction`: the change is immediate and does not need a task.
   * MCP exposure is `deny` so that passwords never go through an MCP client.
   *
   * @example id "me"
   * @example body {
   *   "oldPassword": "oldP4ssword",
   *   "newPassword": "newP4ssword"
   *  }
   */
  @Extension('x-mcp-exposure', 'deny')
  @Post('{id}/actions/change_password')
  @Middlewares([
    json(),
    acl({
      resource: 'user',
      action: actionIfNotSelfUser<'user'>('update:password'),
      objectId: 'params.id',
      getObject: aclMiddlewareGetUser,
    }),
  ])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  @Response(tooManyRequestsResp.status, tooManyRequestsResp.description)
  async changeUserPassword(
    @Request() req: ExRequest,
    @Path() id: string,
    @Body() body: ChangeUserPasswordRequestBody
  ): Promise<void> {
    const user = await this.getObject(id as XoUser['id'])
    await this.#userService.changePassword(user, body, {
      currentToken: req.cookies.authenticationToken ?? req.cookies.token,
      ip: req.ip,
    })
  }

  /**
   * Required privilege:
   * - resource: user, action: create
   *
   * @example body {
   *   "firstname": "Ada",
   *   "lastname": "Lovelace",
   *   "name": "new user",
   *   "password": "password",
   *   "permission": "none",
   *   "username": "ada.lovelace"
   *  }
   */
  @Example(userId)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('')
  @Middlewares([json(), acl({ resource: 'user', action: 'create', object: ({ req }) => req.body })])
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(unauthorizedResp.status, unauthorizedResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async createUser(
    @Body()
    body: {
      firstname?: string
      lastname?: string
      name: string
      password: string
      permission?: XoUser['permission']
      username?: string
    }
  ): Promise<{ id: Unbrand<XoUser>['id'] }> {
    const user = await this.restApi.xoApp.createUser(body)

    return { id: user.id }
  }

  /**
   * Required privilege:
   * - resource: user, action: delete
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}')
  @Middlewares(
    acl({
      resource: 'user',
      action: 'delete',
      objectId: 'params.id',
      getObject: aclMiddlewareGetUser,
    })
  )
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteUser(@Path() id: string): Promise<void> {
    await this.restApi.xoApp.deleteUser(id as XoUser['id'])
  }

  /**
   * You can only enable OTP for yourself, and only if it is not already enabled (disable it first to change it)
   *
   * `otp` must be a valid TOTP code generated from `secret`, to make sure it has been saved in an authenticator app.
   * `secret` must be a base32 string and should be at least 128 bits long (RFC 4226)
   *
   * @example id "me"
   * @example body { "secret": "BPHVIHDE6VXIXYTP2JA53RIOC54GS2RE", "otp": "123456" }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'deny')
  @Post('{id}/actions/enable_otp')
  @Security('*', ['acl'])
  @Middlewares(json())
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(incorrectStateResp.status, incorrectStateResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async enableOtp(
    @Path() id: string,
    @Body() body: { secret: string; otp: string },
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const userId = id as XoUser['id']
    const currentUser = this.restApi.getCurrentUser()
    if (currentUser.id !== userId) {
      throw forbiddenOperation('enable OTP', 'you can only enable OTP for yourself')
    }

    return this.createAction<void>(
      async () => {
        if (currentUser.preferences.otp !== undefined) {
          throw incorrectState({
            actual: OBFUSCATED_VALUE,
            expected: 'undefined',
            object: userId,
            property: 'preferences.otp',
          })
        }

        let isOtpValid: boolean
        try {
          isOtpValid = await verifyTotp(body.otp, { secret: body.secret })
        } catch (error) {
          throw invalidParametersError('invalid OTP secret', {
            cause: error instanceof Error ? error.message : JSON.stringify(error),
          })
        }
        if (!isOtpValid) {
          throw invalidParametersError('invalid OTP token')
        }

        await this.restApi.xoApp.updateUser(userId, { preferences: { otp: body.secret } })
      },
      {
        sync,
        statusCode: noContentResp.status,
        taskProperties: {
          name: 'enable OTP',
          objectId: userId,
        },
      }
    )
  }

  /**
   * Only possible if OTP is enabled
   *
   * `otp` is required to disable your own OTP: it must be a valid TOTP code, to prove you still have access to it.
   * It is ignored when disabling the OTP of another user
   *
   * Required privilege:
   * - resource: user, action: update:otp (if not self)
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   * @example body { "otp": "123456" }
   */
  @Example(taskLocation)
  @Extension('x-mcp-exposure', 'deny')
  @Post('{id}/actions/disable_otp')
  @Middlewares([
    json(),
    acl({
      resource: 'user',
      action: actionIfNotSelfUser<'user'>('update:otp'),
      objectId: 'params.id',
      getObject: aclMiddlewareGetUser,
    }),
  ])
  @SuccessResponse(asynchronousActionResp.status, asynchronousActionResp.description)
  @Response(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(incorrectStateResp.status, incorrectStateResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async disableOtp(
    @Path() id: string,
    @Body() body?: { otp?: string },
    @Query() sync?: boolean
  ): CreateActionReturnType<void> {
    const userId = id as XoUser['id']
    const currentUser = this.restApi.getCurrentUser()
    const user = await this.getObject(userId)
    const isSelf = currentUser.id === user.id

    return this.createAction<void>(
      async () => {
        const { otp: secret } = user.preferences
        if (secret === undefined) {
          throw incorrectState({
            actual: secret,
            expected: OBFUSCATED_VALUE,
            object: user.id,
            property: 'preferences.otp',
          })
        }

        if (isSelf) {
          if (body?.otp === undefined) {
            throw invalidParametersError('otp is required to disable your own OTP')
          }

          if (!(await this.restApi.xoApp.verifyUserOtp(user.id, body.otp))) {
            throw invalidParametersError('invalid OTP token')
          }
        }

        await this.restApi.xoApp.updateUser(user.id, { preferences: { otp: null } })
      },
      {
        sync,
        statusCode: noContentResp.status,
        taskProperties: {
          name: 'disable OTP',
          objectId: userId,
        },
      }
    )
  }

  /**
   * Returns all groups that match the following privilege:
   * - resource: group, action: read
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   * @example fields "name,id,users"
   * @example filter "users:length:>0"
   * @example limit 42
   */
  @Example(groupIds)
  @Example(partialGroups)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/groups')
  @Security('*', ['acl'])
  @Tags('groups')
  @Response(notFoundResp.status, notFoundResp.description)
  async getUserGroups(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoGroup>>> {
    const user = await this.getObject(id as XoUser['id'])
    const groups = await Promise.all(user.groups.map(group => this.restApi.xoApp.getGroup(group)))

    return this.sendObjects(limitAndFilterArray(groups, { filter }), req, {
      path: 'groups',
      limit,
      privilege: { action: 'read', resource: 'group' },
    })
  }

  /**
   * You can only see your own authentication tokens
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   * @example filter "expiration:>1757371582496"
   * @example limit 42
   */
  @Example(authenticationTokens)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/authentication_tokens')
  @Security('*', ['acl'])
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  async getAuthenticationTokens(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() filter?: string,
    @Query() limit?: number
  ): Promise<Unbrand<XoAuthenticationToken>[]> {
    const user = await this.getObject(id as XoUser['id'])

    const me = this.restApi.getCurrentUser()
    if (me.id !== user.id) {
      throw forbiddenOperation('get authentication tokens', 'can only see own authentication tokens')
    }

    const tokens = await this.restApi.xoApp.getAuthenticationTokensForUser(user.id)

    return limitAndFilterArray(tokens, { filter, limit })
  }

  /**
   * Returns all tasks that match the following privilege:
   * - resource: task, action: read
   *
   * @example id "722d17b9-699b-49d2-8193-be1ac573d3de"
   * @example fields "id,status,properties"
   * @example filter "status:failure"
   * @example limit 42
   */
  @Example(taskIds)
  @Example(partialTasks)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/tasks')
  @Security('*', ['acl'])
  @Tags('tasks')
  @Response(notFoundResp.status, notFoundResp.description)
  async getUserTasks(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() markdown?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<XoTask>>> {
    const tasks = await this.getTasksForObject(id as XoUser['id'], { filter })

    return this.sendObjects(Object.values(tasks), req, {
      path: 'tasks',
      limit,
      privilege: { action: 'read', resource: 'task' },
    })
  }

  // ----------- DEPRECATED TO BE REMOVED IN ONE YEAR  (10-13-2026)--------------------
  /**
   * @example body {"client": {"id": "my-fav-client"}, "description": "token for CLI usage", "expiresIn": "1 hour"}
   */
  @Example(authenticationToken)
  @Deprecated()
  @Extension('x-mcp-exposure', 'confirm')
  @Post('authentication_tokens')
  @Middlewares(json())
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async postDeprecatedAuthenticationTokens(
    @Body()
    body: {
      client?: {
        id?: string
      }
      description?: string
      expiresIn?: string | number
    }
  ): Promise<{ token: Unbrand<XoAuthenticationToken> }> {
    log.warn(
      'You are calling a deprecated route. It will be removed in the futur. Please use `/rest/v0/users/:id/authentication_tokens` or `/rest/v0/users/me/authentication_tokens` instead'
    )
    const user = this.restApi.getCurrentUser()

    const token = await this.restApi.xoApp.createAuthenticationToken({
      ...body,
      userId: user.id,
    })

    return { token }
  }
  // ----------- DEPRECATED TO BE REMOVED IN ONE YEAR  (10-13-2026)--------------------

  /**
   * You can only create authentication token for yourself
   *
   * @example id "me"
   * @example body {"client": {"id": "my-fav-client"}, "description": "token for CLI usage", "expiresIn": "1 hour"}
   */
  @Example(authenticationToken)
  @Extension('x-mcp-exposure', 'confirm')
  @Post('{id}/authentication_tokens')
  @Middlewares(json())
  @Security('*', ['acl'])
  @SuccessResponse(createdResp.status, createdResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(internalServerErrorResp.status, internalServerErrorResp.description)
  async postAuthenticationTokens(
    @Body()
    body: {
      client?: {
        id?: string
      }
      description?: string
      expiresIn?: string | number
    },
    @Path() id: string
  ): Promise<{ token: Unbrand<XoAuthenticationToken> }> {
    const user = this.restApi.getCurrentUser()
    if (user.id !== id) {
      throw forbiddenOperation('create authentication token', 'you can only create token for yourself')
    }

    const token = await this.restApi.xoApp.createAuthenticationToken({
      ...body,
      userId: user.id,
    })

    return { token }
  }

  /**
   * You can only delete your own authentication tokens, unless you are an administrator
   *
   * Deleting the token used by the current request signs it out.
   *
   * @example id "me"
   * @example authenticationTokenId "N6Wp0SlQ3SI9s3aCXp4RkyN0pmEbFKnTqxFKGzWTY5k"
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Delete('{id}/authentication_tokens/{authenticationTokenId}')
  @Security('*', ['acl'])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  async deleteAuthenticationToken(@Path() id: string, @Path() authenticationTokenId: string): Promise<void> {
    const me = this.restApi.getCurrentUser()
    if (me.id !== id && me.permission !== 'admin') {
      throw forbiddenOperation('delete authentication token', 'only an admin can delete the tokens of another user')
    }

    await this.#userService.deleteAuthenticationToken(
      id as XoUser['id'],
      authenticationTokenId as XoAuthenticationToken['id']
    )
  }

  /**
   * You can only update the description of your own authentication tokens
   *
   * Pass `null` as description to remove it
   *
   * @example id "me"
   * @example authenticationTokenId "N6Wp0SlQ3SI9s3aCXp4RkyN0pmEbFKnTqxFKGzWTY5k"
   * @example body {"description": "token for CLI usage"}
   */
  @Extension('x-mcp-exposure', 'confirm')
  @Patch('{id}/authentication_tokens/{authenticationTokenId}')
  @Middlewares(json())
  @Security('*', ['acl'])
  @SuccessResponse(noContentResp.status, noContentResp.description)
  @Response(forbiddenOperationResp.status, forbiddenOperationResp.description)
  @Response(notFoundResp.status, notFoundResp.description)
  @Response(invalidParameters.status, invalidParameters.description)
  async updateAuthenticationToken(
    @Path() id: string,
    @Path() authenticationTokenId: string,
    @Body() body: { description: string | null }
  ): Promise<void> {
    const me = this.restApi.getCurrentUser()
    if (me.id !== id) {
      throw forbiddenOperation('update authentication token', 'you can only update your own tokens')
    }

    await this.#userService.updateAuthenticationToken(
      id as XoUser['id'],
      authenticationTokenId as XoAuthenticationToken['id'],
      { description: body.description }
    )
  }

  /**
   * An admin has no privileges listed as RBAC does not apply to them
   *
   * Returns all ACL privileges that match the following privilege:
   * - resource: acl-privilege, action: read (if not self)
   *
   * @example id "me"
   * @example fields "id,action,resource"
   * @example filter "action:create"
   * @example limit 42
   */
  @Example(aclPrivilegeIds)
  @Example(partialAclPrivileges)
  @Extension('x-mcp-exposure', 'allow')
  @Get('{id}/acl-privileges')
  @Security('*', ['acl'])
  @Tags('rbacs')
  @Response(notFoundResp.status, notFoundResp.description)
  async getUserPrivileges(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() fields?: string,
    @Query() ndjson?: boolean,
    @Query() filter?: string,
    @Query() limit?: number
  ): SendObjects<Partial<Unbrand<AnyPrivilege>>> {
    const userId = id as XoUser['id']
    const currentUser = this.restApi.getCurrentUser()

    const userPrivileges = (await this.restApi.xoApp.getAclV2UserPrivileges(userId)) as AnyPrivilege[]

    return this.sendObjects(limitAndFilterArray(userPrivileges, { filter }), req, {
      path: 'acl-privileges',
      limit,
      privilege: currentUser.id === userId ? undefined : { action: 'read', resource: 'acl-privilege' },
    })
  }
}
