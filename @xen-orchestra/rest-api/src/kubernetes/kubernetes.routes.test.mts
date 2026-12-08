import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { unauthorized } from 'xo-common/api-errors.js'

import {
  checkCapiSubPath,
  createAclRuleMatcher,
  createResponseFilter,
  getAclAction,
  getAclKnownFields,
  getAclObjects,
  KUBERNETES_ACL_RULES,
  kubernetesRoutes,
  resolveAclObjects,
  type KubernetesAclRule,
} from './kubernetes.routes.mjs'
import { ApiError } from '../helpers/error.helper.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const READ_CLUSTERS: KubernetesAclRule = {
  method: 'get',
  endpoint: '/kubernetes/clusters',
  privilege: { resource: 'kubernetes-cluster', action: 'read' },
}

const READ_CLUSTER: KubernetesAclRule = {
  method: 'get',
  endpoint: '/kubernetes/clusters/{id}',
  privilege: { resource: 'kubernetes-cluster', action: 'read' },
}

const READ_CLUSTER_CONFIG: KubernetesAclRule = {
  method: 'get',
  endpoint: '/kubernetes/clusters/{id}/config',
  privilege: { resource: 'kubernetes-cluster', action: 'read-config' },
}

const DELETE_CLUSTER: KubernetesAclRule = {
  method: 'delete',
  endpoint: '/kubernetes/clusters/{id}',
  privilege: { resource: 'kubernetes-cluster', action: 'delete' },
}

describe('createAclRuleMatcher', () => {
  const findAclRule = createAclRuleMatcher([READ_CLUSTERS, READ_CLUSTER, READ_CLUSTER_CONFIG, DELETE_CLUSTER])

  it('matches an endpoint without parameter', () => {
    assert.deepEqual(findAclRule('get', '/kubernetes/clusters'), { params: {}, rule: READ_CLUSTERS })
  })

  it('matches an endpoint with a parameter and extracts it', () => {
    assert.deepEqual(findAclRule('get', '/kubernetes/clusters/cluster-1'), {
      params: { id: 'cluster-1' },
      rule: READ_CLUSTER,
    })
  })

  it('decodes the extracted parameters', () => {
    assert.deepEqual(findAclRule('get', '/kubernetes/clusters/my%20cluster')?.params, { id: 'my cluster' })
  })

  it('matches the sub paths of an endpoint with a parameter', () => {
    assert.equal(findAclRule('get', '/kubernetes/clusters/cluster-1/config')?.rule, READ_CLUSTER_CONFIG)
  })

  it('does not match a parameter on several path segments', () => {
    // `/kubernetes/clusters/{id}` must not match this path, which has no rule
    assert.equal(findAclRule('get', '/kubernetes/clusters/cluster-1/nodes'), undefined)
  })

  it('takes the method into account', () => {
    assert.equal(findAclRule('delete', '/kubernetes/clusters/cluster-1')?.rule, DELETE_CLUSTER)
    assert.equal(findAclRule('post', '/kubernetes/clusters/cluster-1'), undefined)
  })

  it('does not match an unknown endpoint', () => {
    assert.equal(findAclRule('get', '/kubernetes/quotas'), undefined)
  })

  it('does not match a partial path', () => {
    assert.equal(findAclRule('get', '/kubernetes/clusters/cluster-1/'), undefined)
    assert.equal(findAclRule('get', '/other/kubernetes/clusters'), undefined)
  })

  it('uses the first matching rule', () => {
    const other: KubernetesAclRule = { ...READ_CLUSTERS, privilege: { resource: 'kubernetes-cluster', action: '*' } }

    assert.equal(createAclRuleMatcher([READ_CLUSTERS, other])('get', '/kubernetes/clusters')?.rule, READ_CLUSTERS)
    assert.equal(createAclRuleMatcher([other, READ_CLUSTERS])('get', '/kubernetes/clusters')?.rule, other)
  })

  it('never matches when there is no rule', () => {
    assert.equal(createAclRuleMatcher([])('get', '/kubernetes/clusters'), undefined)
  })
})

describe('getAclAction', () => {
  it('returns the action declared for each endpoint', () => {
    assert.equal(getAclAction('get', { url: '/kubernetes/clusters' }), 'read')
    assert.equal(getAclAction('post', { url: '/kubernetes/clusters' }), 'create')
    assert.equal(getAclAction('get', { url: '/kubernetes/clusters/cluster-1' }), 'read')
    assert.equal(getAclAction('delete', { url: '/kubernetes/clusters/cluster-1' }), 'delete')
    assert.equal(getAclAction('get', { url: '/kubernetes/clusters/cluster-1/nodes' }), 'read')
    assert.equal(getAclAction('get', { url: '/kubernetes/clusters/cluster-1/config' }), 'read-config')
  })

  it('ignores the query string', () => {
    assert.equal(getAclAction('get', { url: '/kubernetes/clusters?fields=name' }), 'read')
  })

  it('returns undefined when no privilege is declared for the endpoint', () => {
    // the request is then refused by the callback, unless the user is an administrator
    assert.equal(getAclAction('get', { url: '/kubernetes/quotas' }), undefined)
    assert.equal(getAclAction('put', { url: '/kubernetes/clusters/cluster-1' }), undefined)
  })

  it('declares an action for every method and endpoint of the rules', () => {
    for (const { endpoint, method, privilege } of KUBERNETES_ACL_RULES) {
      const url = endpoint.replace(/\{\w+\}/g, 'cluster-1')

      assert.equal(getAclAction(method, { url }), privilege.action, `${method} ${endpoint}`)
    }
  })
})

