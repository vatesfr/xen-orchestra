import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { generateTotp } from '@vates/otp'
import { OBFUSCATED_VALUE } from '@vates/obfuscate'
import type { XoUser } from '@vates/types'
import { forbiddenOperation, incorrectState, invalidParameters } from 'xo-common/api-errors.js'

import { UserController } from './user.controller.mjs'
import { UserService } from './user.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const SECRET = 'BPHVIHDE6VXIXYTP2JA53RIOC54GS2RE'
const VALID_OTP = '123456'

const admin = { id: 'admin' as XoUser['id'], permission: 'admin', preferences: {} } as XoUser
const userWithoutOtp = { id: 'user-1' as XoUser['id'], permission: 'none', preferences: {} } as XoUser
// users are returned obfuscated by the REST API
const userWithOtp = {
  id: 'user-2' as XoUser['id'],
  email: 'user-2',
  groups: [],
  permission: 'none',
  preferences: {
    defaultHomeFilters: { VM: 'power_state:running' },
    otp: OBFUSCATED_VALUE,
    xsCredentials: { apikey: OBFUSCATED_VALUE, username: 'root' },
  },
} as XoUser

function createController(currentUser: XoUser) {
  const calls: unknown[] = []
  const users = [admin, userWithoutOtp, userWithOtp]
  const restApi = {
    getCurrentUser: () => currentUser,
    tasks: {
      create: () => ({ id: 'task-1', run: (fn: () => unknown) => fn() }),
    },
    xoApp: {
      getAuthenticationTokensForUser: async (userId: XoUser['id']) =>
        [{ id: 'token-1', user_id: userWithoutOtp.id }].filter(token => token.user_id === userId),
      getUser: async (id: XoUser['id']) => users.find(user => user.id === id),
      updateAuthenticationToken: async (...args: unknown[]) => {
        calls.push(['updateAuthenticationToken', ...args])
      },
      updateUser: async (...args: unknown[]) => {
        calls.push(['updateUser', ...args])
      },
      verifyUserOtp: async (...args: [XoUser['id'], string]) => {
        calls.push(['verifyUserOtp', ...args])
        return args[1] === VALID_OTP
      },
    },
  } as unknown as RestApi
  return { calls, controller: new UserController(restApi, new UserService(restApi)) }
}

const isInvalidParameters = (message: string) => (error: unknown) =>
  invalidParameters.is(error) && (error as Error).message === message
const isOtpIncorrectState = (error: unknown) => incorrectState.is(error, { property: 'preferences.otp' })

