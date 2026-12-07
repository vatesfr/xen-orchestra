import { unauthorized } from 'xo-common/api-errors.js'

import { ApiError } from '../helpers/error.helper.mjs'
import { createLogger } from '@xen-orchestra/log'
import { hasPrivilegeOn, SupportedActions, type AnyPrivilege } from '@xen-orchestra/acl'
import { KubernetesService } from './kubernetes.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import type { RouteDefinition } from '../router/types.mjs'

const log = createLogger('xo:rest-api:kubernetes-routes')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Every CAPI endpoint is proxied, the routes are mounted on a wildcard endpoint
export const KUBERNETES_WILDCARD_ENDPOINT = '/kubernetes/*'

const XO_PATH_PREFIX = '/kubernetes'
const CAPI_PATH_PREFIX = 'kubernetes'

// The only resource used by the rules for now, the privileges of a route are declared for
// a single resource
const KUBERNETES_ACL_RESOURCE = 'kubernetes-cluster'

//The methods proxied to CAPI
export const PROXIED_METHODS: readonly RouteDefinition['method'][] = ['get', 'post', 'put', 'patch', 'delete']

/**
 * Privilege required to use a kubernetes endpoint as a non administrator
 *
 * The endpoint is declared as it is exposed by XO (`/kubernetes/clusters/{id}/nodes`), with its parameters
 */
export type KubernetesAclRule = {
  method: RouteDefinition['method']
  endpoint: string
  privilege: { resource: typeof KUBERNETES_ACL_RESOURCE; action: SupportedActions<typeof KUBERNETES_ACL_RESOURCE> }
  /**
   * The endpoint answers a list, and enforces the privilege by dropping the objects the
   * user may not read instead of refusing the whole request
   */
  filtersResponse?: boolean
}

/**
 * The endpoints in this array can have their privileges configured,
 * otherwise they are only accessible to admins
 */
export const KUBERNETES_ACL_RULES: KubernetesAclRule[] = [
  {
    method: 'get',
    endpoint: '/kubernetes/clusters',
    privilege: {
      resource: 'kubernetes-cluster',
      action: 'read',
    },
    filtersResponse: true,
  },
  {
    method: 'post',
    endpoint: '/kubernetes/clusters',
    privilege: {
      resource: 'kubernetes-cluster',
      action: 'create',
    },
  },
  {
    method: 'get',
    endpoint: '/kubernetes/clusters/{id}',
    privilege: {
      resource: 'kubernetes-cluster',
      action: 'read',
    },
  },
  {
    method: 'delete',
    endpoint: '/kubernetes/clusters/{id}',
    privilege: {
      resource: 'kubernetes-cluster',
      action: 'delete',
    },
  },
  {
    method: 'get',
    endpoint: '/kubernetes/clusters/{id}/config',
    privilege: {
      resource: 'kubernetes-cluster',
      action: 'read-config',
    },
  },
  {
    method: 'get',
    endpoint: '/kubernetes/clusters/{id}/nodes',
    privilege: {
      resource: 'kubernetes-cluster',
      action: 'read',
    },
  },
]

/**
 * Throws if the path cannot be safely forwarded to CAPI
 */
export function checkCAPISubPath(subPath: string): void {
  for (const segment of subPath.split('/')) {
    let decodedSegment
    try {
      decodedSegment = decodeURIComponent(segment)
    } catch (error) {
      throw new ApiError(`the path segment "${segment}" is not correctly encoded`, 400)
    }

    if (decodedSegment === '..' || decodedSegment.includes('/')) {
      throw new ApiError(`the path segment "${segment}" is not allowed`, 400)
    }
  }
}

export type KubernetesAclRuleMatch = {
  rule: KubernetesAclRule
  params: Record<string, string>
}

/**
 * Compiles the given rules to be matched against the method and the path of a request
 *
 * Exported for testing
 */
export function createAclRuleMatcher(
  rules: KubernetesAclRule[]
): (method: string, path: string) => KubernetesAclRuleMatch | undefined {
  const compiledRules = rules.map(rule => {
    const paramNames: string[] = []

    const source = rule.endpoint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\w+)\\\}/g, (_, name: string) => {
      paramNames.push(name)
      return '([^/]+)'
    })

    return { paramNames, regExp: new RegExp(`^${source}$`), rule }
  })

  return function findAclRule(method, path) {
    for (const { paramNames, regExp, rule } of compiledRules) {
      if (rule.method !== method) {
        continue
      }

      const match = regExp.exec(path)
      if (match === null) {
        continue
      }

      const params: Record<string, string> = {}
      paramNames.forEach((name, index) => {
        params[name] = decodeURIComponent(match[index + 1])
      })

      return { params, rule }
    }
  }
}

const findAclRule = createAclRuleMatcher(KUBERNETES_ACL_RULES)

