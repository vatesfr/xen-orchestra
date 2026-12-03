import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'
import { getMissingPrivileges, type AnyPrivilege, type AnyPrivilegeOnParam } from '@xen-orchestra/acl'
import type { XoUser } from '@vates/types'
import type { NextFunction, Response } from 'express'
import { invalidParameters } from 'xo-common/api-errors.js'

import { NetworkController, refuseEmptyUpdate, updateNetworkActions } from './network.controller.mjs'
import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const user = { id: 'user-1', permission: 'none' } as XoUser
const network = { id: 'network-1' }
const NETWORK_ID = '9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f'

function missingPrivileges(body: object, userPrivileges: AnyPrivilege[]) {
  const req = { body } as AuthenticatedRequest
  const params = updateNetworkActions({ req }).map(
    action => ({ user, resource: 'network', action, objects: [network] }) as AnyPrivilegeOnParam
  )
  return getMissingPrivileges(params, userPrivileges)
}

describe('updateNetworkActions', () => {
  it('refuses insecureNbd: true to a user with only update:insecureNbd, as it removes the nbd purpose', () => {
    const privileges = [
      { id: 'privilege-1', resource: 'network', action: 'update:insecureNbd', effect: 'allow', roleId: 'role-1' },
    ] as unknown as AnyPrivilege[]

    const missing = missingPrivileges({ insecureNbd: true }, privileges)

    assert.equal(missing.length, 1)
    assert.equal(missing[0].action, 'update:nbd')
  })

  it('refuses a string "true" for nbd, as tsoa coerces it to true before the handler runs', () => {
    const privileges = [
      { id: 'privilege-1', resource: 'network', action: 'update:nbd', effect: 'allow', roleId: 'role-1' },
    ] as unknown as AnyPrivilege[]

    const missing = missingPrivileges({ nbd: 'TRUE' }, privileges)

    assert.equal(missing.length, 1)
    assert.equal(missing[0].action, 'update:insecureNbd')
  })

  it('refuses a string "true" for insecureNbd', () => {
    const privileges = [
      { id: 'privilege-1', resource: 'network', action: 'update:insecureNbd', effect: 'allow', roleId: 'role-1' },
    ] as unknown as AnyPrivilege[]

    const missing = missingPrivileges({ insecureNbd: 'true' }, privileges)

    assert.equal(missing.length, 1)
    assert.equal(missing[0].action, 'update:nbd')
  })

  it('checks no paired privilege for a string "false"', () => {
    const missing = missingPrivileges({ nbd: 'false' }, [])

    assert.deepEqual(
      missing.map(({ action }) => action),
      ['update:nbd']
    )
  })
})

describe('refuseEmptyUpdate', () => {
  it('refuses an empty body with a 422 before the ACL resolves the network', () => {
    const next = mock.fn()

    assert.throws(
      () => refuseEmptyUpdate({ body: {} } as AuthenticatedRequest, {} as Response, next as NextFunction),
      invalidParameters.is
    )
    assert.equal(next.mock.callCount(), 0)
  })

  it('passes a body with a gated field on to the ACL with no error', () => {
    const next = mock.fn()

    refuseEmptyUpdate({ body: { name_label: 'label' } } as AuthenticatedRequest, {} as Response, next as NextFunction)

    assert.equal(next.mock.callCount(), 1)
    assert.deepEqual(next.mock.calls[0].arguments, [])
  })
})

describe('NetworkController.updateNetwork', () => {
  it('forwards only the seven declared fields to editNetwork, with the id the route got', async () => {
    const editCalls: unknown[][] = []
    const restApi = {
      xoApp: {
        getXapi: () => ({
          editNetwork: async (...args: unknown[]) => {
            editCalls.push(args)
          },
        }),
      },
    } as unknown as RestApi
    const controller = new NetworkController(restApi, {} as never)
    // not an object literal passed inline: an extra key is only allowed on a value, not on a fresh literal
    const body = {
      automatic: true,
      defaultIsLocked: false,
      insecureNbd: false,
      MTU: 9000,
      name_description: 'description',
      name_label: 'label',
      nbd: true,
      notAField: 'dropped',
    }

    await controller.updateNetwork(NETWORK_ID, body)

    assert.deepEqual(editCalls, [
      [
        NETWORK_ID,
        {
          automatic: true,
          defaultIsLocked: false,
          insecureNbd: false,
          MTU: 9000,
          name_description: 'description',
          name_label: 'label',
          nbd: true,
        },
      ],
    ])
  })
})
