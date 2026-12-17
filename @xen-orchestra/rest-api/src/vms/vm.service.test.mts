import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { XoVbd, XoVdi, XoVm } from '@vates/types'
import { VM_POWER_STATE } from '@vates/types'
import { incorrectState, invalidParameters } from 'xo-common/api-errors.js'
import type { RestApi } from '../rest-api/rest-api.mjs'
import type { XoError } from '../helpers/helper.type.mjs'

import { VmService } from './vm.service.mjs'

const VM_ID = 'f07ab729-c0e8-721c-45ec-f11276377030' as XoVm['id']
const OTHER_VM_ID = '613f541c-4bed-fc77-7ca8-2db6b68f079c' as XoVm['id']
const CD_1_ID = '5f9a4c0b-3548-6171-4396-699a0e56cc60' as XoVbd['id']
const CD_2_ID = '60c7c9b6-35ba-1791-67b5-6aaf90eea11d' as XoVbd['id']
const EMPTY_CD_ID = '0f8a2c1e-8a8c-4a5f-9d2e-6d6b0d1a3c55' as XoVbd['id']
const DISK_ID = '9b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9' as XoVbd['id']
const FOREIGN_CD_ID = 'c3d4e5f6-0718-4293-a4b5-c6d7e8f90a1b' as XoVbd['id']
const ISO_ID = '2e1b6c1f-3d0a-4c47-9b38-3b1f3a7c2d10' as XoVdi['id']

const vbds = {
  [CD_1_ID]: { id: CD_1_ID, is_cd_drive: true, VDI: ISO_ID, VM: VM_ID },
  [CD_2_ID]: { id: CD_2_ID, is_cd_drive: true, VDI: ISO_ID, VM: VM_ID },
  [EMPTY_CD_ID]: { id: EMPTY_CD_ID, is_cd_drive: true, VM: VM_ID },
  [DISK_ID]: { id: DISK_ID, is_cd_drive: false, VDI: ISO_ID, VM: VM_ID },
  [FOREIGN_CD_ID]: { id: FOREIGN_CD_ID, is_cd_drive: true, VDI: ISO_ID, VM: OTHER_VM_ID },
}

const vbdRef = (id: XoVbd['id']) => `OpaqueRef:${id}`

function createRestApi({
  ejectError,
  power_state = VM_POWER_STATE.RUNNING,
  vbdIds = [CD_1_ID, EMPTY_CD_ID, DISK_ID],
}: {
  ejectError?: Error
  power_state?: VM_POWER_STATE
  vbdIds?: XoVbd['id'][]
} = {}) {
  const calls: unknown[][] = []

  const xapi = {
    async callAsync(...args: unknown[]) {
      calls.push(args)
      if (ejectError !== undefined) {
        throw ejectError
      }
    },
  }

  const vm = { id: VM_ID, power_state, $VBDs: vbdIds }
  const restApi = {
    // the VmService constructor gets its dependencies from the IOC container, unused here
    ioc: { get: () => ({}) },
    getObject: (id: string) => (id === VM_ID ? vm : vbds[id]),
    getXapiObject: (id: XoVbd['id']) => ({ $ref: vbdRef(id), $xapi: xapi }),
  } as unknown as RestApi

  return { calls, vmService: new VmService(restApi) }
}

describe('VmService.ejectCd', () => {
  for (const power_state of [VM_POWER_STATE.PAUSED, VM_POWER_STATE.SUSPENDED]) {
    it(`refuses a ${power_state} VM`, async () => {
      const { calls, vmService } = createRestApi({ power_state })

      await assert.rejects(vmService.ejectCd(VM_ID), (error: unknown) => {
        assert(incorrectState.is(error, { property: 'power_state' }))
        return true
      })
      assert.deepEqual(calls, [])
    })
  }

  it('ejects the inserted CD of a halted VM', async () => {
    const { calls, vmService } = createRestApi({ power_state: VM_POWER_STATE.HALTED })

    await vmService.ejectCd(VM_ID)
    assert.deepEqual(calls, [['VBD.eject', vbdRef(CD_1_ID)]])
  })

  describe('without vbdIds', () => {
    it('does nothing when no CD is inserted', async () => {
      const { calls, vmService } = createRestApi({ vbdIds: [EMPTY_CD_ID, DISK_ID] })

      await vmService.ejectCd(VM_ID)
      assert.deepEqual(calls, [])
    })

    it('ejects the only inserted CD', async () => {
      const { calls, vmService } = createRestApi()

      await vmService.ejectCd(VM_ID)
      assert.deepEqual(calls, [['VBD.eject', vbdRef(CD_1_ID)]])
    })

    it('refuses to choose between several inserted CDs and lists them', async () => {
      const { calls, vmService } = createRestApi({ vbdIds: [CD_1_ID, EMPTY_CD_ID, DISK_ID, CD_2_ID] })

      await assert.rejects(vmService.ejectCd(VM_ID), (error: XoError) => {
        assert(invalidParameters.is(error))
        assert.deepEqual(error.data, { errors: { vbdIds: [CD_1_ID, CD_2_ID] } })
        return true
      })
      assert.deepEqual(calls, [])
    })
  })

  describe('with vbdIds', () => {
    it('ejects the given CDs, even when several are inserted', async () => {
      const { calls, vmService } = createRestApi({ vbdIds: [CD_1_ID, CD_2_ID, EMPTY_CD_ID] })

      await vmService.ejectCd(VM_ID, [CD_2_ID, CD_1_ID])
      assert.deepEqual(calls, [
        ['VBD.eject', vbdRef(CD_2_ID)],
        ['VBD.eject', vbdRef(CD_1_ID)],
      ])
    })

    it('ejects nothing with an empty list', async () => {
      const { calls, vmService } = createRestApi()

      await vmService.ejectCd(VM_ID, [])
      assert.deepEqual(calls, [])
    })

    for (const [description, vbdId] of [
      ['of another VM', FOREIGN_CD_ID],
      ['which is not a CD drive', DISK_ID],
    ] as const) {
      it(`refuses a VBD ${description} before ejecting anything`, async () => {
        const { calls, vmService } = createRestApi()

        await assert.rejects(vmService.ejectCd(VM_ID, [CD_1_ID, vbdId]), (error: XoError) => {
          assert(invalidParameters.is(error))
          assert.match(error.message, new RegExp(vbdId))
          return true
        })
        assert.deepEqual(calls, [])
      })
    }
  })

  it('ignores an already empty drive', async () => {
    const error = Object.assign(new Error('VBD_IS_EMPTY'), { code: 'VBD_IS_EMPTY' })
    const { calls, vmService } = createRestApi({ ejectError: error })

    await vmService.ejectCd(VM_ID, [EMPTY_CD_ID])
    assert.deepEqual(calls, [['VBD.eject', vbdRef(EMPTY_CD_ID)]])
  })

  it('propagates the other XAPI errors', async () => {
    const error = Object.assign(new Error('VM_BAD_POWER_STATE'), { code: 'VM_BAD_POWER_STATE' })
    const { vmService } = createRestApi({ ejectError: error })

    await assert.rejects(vmService.ejectCd(VM_ID), error)
  })
})
