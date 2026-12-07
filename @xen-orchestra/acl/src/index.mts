import type { XoUser } from '@vates/types/xo'

import { SUPPORTED_ACTIONS_BY_RESOURCE } from './actions/index.mjs'
import {
  Privilege as CPrivilege,
  TPrivilege as Privilege,
  SupportedActions,
  SupportedActionsByResource,
  SupportedResource,
  UNKNOWN,
} from './class/privilege.mjs'

// Export all types constructed using SUPPORTED_ACTIONS_BY_RESOURCE
export type { Privilege, SupportedActions, SupportedActionsByResource, SupportedResource }
export { SUPPORTED_ACTIONS_BY_RESOURCE }

export type * from './generated/privilege-types.mjs'

export { RBAC_RESOURCE_BY_XAPI_TYPE, XAPI_TYPE_BY_RBAC_RESOURCE } from './xapi-resource.mjs'
export type { XapiRbacResource } from './xapi-resource.mjs'

import { AnyPrivilege } from './generated/privilege-types.mjs'
import type { Resolver } from 'complex-matcher'

export type AnyPrivilegeOnParam = {
  [Resource in SupportedResource]: {
    user: XoUser
    resource: Resource
    action: SupportedActions<Resource>
    objects: object | object[]
    knownFields?: string[]
  }
}[SupportedResource]

export function hasPrivilegeOn<T extends SupportedResource>(
  {
    user,
    action,
    resource,
    objects,
    userPrivileges,
    knownFields,
  }: {
    user: XoUser
    resource: T
    action: SupportedActions<T>
    objects: object | object[]
    userPrivileges: AnyPrivilege[]
    knownFields?: string[]
  },
  resolver?: Resolver
) {
  // Function that will be called outside of the module
  // We cannot be sure types are respected
  if (typeof user?.permission !== 'string') {
    throw new TypeError('user.permission must be a string')
  }

  if (typeof action !== 'string') {
    throw new TypeError('action must be a string')
  }

  if (typeof resource !== 'string') {
    throw new TypeError('resource must be a string')
  }

  if (objects === undefined) {
    throw new TypeError('objects must be defined')
  }

  CPrivilege.checkActionIsValid(resource, action as SupportedActions<typeof resource>)

  if (user.permission === 'admin') {
    return true
  }

  const effectsByObject = new Map<object, { known: boolean; effect: Privilege<T>['effect'] }[]>()
  if (Array.isArray(objects)) {
    objects.forEach(obj => effectsByObject.set(obj, []))
  } else {
    effectsByObject.set(objects, [])
  }

  for (const userPrivilege of userPrivileges) {
    const privilege = new CPrivilege(userPrivilege as Privilege<typeof userPrivilege.resource>, resolver)

    for (const [object, effects] of effectsByObject.entries()) {
      const result = privilege.match({ action, resource, object, knownFields })
      if (!result) {
        continue
      }
      effects.push({ known: result !== UNKNOWN, effect: privilege.effect })
    }
  }

  let isUndecidable = false
  for (const effects of effectsByObject.values()) {
    let hasAllow = false
    let hasKnownAllow = false
    let hasUnknownDeny = false

    for (const { known, effect } of effects) {
      if (effect === 'allow') {
        hasAllow = true
        hasKnownAllow ||= known
      } else if (known) {
        return false
      } else {
        hasUnknownDeny = true
      }
    }

    if (!hasAllow) {
      return false
    }

    // do not throw yet: another object may still be known to be denied
    if (hasUnknownDeny || !hasKnownAllow) {
      isUndecidable = true
    }
  }

  if (isUndecidable) {
    const error: Error & { code?: string } = new Error(
      `The privilege couldn't be decided because the object is missing fields the selectors need. action: ${action}, resource: ${resource}`
    )
    error.code = 'RBAC_UNKNOWN_RESULT'
    throw error
  }

  return true
}

export function getMissingPrivileges(
  params: AnyPrivilegeOnParam[],
  userPrivileges: AnyPrivilege[],
  resolver?: Resolver
) {
  return params
    .filter(
      param =>
        !hasPrivilegeOn(
          {
            user: param.user,
            resource: param.resource,
            action: param.action as SupportedActions<typeof param.resource>,
            objects: param.objects,
            userPrivileges,
            knownFields: param.knownFields,
          },
          resolver
        )
    )
    .map(({ action, objects, resource }) => {
      let objectIds: unknown[] | undefined
      let objectId: unknown | undefined

      if (Array.isArray(objects)) {
        if (objects.length > 1) {
          objectIds = []
          objects.forEach(obj => {
            if ('id' in obj) {
              objectIds!.push(obj.id)
            }
          })
        } else {
          objects = objects?.[0] ?? {}
        }
      }
      if (!Array.isArray(objects)) {
        objectId = 'id' in objects ? objects.id : undefined
      }

      return {
        objectId,
        objectIds,
        action,
        resource,
      }
    })
}

export function hasPrivileges(params: AnyPrivilegeOnParam[], userPrivileges: AnyPrivilege[], resolver?: Resolver) {
  return getMissingPrivileges(params, userPrivileges, resolver).length === 0
}

export function filterObjectsWithPrivilege<Resource extends SupportedResource, Object extends object>(
  param: {
    user: XoUser
    resource: Resource
    action: SupportedActions<Resource>
    objects: Object[]
    userPrivileges: AnyPrivilege[]
    knownFields?: string[]
  },
  resolver?: Resolver
) {
  return param.objects.filter(obj => hasPrivilegeOn({ ...param, objects: obj }, resolver))
}

// Utils

/**
 * Mirror GetKeysRecursively from @vates/types
 */
export function getActionStrings<Resource extends SupportedResource, Actions = SupportedActions<Resource>>(
  resource: Resource
): Actions[] {
  type NestedActions = { [key: string]: boolean | NestedActions }

  function collectActions(obj: NestedActions, prefix?: Actions): Actions[] {
    const actions: Actions[] = ['*' as Actions]

    for (const [key, value] of Object.entries(obj)) {
      const action = (prefix !== undefined ? `${prefix}:${key}` : key) as Actions
      actions.push(action)

      if (typeof value === 'boolean') {
        continue
      }

      actions.push(...collectActions(value, action))
    }

    return actions
  }

  return collectActions(SUPPORTED_ACTIONS_BY_RESOURCE[resource])
}
