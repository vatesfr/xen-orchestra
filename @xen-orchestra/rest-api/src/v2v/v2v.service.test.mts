import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Task } from '@vates/task'
import { V2V_ERROR_CODE } from '@vates/types'

import { ApiError } from '../helpers/error.helper.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import type { V2vVmPlan } from './v2v.plan.mjs'
import { V2vService } from './v2v.service.mjs'
import type { V2vStartBody } from './v2v.type.mjs'

const connection = { username: 'user', password: 'password' }

describe('V2vService.toConnectionParams', function () {
  it('verifies the certificate unless asked not to', function () {
    assert.equal(V2vService.toConnectionParams({ ...connection, host: 'vc' }).sslVerify, true)
    assert.equal(V2vService.toConnectionParams({ ...connection, host: 'vc', skipSslCheck: true }).sslVerify, false)
  })

  it('adds the port to the host, unless it is the default one', function () {
    assert.equal(V2vService.toConnectionParams({ ...connection, host: ' vc ', port: 8443 }).host, 'vc:8443')
    assert.equal(V2vService.toConnectionParams({ ...connection, host: 'vc', port: 443 }).host, 'vc')
  })

  it('brackets an IPv6 address', function () {
    assert.equal(V2vService.toConnectionParams({ ...connection, host: 'fe80::1', port: 8443 }).host, '[fe80::1]:8443')
    assert.equal(V2vService.toConnectionParams({ ...connection, host: '[fe80::1]' }).host, '[fe80::1]')
  })

  it('keeps the username', function () {
    assert.equal(V2vService.toConnectionParams({ ...connection, host: 'vc' }).user, 'user')
  })
})

describe('V2vService#getInventory', function () {
  function createService(getEsxiInventory: () => Promise<never>) {
    return new V2vService({ xoApp: { getEsxiInventory } } as unknown as RestApi)
  }

  it('rejects refused credentials with a 422, not a 401 which would open the browser prompt', async function () {
    const loginError = Object.assign(new Error('Cannot complete login'), { code: 'InvalidLogin' })
    const service = createService(() => Promise.reject(loginError))

    await assert.rejects(service.getInventory({ ...connection, host: 'vc' }), error => {
      assert(error instanceof ApiError)
      assert.equal(error.status, 422)
      assert.deepEqual(error.data, { code: V2V_ERROR_CODE.INVALID_CREDENTIALS, host: 'vc' })
      assert.equal(error.cause, loginError)
      return true
    })
  })

  it('lets the other errors through', async function () {
    const networkError = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
    const service = createService(() => Promise.reject(networkError))

    await assert.rejects(service.getInventory({ ...connection, host: 'vc' }), networkError)
  })
})

describe('V2vService#getStatus', function () {
  it('reports the dependency check of xo-server as is', async function () {
    const status = { vectura: { status: 'error', error: 'vectura is not runnable: ENOENT' } } as const
    const service = new V2vService({ xoApp: { checkEsxiDependencies: async () => status } } as unknown as RestApi)

    assert.deepEqual(await service.getStatus(), status)
  })
})

describe('V2vService#start', function () {
  const plans = ['1', '2', '3', '4'].map(id => ({ id, name: `VM ${id}` }) as V2vVmPlan)

  // imports the 4 VMs in a task, `importVm` stands for the import of one VM
  function startImport(
    importVm: (id: string, task: Task) => Promise<string>,
    { concurrency, stopOnError }: Pick<V2vStartBody, 'concurrency' | 'stopOnError'>
  ) {
    const imported: string[] = []
    const subtasks: unknown[] = []
    const task = new Task({
      onProgress: (event: { parentId?: string; properties?: { sourceVmId?: string }; type: string }) => {
        if (event.type === 'start' && event.parentId !== undefined) {
          subtasks.push(event.properties?.sourceVmId)
        }
      },
    })
    const service = new V2vService({
      xoApp: {
        migrationfromEsxi: ({ vm }: { vm: string }) => {
          imported.push(vm)
          return importVm(vm, task)
        },
      },
    } as unknown as RestApi)
    const body = { connection: { ...connection, host: 'vc' }, concurrency, stopOnError } as V2vStartBody
    return { imported, result: task.run(() => service.start(task, body, plans)), subtasks }
  }

  // aborts the whole import during the import of the VM `abortedDuring`, the imports follow the abort of their task
  const abortDuring = (abortedDuring: string) => async (id: string, task: Task) => {
    const signal = Task.abortSignal!
    if (id === abortedDuring) {
      task.abort()
    } else {
      await new Promise(resolve => setImmediate(resolve))
    }
    signal.throwIfAborted()
    return `uuid of ${id}`
  }

  for (const stopOnError of [false, true]) {
    it(`does not import the queued VMs once aborted, with stopOnError: ${stopOnError}`, async function () {
      const { imported, result, subtasks } = startImport(abortDuring('2'), { concurrency: 2, stopOnError })

      await assert.rejects(result)
      assert.deepEqual(imported, ['1', '2'])
      assert.deepEqual(subtasks, ['1', '2'])
    })
  }

  it('gives the VMs imported before the abort', async function () {
    const { imported, result } = startImport(abortDuring('2'), { concurrency: 1, stopOnError: false })

    await assert.rejects(result, { succeeded: { 1: 'uuid of 1' } })
    assert.deepEqual(imported, ['1', '2'])
  })

  it('imports the other VMs after the failure of one, without an abort', async function () {
    const { imported, result } = startImport(
      async id => {
        if (id === '1') {
          throw new Error('import failure')
        }
        return `uuid of ${id}`
      },
      { concurrency: 2, stopOnError: false }
    )

    await assert.rejects(result, { succeeded: { 2: 'uuid of 2', 3: 'uuid of 3', 4: 'uuid of 4' } })
    assert.deepEqual(imported, ['1', '2', '3', '4'])
  })
})