describe('UserController.updateUser', () => {
  it('replaces all the preferences, except OTP', async () => {
    const { calls, controller } = createController(admin)
    const sshKeys = [{ key: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI', title: 'laptop' }]
    // the obfuscated API key is sent back as is: xo-server restores it
    const xsCredentials = { apikey: OBFUSCATED_VALUE, username: 'admin' }

    await controller.updateUser(userWithOtp.id, { preferences: { sshKeys, xsCredentials } })

    assert.deepEqual(calls, [
      ['updateUser', userWithOtp.id, { preferences: { defaultHomeFilters: null, sshKeys, xsCredentials } }],
    ])
  })

  it('does not touch the preferences when they are not sent', async () => {
    const { calls, controller } = createController(admin)

    await controller.updateUser(userWithOtp.id, { name: 'new name' })

    assert.deepEqual(calls, [['updateUser', userWithOtp.id, { name: 'new name', preferences: undefined }]])
  })
})

describe('UserController.updateAuthenticationToken', () => {
  it('updates the description of your own token', async () => {
    const { calls, controller } = createController(userWithoutOtp)

    await controller.updateAuthenticationToken(userWithoutOtp.id, 'token-1', { description: 'CI token' })

    assert.deepEqual(calls, [
      ['updateAuthenticationToken', { id: 'token-1', user_id: userWithoutOtp.id }, { description: 'CI token' }],
    ])
  })

  it('throws forbiddenOperation for another user, even as an admin', async () => {
    const { calls, controller } = createController(admin)

    await assert.rejects(
      controller.updateAuthenticationToken(userWithoutOtp.id, 'token-1', { description: 'CI token' }),
      error => forbiddenOperation.is(error)
    )
    assert.deepEqual(calls, [])
  })
})

describe('UserController.enableOtp', () => {
  it('enables OTP with a valid code', async () => {
    const { calls, controller } = createController(userWithoutOtp)
    const otp = await generateTotp({ secret: SECRET })

    await controller.enableOtp(userWithoutOtp.id, { otp, secret: SECRET }, true)

    assert.deepEqual(calls, [['updateUser', userWithoutOtp.id, { preferences: { otp: SECRET } }]])
    assert.equal(controller.getStatus(), 204)
  })

  it('throws forbiddenOperation for another user', async () => {
    const { calls, controller } = createController(admin)
    const otp = await generateTotp({ secret: SECRET })

    await assert.rejects(controller.enableOtp(userWithoutOtp.id, { otp, secret: SECRET }, true), error =>
      forbiddenOperation.is(error)
    )
    assert.deepEqual(calls, [])
  })

  it('throws incorrectState when OTP is already enabled', async () => {
    const { calls, controller } = createController(userWithOtp)
    const otp = await generateTotp({ secret: SECRET })

    await assert.rejects(controller.enableOtp(userWithOtp.id, { otp, secret: SECRET }, true), isOtpIncorrectState)
    assert.deepEqual(calls, [])
  })

  it('throws invalidParameters for an invalid secret', async () => {
    const { calls, controller } = createController(userWithoutOtp)

    await assert.rejects(
      controller.enableOtp(userWithoutOtp.id, { otp: VALID_OTP, secret: 'not base32!' }, true),
      isInvalidParameters('invalid OTP secret')
    )
    assert.deepEqual(calls, [])
  })

  it('throws invalidParameters for a wrong code', async () => {
    const { calls, controller } = createController(userWithoutOtp)

    await assert.rejects(
      controller.enableOtp(userWithoutOtp.id, { otp: 'wrong', secret: SECRET }, true),
      isInvalidParameters('invalid OTP token')
    )
    assert.deepEqual(calls, [])
  })
})

describe('UserController.disableOtp', () => {
  it('disables your own OTP with a valid code', async () => {
    const { calls, controller } = createController(userWithOtp)

    await controller.disableOtp(userWithOtp.id, { otp: VALID_OTP }, true)

    assert.deepEqual(calls, [
      ['verifyUserOtp', userWithOtp.id, VALID_OTP],
      ['updateUser', userWithOtp.id, { preferences: { otp: null } }],
    ])
    assert.equal(controller.getStatus(), 204)
  })

  it('throws invalidParameters when disabling your own OTP without a code', async () => {
    const { calls, controller } = createController(userWithOtp)

    await assert.rejects(
      controller.disableOtp(userWithOtp.id, {}, true),
      isInvalidParameters('otp is required to disable your own OTP')
    )
    assert.deepEqual(calls, [])
  })

  it('throws invalidParameters when disabling your own OTP with a wrong code', async () => {
    const { calls, controller } = createController(userWithOtp)

    await assert.rejects(
      controller.disableOtp(userWithOtp.id, { otp: 'wrong' }, true),
      isInvalidParameters('invalid OTP token')
    )
    assert.deepEqual(calls, [['verifyUserOtp', userWithOtp.id, 'wrong']])
  })

  it('disables the OTP of another user without a code', async () => {
    const { calls, controller } = createController(admin)

    await controller.disableOtp(userWithOtp.id, undefined, true)

    assert.deepEqual(calls, [['updateUser', userWithOtp.id, { preferences: { otp: null } }]])
  })

  it('throws incorrectState when OTP is not enabled', async () => {
    const { calls, controller } = createController(admin)

    await assert.rejects(controller.disableOtp(userWithoutOtp.id, undefined, true), isOtpIncorrectState)
    assert.deepEqual(calls, [])
  })
})