function getRequestPath(req: { url: string }): string {
  const queryStart = req.url.indexOf('?')

  return queryStart === -1 ? req.url : req.url.slice(0, queryStart)
}

/**
 * Returns the action required to use the requested endpoint, or `undefined` when no
 * privilege is declared for it
 *
 * Exported for testing
 */
export function getAclAction(
  method: RouteDefinition['method'],
  req: { url: string }
): KubernetesAclRule['privilege']['action'] | undefined {
  return findAclRule(method, getRequestPath(req))?.rule.privilege.action
}

/**
 * Returns the objects the privileges are checked against
 *
 * These objects are the parameters of the endpoint, not the clusters themselves: the
 * complete cluster is only fetched when a privilege needs a field it does not carry (see
 * `resolveAclObjects`).
 *
 * An endpoint which filters its own response is checked against no object at all: every
 * user who may read a cluster may call it, and only sees the clusters they may read.
 *
 * Exported for testing
 */
export function getAclObjects(method: RouteDefinition['method'], req: { url: string }): Record<string, string>[] {
  const match = findAclRule(method, getRequestPath(req))

  if (match?.rule.filtersResponse === true) {
    return []
  }

  return [match?.params ?? {}]
}

/**
 * Returns the fields of the objects of `getAclObjects`, so that a selector reading any
 * other field is reported as undecidable instead of silently failing to match
 *
 * Exported for testing
 */
export function getAclKnownFields(method: RouteDefinition['method'], req: { url: string }): string[] {
  return Object.keys(getAclObjects(method, req)[0] ?? {})
}

/**
 * Fetches the clusters the request is about, to decide a privilege which the parameters of
 * the endpoint were not enough for
 *
 * Exported for testing
 */
export async function resolveAclObjects(restApi: RestApi, objects: object[]): Promise<object[]> {
  const kubernetesService = restApi.ioc.get(KubernetesService)

  return Promise.all(
    objects.map(async object => {
      const { id } = object as { id?: unknown }
      if (typeof id !== 'string') {
        return object
      }

      const cluster = await kubernetesService.getCluster(id)

      return isRecord(cluster) ? cluster : object
    })
  )
}

/**
 * Builds the filter which drops, from a list answered by CAPI, the clusters the user may
 * not read, or `undefined` when the whole list may be answered as is
 *
 * Exported for testing
 */
export async function createResponseFilter(
  restApi: RestApi,
  privilege: KubernetesAclRule['privilege']
): Promise<((body: unknown) => unknown) | undefined> {
  const user = restApi.getCurrentUser()

  if (user.permission === 'admin') {
    return undefined
  }

  const userPrivileges = (await restApi.xoApp.getAclV2UserPrivileges(user.id)) as AnyPrivilege[]

  return body => {
    if (!Array.isArray(body)) {
      // the list cannot be filtered, so it must not be answered: CAPI changed its shape
      log.warn('cannot filter a kubernetes list which is not an array', { type: typeof body })

      throw new ApiError('unexpected answer from the kubernetes proxy', 502)
    }

    return body.filter(object => {
      if (!isRecord(object)) {
        return false
      }

      try {
        return hasPrivilegeOn({
          user,
          resource: privilege.resource,
          action: privilege.action,
          objects: object,
          userPrivileges,
        })
      } catch (error) {
        // an undecidable privilege must never grant access
        log.warn('could not decide the privileges on a kubernetes object', { error })

        return false
      }
    })
  }
}

export const kubernetesRoutes: RouteDefinition[] = PROXIED_METHODS.map(method => ({
  method,
  endpoint: KUBERNETES_WILDCARD_ENDPOINT,
  tags: ['kubernetes'],
  middlewares: [
    {
      name: 'acl',
      acls: {
        resource: KUBERNETES_ACL_RESOURCE,
        action: ({ req }) => getAclAction(method, req),
        objects: ({ req }) => getAclObjects(method, req),
        knownFields: ({ req }) => getAclKnownFields(method, req),
        resolveObjects: ({ restApi, objects }) => resolveAclObjects(restApi, objects),
      },
    },
  ],
  callback: async ({ req, res, restApi }) => {
    const path = getRequestPath(req)
    const match = findAclRule(method, path)

    // an endpoint without privilege can only be used by an administrator
    if (match === undefined && restApi.getCurrentUser().permission !== 'admin') {
      throw unauthorized()
    }

    const CAPISubPath = path.slice(XO_PATH_PREFIX.length)

    checkCAPISubPath(CAPISubPath)

    const transformBody =
      match?.rule.filtersResponse === true ? await createResponseFilter(restApi, match.rule.privilege) : undefined

    await restApi.ioc
      .get(KubernetesService)
      .forwardRequest(`${CAPI_PATH_PREFIX}${CAPISubPath}`, req, res, transformBody)
  },
}))
