import {
  getMissingPrivileges,
  type AnyPrivilegeOnParam,
  type AnyPrivilege,
  type SupportedActions,
  type SupportedResource,
} from '@xen-orchestra/acl'
import { createLogger } from '@xen-orchestra/log'
import type { Response, NextFunction } from 'express'
import type { AuthenticatedRequest, MaybePromise } from '../helpers/helper.type.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { iocContainer } from '../ioc/ioc.mjs'
import type { Branded, NonXapiXoRecord, XapiXoRecord, XoRecord } from '@vates/types'
import { ServiceIdentifier, ValidateError } from 'tsoa'
import { ApiError } from '../helpers/error.helper.mjs'
import { XAPI_TYPE_BY_RBAC_RESOURCE } from '../helpers/rbac.helper.mjs'

export const ACL_MIDDLEWARE_NAME = '_aclMiddleware'

const log = createLogger('xo:rest-api:middleware')

export function actionsFromBody<Resource extends SupportedResource>(
  actions: SupportedActions<Resource>[]
): (opts: { req: AuthenticatedRequest }) => SupportedActions<Resource>[] {
  return ({ req }) =>
    actions.filter(action => {
      const [, field] = action.split(':')
      return field in req.body
    })
}
export function actionFromBody<Resource extends SupportedResource>(action: SupportedActions<Resource>) {
  return opts => actionsFromBody([action])(opts)[0]
}

export function actionsIfNotSelfUser<Resource extends SupportedResource>(
  actions: SupportedActions<Resource>[]
): (opts: { req: AuthenticatedRequest; restApi: RestApi }) => SupportedActions<Resource>[] {
  return ({ req, restApi }) => {
    const currentUser = restApi.getCurrentUser()
    const userId = req.params.id

    if (currentUser.id !== userId) {
      return actions
    }

    return []
  }
}
export function actionIfNotSelfUser<Resource extends SupportedResource>(action: SupportedActions<Resource>) {
  return opts => actionsIfNotSelfUser([action])(opts)[0]
}

export function autoBindService<Service extends object, Method extends keyof Service>(
  serviceId: ServiceIdentifier<Service>,
  method: Method
) {
  return ({ restApi }: { restApi: RestApi }): Service[Method] => {
    const service = restApi.ioc.get(serviceId)

    const fn = service[method]
    if (typeof fn !== 'function') {
      throw new Error(`Invalid method: ${String(method)}`)
    }

    return fn.bind(service)
  }
}

/**
 * The fields of the objects which are known to the ACL check
 *
 * A selector reading any other field cannot be decided: the privilege is reported as
 * undecidable instead of silently failing to match, which would drop a `deny`. Declare it
 * whenever the objects handed to the check are partial, together with `resolveObjects`
 */
export type KnownFieldsResolver =
  | string[]
  | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => MaybePromise<string[]>)

/**
 * Fetches the complete objects, called only when the check could not be decided from the
 * partial ones
 */
export type ObjectsResolver = (opts: {
  req: AuthenticatedRequest
  restApi: RestApi
  objects: object[]
}) => MaybePromise<object[]>

function isUndecidable(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'RBAC_UNKNOWN_RESULT'
}

export type AclEntry = {
  [Resource in SupportedResource]: {
    resource: Resource
  } & (
    | {
        action:
          | SupportedActions<Resource>
          | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => SupportedActions<Resource> | undefined)
        actions?: never
      }
    | {
        actions:
          | SupportedActions<Resource>[]
          | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => SupportedActions<Resource>[])
        action?: never
      }
  ) &
    (
      | {
          objectIds: string[] | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => XoRecord['id'][])
          getObject?:
            | ((opts: { restApi: RestApi }) => (id: Branded<any>) => Promise<NonXapiXoRecord>)
            | ((opts: { restApi: RestApi }) => (id: Branded<any>) => XapiXoRecord)
          knownFields?: never
          resolveObjects?: never
        }
      | {
          objectId: string | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => XoRecord['id'])
          getObject?:
            | ((opts: { restApi: RestApi }) => (id: Branded<any>) => Promise<NonXapiXoRecord>)
            | ((opts: { restApi: RestApi }) => (id: Branded<any>) => XapiXoRecord)
          knownFields?: never
          resolveObjects?: never
        }
      | {
          objectIds?: never
          objectId?: never
          getObject?: never
          objects:
            | object[]
            | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => MaybePromise<object[]> | undefined)
          object?: never
          knownFields?: KnownFieldsResolver
          resolveObjects?: ObjectsResolver
        }
      | {
          objectIds?: never
          objectId?: never
          getObject?: never
          objects?: never
          object: object | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => MaybePromise<object> | undefined)
          knownFields?: KnownFieldsResolver
          resolveObjects?: ObjectsResolver
        }
    )
}[SupportedResource]