describe('getAclObjects', () => {
  it('returns the parameters of the endpoint', () => {
    assert.deepEqual(getAclObjects('get', { url: '/kubernetes/clusters/cluster-1' }), [{ id: 'cluster-1' }])
    assert.deepEqual(getAclObjects('get', { url: '/kubernetes/clusters/cluster-1/config' }), [{ id: 'cluster-1' }])
  })

  it('returns a single empty object for an endpoint without parameter', () => {
    assert.deepEqual(getAclObjects('post', { url: '/kubernetes/clusters' }), [{}])
  })

  it('returns no object for an endpoint which filters its own answer', () => {
    // the privilege is enforced on each cluster of the answer instead, so that a user who
    // may read one cluster may call the endpoint and sees only that one
    assert.deepEqual(getAclObjects('get', { url: '/kubernetes/clusters' }), [])
  })

  it('never returns an empty array for an endpoint which does not filter its answer', () => {
    // an empty array would make the privileges not be checked at all
    assert.deepEqual(getAclObjects('get', { url: '/kubernetes/quotas' }), [{}])
    assert.equal(getAclObjects('patch', { url: '/kubernetes/clusters' }).length, 1)
  })

  it('only the rules which filter their answer are checked against no object', () => {
    for (const rule of KUBERNETES_ACL_RULES) {
      if (rule.filtersResponse === true) {
        continue
      }

      const url = rule.endpoint.replace(/\{\w+\}/g, 'an-id')
      assert.equal(getAclObjects(rule.method, { url }).length, 1, `${rule.method} ${rule.endpoint}`)
    }
  })
})

describe('getAclKnownFields', () => {
  it('declares the parameters of the endpoint as the only known fields', () => {
    // a privilege selecting on any other field is then reported as undecidable rather than
    // silently failing to match, which would drop a `deny`
    assert.deepEqual(getAclKnownFields('get', { url: '/kubernetes/clusters/cluster-1' }), ['id'])
  })

  it('declares no known field for an endpoint without parameter', () => {
    assert.deepEqual(getAclKnownFields('post', { url: '/kubernetes/clusters' }), [])
  })
})

type ForwardRequest = (
  path: string,
  req: unknown,
  res: unknown,
  transformBody?: (body: unknown) => unknown
) => Promise<void>

const makeRestApi = ({
  permission = 'user',
  privileges = [],
  getCluster = async () => assert.fail('no cluster should be fetched'),
  forwardRequest = async () => assert.fail('no request should be forwarded'),
}: {
  permission?: string
  privileges?: unknown[]
  getCluster?: (id: string) => Promise<unknown>
  forwardRequest?: ForwardRequest
} = {}) =>
  ({
    getCurrentUser: () => ({ id: 'user-1', permission }),
    ioc: { get: () => ({ getCluster, forwardRequest }) },
    xoApp: { getAclV2UserPrivileges: async () => privileges },
  }) as unknown as RestApi

const READ_ALL = { action: 'read', resource: 'kubernetes-cluster', effect: 'allow' }

describe('resolveAclObjects', () => {
  it('replaces each object by the cluster its id names', async () => {
    const restApi = makeRestApi({ getCluster: async id => ({ id, name: 'prod' }) })

    assert.deepEqual(await resolveAclObjects(restApi, [{ id: 'cluster-1' }]), [{ id: 'cluster-1', name: 'prod' }])
  })

  it('keeps an object which has no id, as there is nothing to fetch', async () => {
    assert.deepEqual(await resolveAclObjects(makeRestApi(), [{}]), [{}])
  })

  it('keeps the object when CAPI does not answer one', async () => {
    const restApi = makeRestApi({ getCluster: async () => 'nope' })

    assert.deepEqual(await resolveAclObjects(restApi, [{ id: 'cluster-1' }]), [{ id: 'cluster-1' }])
  })
})

