import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { noSuchObject } from 'xo-common/api-errors.js'

import { ApiError } from '../helpers/error.helper.mjs'
import { getProxyVms, ProxyController } from './proxy.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const proxyId = 'e625ea0c-a876-405a-b838-109d762efe88'

const updaterState = { level: 'info', message: 'xoa is up to date', state: 'xoa-up-to-date' }

const unreachableErrors = [
  Object.assign(new TypeError('fetch failed'), { code: 'PROXY_UNREACHABLE' }),
  Object.assign(new Error('cannot get the proxy address'), { code: 'PROXY_UNREACHABLE' }),
]

function createController(result: () => Promise<unknown>) {
  const calls: unknown[] = []
  const record =
    (method: string) =>
    async (...args: unknown[]) => {
      calls.push([method, ...args])
      return result()
    }
  const restApi = {
    xoApp: {
      checkProxyHealth: record('checkProxyHealth'),
      getProxyApplianceUpdaterState: record('getProxyApplianceUpdaterState'),
    },
  } as unknown as RestApi
  const controller = new ProxyController(restApi)
  return { calls, controller }
}

for (const [method, xoAppMethod, xoAppResult, expected] of [
  ['getProxyHealth', 'checkProxyHealth', undefined, { success: true }],
  ['getProxyApplianceUpdaterState', 'getProxyApplianceUpdaterState', updaterState, updaterState],
] as const) {
  describe(`ProxyController.${method}`, () => {
    it(`forwards the id to ${xoAppMethod} and returns the result`, async () => {
      const { calls, controller } = createController(async () => xoAppResult)

      assert.deepEqual(await controller[method](proxyId), expected)
      assert.deepEqual(calls, [[xoAppMethod, proxyId]])
    })

    for (const unreachableError of unreachableErrors) {
      it(`throws a 502 ApiError on "${unreachableError.message}"`, async () => {
        const { controller } = createController(async () => {
          throw unreachableError
        })

        await assert.rejects(
          controller[method](proxyId),
          error => error instanceof ApiError && error.status === 502 && error.message === 'Proxy unreachable'
        )
      })
    }

    it('rethrows unrelated errors unchanged', async () => {
      const unrelatedError = new Error('401 Unauthorized')
      const { controller } = createController(async () => {
        throw unrelatedError
      })

      await assert.rejects(controller[method](proxyId), error => error === unrelatedError)
    })
  })
}

describe('ProxyController.deleteProxy', () => {
  it('forwards the id to destroyProxy', async () => {
    const calls: unknown[] = []
    const restApi = {
      xoApp: {
        destroyProxy: async (id: string) => {
          calls.push(['destroyProxy', id])
        },
      },
    } as unknown as RestApi
    const controller = new ProxyController(restApi)

    await controller.deleteProxy(proxyId)

    assert.deepEqual(calls, [['destroyProxy', proxyId]])
  })
})

describe('getProxyVms', () => {
  const vmId = '613f541c-4bed-fc77-7ca8-2db6b68f079c'
  const vm = { id: vmId, type: 'VM' }

  function createRestApi(proxy: { vmUuid?: string }, getObject: (id: string, type: string) => unknown) {
    return {
      xoApp: { getProxy: async () => proxy },
      getObject,
    } as unknown as RestApi
  }

  it('returns the VM of the proxy', async () => {
    const restApi = createRestApi({ vmUuid: vmId }, (id, type) => {
      assert.deepEqual([id, type], [vmId, 'VM'])
      return vm
    })

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [vm])
  })

  it('returns no VM when the proxy has none', async () => {
    const restApi = createRestApi({}, () => assert.fail('getObject must not be called'))

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [])
  })

  it('returns no VM when the VM of the proxy no longer exists', async () => {
    const restApi = createRestApi({ vmUuid: vmId }, id => {
      throw noSuchObject(id, 'VM')
    })

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [])
  })

  it('returns no VM when the proxy no longer exists', async () => {
    const restApi = {
      xoApp: {
        getProxy: async (id: string) => {
          throw noSuchObject(id, 'proxy')
        },
      },
      getObject: () => assert.fail('getObject must not be called'),
    } as unknown as RestApi

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [])
  })

  it('rethrows unrelated errors', async () => {
    const unrelatedError = new Error('unexpected')
    const restApi = createRestApi({ vmUuid: vmId }, () => {
      throw unrelatedError
    })

    await assert.rejects(getProxyVms(restApi, proxyId as never), error => error === unrelatedError)
  })
})