function normalizeAclEntry(acl: AclEntry) {
  const aclAction = acl.action
  const aclActions =
    'actions' in acl && acl.actions !== undefined
      ? acl.actions
      : typeof aclAction === 'function'
        ? (opts: { req: AuthenticatedRequest; restApi: RestApi }) => [aclAction(opts)]
        : [aclAction]

  const actionsResolver =
    typeof aclActions === 'function'
      ? (req: AuthenticatedRequest, restApi: RestApi) => aclActions({ req, restApi })
      : () => aclActions

  const base = {
    resource: acl.resource,
    actionsResolver,
    getObject: acl.getObject,
    knownFields: acl.knownFields,
    resolveObjects: acl.resolveObjects,
  }

  if ('objects' in acl && acl.objects !== undefined) {
    return { ...base, objects: acl.objects }
  }

  if ('object' in acl && acl.object !== undefined) {
    let objects:
      | object[]
      | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => MaybePromise<object[]> | undefined)
    if (typeof acl.object === 'function') {
      const fn = acl.object
      objects = async (opts: { req: AuthenticatedRequest; restApi: RestApi }) => [await fn(opts)]
    } else {
      objects = [acl.object]
    }
    return { ...base, objects }
  }

  if ('objectIds' in acl && acl.objectIds !== undefined) {
    return { ...base, objectIds: acl.objectIds }
  }

  if ('objectId' in acl && acl.objectId !== undefined) {
    let objectIds: string[] | ((opts: { req: AuthenticatedRequest; restApi: RestApi }) => string[])
    if (typeof acl.objectId === 'function') {
      const fn = acl.objectId
      objectIds = (opts: { req: AuthenticatedRequest; restApi: RestApi }) => [fn(opts)]
    } else {
      objectIds = [acl.objectId]
    }
    return { ...base, objectIds }
  }

  throw new Error('invalid ACL entry')
}