describe('createResponseFilter', () => {
  const privilege = { resource: 'kubernetes-cluster', action: 'read' } as KubernetesAclRule['privilege']

  it('does not filter the answer of an administrator', async () => {
    const filter = await createResponseFilter(makeRestApi({ permission: 'admin' }), privilege)

    assert.equal(filter, undefined)
  })

  it('keeps the clusters the user may read', async () => {
    const filter = await createResponseFilter(makeRestApi({ privileges: [READ_ALL] }), privilege)

    assert.deepEqual(filter!([{ id: 'cluster-1' }, { id: 'cluster-2' }]), [{ id: 'cluster-1' }, { id: 'cluster-2' }])
  })

  it('drops the clusters a deny applies to', async () => {
    // the whole point of the item: the deny selects on `name`, which the endpoint parameters
    // never carry, so it can only be applied to the objects of the answer
    const privileges = [READ_ALL, { ...READ_ALL, effect: 'deny', selector: 'name:prod' }]
    const filter = await createResponseFilter(makeRestApi({ privileges }), privilege)

    assert.deepEqual(
      filter!([
        { id: 'cluster-1', name: 'prod' },
        { id: 'cluster-2', name: 'dev' },
      ]),
      [{ id: 'cluster-2', name: 'dev' }]
    )
  })

  it('answers an empty list to a user with no privilege at all', async () => {
    const filter = await createResponseFilter(makeRestApi(), privilege)

    assert.deepEqual(filter!([{ id: 'cluster-1' }]), [])
  })

  it('refuses to answer a list it cannot filter', async () => {
    // a different shape would be answered unfiltered, which would leak every cluster
    const filter = await createResponseFilter(makeRestApi({ privileges: [READ_ALL] }), privilege)

    assert.throws(
      () => filter!({ items: [{ id: 'cluster-1' }] }),
      (error: unknown) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, 502)
        return true
      }
    )
  })
})

describe('the callback of the kubernetes routes', () => {
  function call(method: string, url: string, restApi: RestApi): Promise<unknown> {
    const route = kubernetesRoutes.find(({ method: routeMethod }) => routeMethod === method)
    assert.ok(route !== undefined, `no route is declared for ${method}`)

    return Promise.resolve(route.callback({ req: { url, method }, res: {}, restApi } as never))
  }

  it('refuses a user on an endpoint which declares no privilege', async () => {
    // nobody decided who may use such an endpoint, so it stays reserved to administrators
    const restApi = makeRestApi({ permission: 'user' })

    await assert.rejects(call('put', '/kubernetes/clusters/cluster-1', restApi), (error: unknown) => {
      assert.ok(unauthorized.is(error))
      return true
    })
  })

  it('lets an administrator use an endpoint which declares no privilege', async () => {
    let forwarded: string | undefined
    const restApi = makeRestApi({
      permission: 'admin',
      forwardRequest: async path => {
        forwarded = path
      },
    })

    await call('put', '/kubernetes/clusters/cluster-1', restApi)

    assert.equal(forwarded, 'kubernetes/clusters/cluster-1')
  })

  it('lets a user use an endpoint which declares a privilege, as the middleware checked it', async () => {
    let forwarded: string | undefined
    const restApi = makeRestApi({
      permission: 'user',
      forwardRequest: async path => {
        forwarded = path
      },
    })

    await call('get', '/kubernetes/clusters/cluster-1/nodes', restApi)

    assert.equal(forwarded, 'kubernetes/clusters/cluster-1/nodes')
  })

  it('refuses a path which cannot be safely forwarded, even to an administrator', async () => {
    const restApi = makeRestApi({ permission: 'admin' })

    await assert.rejects(call('get', '/kubernetes/clusters/../../ping', restApi), { status: 400 })
  })

  it('filters the clusters listed by a user', async () => {
    let transformBody: unknown
    const restApi = makeRestApi({
      permission: 'user',
      privileges: [READ_ALL],
      forwardRequest: async (_path, _req, _res, transform) => {
        transformBody = transform
      },
    })

    await call('get', '/kubernetes/clusters', restApi)

    assert.equal(typeof transformBody, 'function')
  })

  it('does not filter the clusters listed by an administrator', async () => {
    let transformBody: unknown = 'not set'
    const restApi = makeRestApi({
      permission: 'admin',
      forwardRequest: async (_path, _req, _res, transform) => {
        transformBody = transform
      },
    })

    await call('get', '/kubernetes/clusters', restApi)

    assert.equal(transformBody, undefined)
  })
})

describe('checkCapiSubPath', () => {
  it('accepts a regular path', () => {
    checkCapiSubPath('/clusters')
    checkCapiSubPath('/clusters/cluster-1/nodes')
    checkCapiSubPath('/clusters/my%20cluster')
  })

  it('refuses a parent directory segment', () => {
    assert.throws(() => checkCapiSubPath('/clusters/../../ping'), { status: 400 })
  })

  it('refuses an encoded parent directory segment', () => {
    assert.throws(() => checkCapiSubPath('/clusters/%2e%2e/ping'), { status: 400 })
  })

  it('refuses an encoded path separator', () => {
    assert.throws(() => checkCapiSubPath('/clusters/cluster%2f..%2fping'), { status: 400 })
  })

  it('refuses a malformed encoding', () => {
    assert.throws(() => checkCapiSubPath('/clusters/%zz'), { status: 400 })
  })
})
