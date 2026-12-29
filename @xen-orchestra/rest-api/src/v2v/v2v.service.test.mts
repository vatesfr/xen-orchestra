import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { VatesTask } from '@vates/types/lib/vates/task'
import { V2V_ERROR_CODE, type HypervInventory } from '@vates/types'

import { ApiError } from '../helpers/error.helper.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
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
  it('reports the dependency checks of xo-server as they are, for every platform', async function () {
    const vmware = { vectura: { status: 'error', error: 'vectura is not runnable: ENOENT' } } as const
    const hyperv = { smb: { status: 'success' } } as const
    const service = new V2vService({
      xoApp: { checkEsxiDependencies: async () => vmware, checkHypervDependencies: async () => hyperv },
    } as unknown as RestApi)

    assert.deepEqual(await service.getStatus(), { ...vmware, ...hyperv })
  })
})

const hypervInventory: HypervInventory = {
  host: {
    computerName: 'HYPERV-01',
    caption: 'Microsoft Windows Server 2022 Datacenter',
    version: '10.0.20348',
    build: '20348',
    isClusterNode: false,
  },
  switches: [],
  vms: [
    {
      id: 'guid-1',
      name: 'web-01',
      notes: '',
      state: 'Off',
      powerState: 'poweredOff',
      generation: 2,
      firmware: 'uefi',
      secureBoot: false,
      cpus: 1,
      memory: 1,
      checkpointCount: 0,
      disks: [
        {
          key: 'scsi0:0',
          label: 'Hard Drive',
          controllerType: 'SCSI',
          controllerNumber: 0,
          controllerLocation: 0,
          capacity: 1,
          chainPaths: ['C:\\vms\\web-01.vhdx'],
          format: 'vhdx',
          isPassThrough: false,
          isShared: false,
        },
      ],
      nics: [],
    },
  ],
}

describe('V2vService with a Hyper-V source', function () {
  const hypervConnection = { ...connection, host: ' hyperv ', port: 5985, skipSslCheck: true }
  const hypervParams = { host: 'hyperv', port: 5985, username: 'user', password: 'password' }

  function createService(xoApp: object) {
    return new V2vService({ xoApp } as unknown as RestApi)
  }

  it('gives WinRM the port apart from the host, and no certificate option', function () {
    assert.deepEqual(V2vService.toHypervConnectionParams(hypervConnection), hypervParams)
    // the default port is the business of xo-server
    assert.equal(V2vService.toHypervConnectionParams({ ...connection, host: 'hyperv' }).port, undefined)
  })

  it('reads the inventory of the platform which is asked for', async function () {
    const calls: unknown[] = []
    const service = createService({
      getEsxiInventory: () => assert.fail('not a VMware source'),
      getHypervInventory: async (params: unknown) => {
        calls.push(params)
        return hypervInventory
      },
    })

    const inventory = await service.getInventory(hypervConnection, 'hyperv')

    assert.deepEqual(calls, [hypervParams])
    assert.equal(inventory.product, 'Microsoft Windows Server 2022 Datacenter')
    assert.deepEqual(
      inventory.vms.map(vm => vm.id),
      ['guid-1']
    )
  })

  for (const [code, expectedMessage] of [
    ['WINRM_AUTH_FAILED', /wrong user name or password, or account not allowed to use WinRM/],
    ['WINRM_ACCESS_DENIED', /not one of its administrators/],
  ] as const) {
    it(`rejects a login refused with ${code} as refused credentials, and tells what to check`, async function () {
      const loginError = Object.assign(new Error('HTTP 401'), { code })
      const service = createService({ getHypervInventory: () => Promise.reject(loginError) })

      await assert.rejects(service.getInventory(hypervConnection, 'hyperv'), error => {
        assert(error instanceof ApiError)
        assert.equal(error.status, 422)
        assert.match(error.message, expectedMessage)
        assert.deepEqual(error.data, { code: V2V_ERROR_CODE.INVALID_CREDENTIALS, host: ' hyperv ' })
        assert.equal(error.cause, loginError)
        return true
      })
    })
  }

  it('lets the other errors of WinRM through', async function () {
    const networkError = Object.assign(new Error('connect ECONNREFUSED'), { code: 'WINRM_UNREACHABLE' })
    const service = createService({ getHypervInventory: () => Promise.reject(networkError) })

    await assert.rejects(service.getInventory(hypervConnection, 'hyperv'), networkError)
  })

  const startBody: V2vStartBody = {
    connection: hypervConnection,
    defaults: { sr: 'sr-1', network: 'net-1', template: 'tpl-1' },
    vms: [{ id: 'guid-1', disks: { 'scsi0:0': 'sr-2' }, stopSource: true, startVm: true }],
  }

  it('refuses a launch with the problems of its Hyper-V VMs', async function () {
    const vhdInventory = structuredClone(hypervInventory)
    vhdInventory.vms[0].disks[0].format = 'vhd'
    const service = createService({ getHypervInventory: async () => vhdInventory })

    await assert.rejects(service.prepareStart(startBody, 'hyperv'), (error: { data?: unknown }) => {
      assert.deepEqual(error.data, {
        errors: [
          {
            vm: 'guid-1',
            field: 'disks',
            message: 'the disk scsi0:0 is not a VHDX file (vhd): convert it with Convert-VHD',
          },
        ],
      })
      return true
    })
  })

  const task = { set() {} } as unknown as VatesTask

  it('plans against the inventory of the platform, and imports each VM with its import', async function () {
    const calls: unknown[] = []
    const record = (method: string) => async (params: unknown) => {
      calls.push({ method, params })
      return 'uuid-1'
    }
    const service = createService({
      getHypervInventory: async () => hypervInventory,
      migrationFromHyperv: record('migrationFromHyperv'),
      migrationfromEsxi: record('migrationfromEsxi'),
    })
    const vmParams = {
      vm: 'guid-1',
      sr: 'sr-1',
      network: 'net-1',
      disks: { 'scsi0:0': 'sr-2' },
      nics: {},
      template: 'tpl-1',
      stopSource: true,
      startVm: true,
    }

    const plans = await service.prepareStart(startBody, 'hyperv')
    assert.deepEqual(await service.start(task, startBody, plans, 'hyperv'), { 'guid-1': 'uuid-1' })
    // the same plans, given to the import from VMware
    assert.deepEqual(await service.start(task, startBody, plans, 'vmware'), { 'guid-1': 'uuid-1' })

    assert.deepEqual(calls, [
      // no docking for a Hyper-V source
      { method: 'migrationFromHyperv', params: { ...hypervParams, ...vmParams } },
      {
        method: 'migrationfromEsxi',
        params: {
          host: 'hyperv:5985',
          user: 'user',
          password: 'password',
          sslVerify: false,
          docking: false,
          ...vmParams,
        },
      },
    ])
  })
})