export function acl(acls: AclEntry | AclEntry[]) {
  acls = Array.isArray(acls) ? acls : [acls]
  const _acls = acls.map(normalizeAclEntry)

  async function middleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const restApi = iocContainer.get(RestApi)
    let user: ReturnType<typeof restApi.getCurrentUser>
    try {
      user = restApi.getCurrentUser()
    } catch (error) {
      log.warn('An unauthenticated user made its way to acl middleware', error)
      return next(error)
    }
    const invalidFields: { [key: string]: { message: string; value: unknown } } = {}
    const missingPrivilegeParams: AnyPrivilegeOnParam[] = []
    // the entry each param comes from, to resolve its objects if the check cannot be decided
    const aclByParam: ReturnType<typeof normalizeAclEntry>[] = []

    for (const acl of _acls) {
      let objects: object[] = []

      if ('objectIds' in acl) {
        let ids: { id: unknown; path?: string }[] = []
        if (typeof acl.objectIds === 'function') {
          try {
            ids = acl.objectIds({ req, restApi }).map(id => ({ id }))
          } catch (error) {
            return next(error)
          }
        } else {
          for (const path of acl.objectIds) {
            const id: unknown = path.split('.').reduce((obj, part) => obj?.[part], req)
            ids.push({ id, path })
          }
        }

        for (const { id, path } of ids) {
          if (id === undefined) {
            continue
          }
          if (typeof id !== 'string') {
            invalidFields[path ?? 'unknown'] = {
              message: 'invalid string value',
              value: id,
            }
            continue
          }
          if (Object.keys(invalidFields).length > 0) {
            // No need to get objects if we already known some params are invalid
            continue
          }

          try {
            const object =
              (await acl.getObject?.({ restApi })(id as XoRecord['id'])) ??
              restApi.getObject(id as XapiXoRecord['id'], XAPI_TYPE_BY_RBAC_RESOURCE[acl.resource])
            objects.push(object)
          } catch (error) {
            return next(error)
          }
        }
      }
      if ('objects' in acl) {
        if (typeof acl.objects === 'function') {
          const _objects = await acl.objects({ req, restApi })
          if (_objects !== undefined) {
            objects = _objects
          }
        } else {
          objects = acl.objects
        }
      }

      // We cast here to restore the discriminated union correlation between `resource` and `action`.
      // When rebuilding an object from individual properties of a discriminated union, TypeScript transform it into an union type
      //   { resource: SupportedResource, action: SupportedAction<SupportedResource> }
      // This loses the original correlation (e.g. it would allow invalid pairs like { resource: 'vgpu', action: 'snapshot' }).
      // The `as` cast re-asserts the discriminated union member type.
      let knownFields: string[] | undefined
      try {
        knownFields = typeof acl.knownFields === 'function' ? await acl.knownFields({ req, restApi }) : acl.knownFields
      } catch (error) {
        return next(error)
      }

      for (const action of acl.actionsResolver(req, restApi)) {
        if (action === undefined) {
          // action can be undefined, if the action is created from `actionFromBody` or `actionIfNotSelfUser`
          continue
        }

        missingPrivilegeParams.push({
          action,
          resource: acl.resource,
          objects,
          user,
          knownFields,
        } as AnyPrivilegeOnParam)
        aclByParam.push(acl)
      }
    }

    if (Object.keys(invalidFields).length > 0) {
      return next(new ValidateError(invalidFields, 'invalid parameters'))
    }

    if (user.permission === 'admin') {
      // Administrator users do not need to go further
      return next()
    }

    let userPrivileges: AnyPrivilege[]
    try {
      userPrivileges = (await restApi.xoApp.getAclV2UserPrivileges(user.id)) as AnyPrivilege[]
    } catch (error) {
      return next(error)
    }

    let missingPrivileges: ReturnType<typeof getMissingPrivileges>
    try {
      missingPrivileges = getMissingPrivileges(missingPrivilegeParams, userPrivileges)
    } catch (error) {
      if (!isUndecidable(error)) {
        return next(error)
      }

      // a privilege selects on a field the objects at hand do not carry: fetch the complete
      // objects from the entries which know how, and decide again
      try {
        const resolving = new Map<ReturnType<typeof normalizeAclEntry>, MaybePromise<object[]>>()

        await Promise.all(
          missingPrivilegeParams.map(async (param, i) => {
            const entry = aclByParam[i]
            const { resolveObjects } = entry
            if (resolveObjects === undefined) {
              return
            }

            // the same entry may have produced several params: its objects are fetched once
            let objects = resolving.get(entry)
            if (objects === undefined) {
              objects = resolveObjects({
                req,
                restApi,
                objects: Array.isArray(param.objects) ? param.objects : [param.objects],
              })
              resolving.set(entry, objects)
            }

            param.objects = await objects
            delete param.knownFields
          })
        )

        missingPrivileges = getMissingPrivileges(missingPrivilegeParams, userPrivileges)
      } catch (error) {
        if (!isUndecidable(error)) {
          return next(error)
        }

        // an undecidable privilege must never grant access
        log.warn('the privileges of a request could not be decided', { error })

        return next(new ApiError('not enough privileges', 403))
      }
    }

    if (missingPrivileges.length > 0) {
      return next(
        new ApiError('not enough privileges', 403, {
          data: {
            missingPrivileges,
          },
        })
      )
    }

    next()
  }

  Object.defineProperty(middleware, 'name', { value: ACL_MIDDLEWARE_NAME })
  return middleware
}
