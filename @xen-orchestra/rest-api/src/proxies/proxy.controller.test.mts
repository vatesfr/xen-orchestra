import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { forbiddenOperation, incorrectState, noSuchObject } from 'xo-common/api-errors.js'

import { ApiError } from '../helpers/error.helper.mjs'
import { getProxyVms, ProxyController } from './proxy.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const proxyId = 'e625ea0c-a876-405a-b838-109d762efe88'

const updaterState = { level: 'info', message: 'xoa is up to date', state: 'xoa-up-to-date' }

const unreachableErrors = [
  Object.assign(new TypeError('fetch failed'), { code: 'PROXY_UNREACHABLE' }),
  Object.assign(new Error('cannot get the proxy address'), { code: 'PROXY_UNREACHABLE' }),
]

const vmUuid = '9b4b3a5a-1d2c-4f6e-8a7b-0c1d2e3f4a5b'

function createController(
  result: () => Promise<unknown>,
  { proxy = { id: proxyId, vmUuid }, knownVm = true }: { proxy?: unknown; knownVm?: boolean } = {}
) {
  const calls: unknown[] = []
  const tasks: unknown[] = []
  const record =
    (method: string) =>
    async (...args: unknown[]) => {
      calls.push([method, ...args])
      return result()
    }
  const restApi = {
    tasks: {
      create: (properties: unknown) => {
        tasks.push(properties)
        return { id: 'task-1', properties, run: (fn: () => unknown) => fn() }
      },
    },
    xoApp: {
      checkProxyHealth: record('checkProxyHealth'),
      getProxy: async () => proxy,
      getProxyApplianceUpdaterState: record('getProxyApplianceUpdaterState'),
      hasObject: () => knownVm,
      upgradeProxyAppliance: record('upgradeProxyAppliance'),
    },
  } as unknown as RestApi
  const controller = new ProxyController(restApi)
  return { calls, controller, tasks }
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

describe('ProxyController.upgradeProxy', () => {
  it('upgrades in a task, leaving defaults to upgradeProxyAppliance', async () => {
    const { calls, controller, tasks } = createController(async () => undefined)

    await controller.upgradeProxy(proxyId, undefined, true)

    assert.deepEqual(calls, [['upgradeProxyAppliance', proxyId, {}]])
    assert.deepEqual(tasks, [
      {
        name: 'REST API: upgrade proxy appliance',
        objectId: proxyId,
        objectType: 'proxy',
        params: undefined,
        type: 'xo:rest-api:action',
      },
    ])
    assert.equal(controller.getStatus(), 204)
  })

  it('forwards the body as-is', async () => {
    const { calls, controller } = createController(async () => undefined)

    await controller.upgradeProxy(proxyId, { force: true, ignoreRunningJobs: false }, true)

    assert.deepEqual(calls, [['upgradeProxyAppliance', proxyId, { force: true, ignoreRunningJobs: false }]])
  })

  for (const [description, options] of [
    ['has no VM', { proxy: { id: proxyId, address: '192.0.2.1' } }],
    ['VM is not known by XO', { knownVm: false }],
  ] as const) {
    it(`throws an incorrect state error when forced and the proxy ${description}`, async () => {
      const { calls, controller } = createController(async () => undefined, options)

      await assert.rejects(controller.upgradeProxy(proxyId, { force: true }, true), error =>
        incorrectState.is(error, { object: proxyId, property: 'vmUuid' })
      )
      assert.deepEqual(calls, [])
    })
  }

  it('does not check the VM when not forced', async () => {
    const { calls, controller } = createController(async () => undefined, { knownVm: false })

    await controller.upgradeProxy(proxyId, { force: false }, true)

    assert.deepEqual(calls, [['upgradeProxyAppliance', proxyId, { force: false }]])
  })

  it('rethrows the running jobs error unchanged', async () => {
    const { controller } = createController(async () =>
      incorrectState({ actual: ['job-1'], expected: [], object: 'runningJobs' })
    )

    await assert.rejects(controller.upgradeProxy(proxyId, undefined, true), error =>
      incorrectState.is(error, { actual: ['job-1'], object: 'runningJobs' })
    )
  })

  it('rethrows unrelated errors unchanged', async () => {
    const unrelatedError = new Error('401 Unauthorized')
    const { controller } = createController(async () => {
      throw unrelatedError
    })

    await assert.rejects(controller.upgradeProxy(proxyId, undefined, true), error => error === unrelatedError)
  })

  it('returns the task id when not synchronous', async () => {
    const { controller } = createController(async () => undefined)

    assert.deepEqual(await controller.upgradeProxy(proxyId), { taskId: 'task-1' })
    assert.equal(controller.getStatus(), 202)
  })

  for (const unreachableError of unreachableErrors) {
    it(`throws a 502 ApiError on "${unreachableError.message}"`, async () => {
      const { controller } = createController(async () => {
        throw unreachableError
      })

      await assert.rejects(
        controller.upgradeProxy(proxyId, undefined, true),
        error => error instanceof ApiError && error.status === 502 && error.message === 'Proxy unreachable'
      )
    })
  }
})

function createUpdateController({ permission = 'admin' }: { permission?: string } = {}) {
  const calls: unknown[] = []
  const restApi = {
    getCurrentUser: () => ({ id: 'user-id', permission }),
    getObject: (...args: unknown[]) => {
      calls.push(['getObject', ...args])
    },
    xoApp: {
      updateProxy: async (...args: unknown[]) => {
        calls.push(['updateProxy', ...args])
      },
    },
  } as unknown as RestApi
  const controller = new ProxyController(restApi)
  return { calls, controller }
}

describe('ProxyController.updateProxy', () => {
  it('forwards the body to updateProxy after checking the VM exists', async () => {
    const { calls, controller } = createUpdateController()
    const body = { address: '192.168.1.10:443', name: 'My proxy', vmUuid }

    await controller.updateProxy(proxyId, body)

    assert.deepEqual(calls, [
      ['getObject', vmUuid, 'VM'],
      ['updateProxy', proxyId, body, { requireAddressOrVm: true }],
    ])
  })

  it('only forwards address, name and vmUuid', async () => {
    const { calls, controller } = createUpdateController()
    const body = { name: 'My proxy', authenticationToken: 'token' }

    await controller.updateProxy(proxyId, body)

    assert.deepEqual(calls, [
      [
        'updateProxy',
        proxyId,
        { address: undefined, name: 'My proxy', vmUuid: undefined },
        { requireAddressOrVm: true },
      ],
    ])
  })

  it('forwards null to remove address or vmUuid, requiring the proxy to keep one of them', async () => {
    const { calls, controller } = createUpdateController()

    await controller.updateProxy(proxyId, { address: null })

    assert.deepEqual(calls, [
      ['updateProxy', proxyId, { address: null, name: undefined, vmUuid: undefined }, { requireAddressOrVm: true }],
    ])
  })

  it('lets a non-admin change the name', async () => {
    const { calls, controller } = createUpdateController({ permission: 'none' })

    await controller.updateProxy(proxyId, { name: 'My proxy' })

    assert.deepEqual(calls, [
      [
        'updateProxy',
        proxyId,
        { address: undefined, name: 'My proxy', vmUuid: undefined },
        { requireAddressOrVm: true },
      ],
    ])
  })

  for (const body of [{ address: 'attacker:443' }, { address: null }, { vmUuid }, { vmUuid: null }]) {
    it(`refuses ${JSON.stringify(body)} to a non-admin`, async () => {
      const { calls, controller } = createUpdateController({ permission: 'none' })

      await assert.rejects(controller.updateProxy(proxyId, { name: 'My proxy', ...body }), error =>
        forbiddenOperation.is(error)
      )
      assert.deepEqual(calls, [])
    })
  }
})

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

  function createRestApi(vmUuid: string | undefined, getObject: (id: string, type: string) => unknown) {
    return {
      xoApp: { getProxyVmUuid: async () => vmUuid },
      getObject,
    } as unknown as RestApi
  }

  it('returns the VM of the proxy', async () => {
    const restApi = createRestApi(vmId, (id, type) => {
      assert.deepEqual([id, type], [vmId, 'VM'])
      return vm
    })

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [vm])
  })

  it('returns no VM when the proxy has none', async () => {
    const restApi = createRestApi(undefined, () => assert.fail('getObject must not be called'))

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [])
  })

  it('returns no VM when the VM of the proxy no longer exists', async () => {
    const restApi = createRestApi(vmId, id => {
      throw noSuchObject(id, 'VM')
    })

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [])
  })

  it('returns no VM when the proxy no longer exists', async () => {
    const restApi = {
      xoApp: {
        getProxyVmUuid: async (id: string) => {
          throw noSuchObject(id, 'proxy')
        },
      },
      getObject: () => assert.fail('getObject must not be called'),
    } as unknown as RestApi

    assert.deepEqual(await getProxyVms(restApi, proxyId as never), [])
  })

  it('rethrows unrelated errors', async () => {
    const unrelatedError = new Error('unexpected')
    const restApi = createRestApi(vmId, () => {
      throw unrelatedError
    })

    await assert.rejects(getProxyVms(restApi, proxyId as never), error => error === unrelatedError)
  })
})
