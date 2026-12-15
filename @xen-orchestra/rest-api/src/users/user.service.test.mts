import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { XoAuthenticationToken, XoUser } from '@vates/types'
import { forbiddenOperation, invalidCredentials, invalidParameters, noSuchObject } from 'xo-common/api-errors.js'

import { ApiError } from '../helpers/error.helper.mjs'
import { UserService } from './user.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const users = [
  { id: 'user-1', email: 'self', permission: 'none' },
  { id: 'user-2', email: 'other', permission: 'none' },
  { id: 'user-3', email: 'synced', permission: 'none', authProviders: { ldap: 'synced' } },
  { id: 'user-4', email: 'admin', permission: 'admin' },
] as XoUser[]
const getUser = (id: string) => users.find(user => user.id === id) as XoUser

function createService({
  currentUserId = 'user-1',
  currentUserPermission = 'none',
  authenticateError,
  deleteTokensError,
  tokens = [],
}: {
  currentUserId?: string
  currentUserPermission?: string
  authenticateError?: Error
  deleteTokensError?: Error
  tokens?: { id: string; user_id: string }[]
} = {}) {
  const calls: unknown[] = []
  const restApi = {
    getCurrentUser: () => ({ id: currentUserId, permission: currentUserPermission }),
    xoApp: {
      authenticateUser: async (...args: [{ username: string; password: string }, ...unknown[]]) => {
        calls.push(['authenticateUser', ...args])
        if (authenticateError !== undefined) {
          throw authenticateError
        }
        const user = users.find(user => user.email === args[0].username)
        if (user === undefined || args[0].password !== 'oldP4ssword') {
          throw invalidCredentials()
        }
        return { user }
      },
      updateUser: async (...args: unknown[]) => {
        calls.push(['updateUser', ...args])
      },
      deleteAuthenticationTokens: async (...args: unknown[]) => {
        calls.push(['deleteAuthenticationTokens', ...args])
        if (deleteTokensError !== undefined) {
          throw deleteTokensError
        }
      },
      getAuthenticationTokensForUser: async (userId: string) => {
        calls.push(['getAuthenticationTokensForUser', userId])
        return tokens.filter(token => token.user_id === userId)
      },
      // same lookup as xo-server: the token must match both id and owner
      updateAuthenticationToken: async (...args: [{ id: string; user_id: string }, ...unknown[]]) => {
        calls.push(['updateAuthenticationToken', ...args])
        const { id, user_id } = args[0]
        if (!tokens.some(token => token.id === id && token.user_id === user_id)) {
          throw noSuchObject(id, 'authenticationToken')
        }
      },
    },
  } as unknown as RestApi
  return { calls, service: new UserService(restApi) }
}

describe('UserService.changePassword', () => {
  it('changes your own password through the sign-in flow and signs out your other sessions', async () => {
    const { calls, service } = createService()

    await service.changePassword(
      getUser('user-1'),
      { oldPassword: 'oldP4ssword', newPassword: 'newP4ssword' },
      { currentToken: 'current-token', ip: '10.0.0.1' }
    )

    assert.deepEqual(calls, [
      ['authenticateUser', { username: 'self', password: 'oldP4ssword' }, { ip: '10.0.0.1' }, { bypassOtp: true }],
      ['updateUser', 'user-1', { password: 'newP4ssword' }],
      [
        'deleteAuthenticationTokens',
        { filter: { __and: [{ user_id: 'user-1' }, { id: { __not: 'current-token' } }] } },
      ],
    ])
  })

  it('deletes all your tokens when no token is used (e.g. basic auth)', async () => {
    const { calls, service } = createService()

    await service.changePassword(getUser('user-1'), { oldPassword: 'oldP4ssword', newPassword: 'newP4ssword' })

    assert.deepEqual(calls.at(-1), ['deleteAuthenticationTokens', { filter: { user_id: 'user-1' } }])
  })

  it('rejects a wrong old password without changing anything', async () => {
    const { calls, service } = createService()

    await assert.rejects(
      service.changePassword(getUser('user-1'), { oldPassword: 'wrong', newPassword: 'newP4ssword' }),
      error => forbiddenOperation.is(error)
    )
    assert.equal(calls.length, 1)
  })

  it('rejects throttled attempts without changing anything', async () => {
    const { calls, service } = createService({
      authenticateError: Object.assign(new Error('too fast authentication tries'), {
        code: 'TOO_FAST_AUTHENTICATION_TRIES',
      }),
    })

    await assert.rejects(
      service.changePassword(getUser('user-1'), { oldPassword: 'oldP4ssword', newPassword: 'newP4ssword' }),
      error => error instanceof ApiError && error.status === 429
    )
    assert.equal(calls.length, 1)
  })

  it('rethrows unexpected authentication errors', async () => {
    const error = new Error('boom')
    const { service } = createService({ authenticateError: error })

    await assert.rejects(
      service.changePassword(getUser('user-1'), { oldPassword: 'oldP4ssword', newPassword: 'newP4ssword' }),
      error
    )
  })

  it('requires the old password to change your own password', async () => {
    const { calls, service } = createService()

    await assert.rejects(service.changePassword(getUser('user-1'), { newPassword: 'newP4ssword' }), error =>
      invalidParameters.is(error)
    )
    assert.deepEqual(calls, [])
  })

  it('changes the password of another user without the old password and signs out all their sessions', async () => {
    const { calls, service } = createService()

    await service.changePassword(getUser('user-2'), { newPassword: 'newP4ssword' }, { currentToken: 'current-token' })

    assert.deepEqual(calls, [
      ['updateUser', 'user-2', { password: 'newP4ssword' }],
      ['deleteAuthenticationTokens', { filter: { user_id: 'user-2' } }],
    ])
  })

  it('succeeds when the tokens cannot be deleted, since the password has already changed', async () => {
    const { calls, service } = createService({ deleteTokensError: new Error('database unavailable') })

    await service.changePassword(getUser('user-2'), { newPassword: 'newP4ssword' })

    assert.deepEqual(calls[0], ['updateUser', 'user-2', { password: 'newP4ssword' }])
  })

  it('lets an admin change the password of another admin', async () => {
    const { calls, service } = createService({ currentUserId: 'admin-2', currentUserPermission: 'admin' })

    await service.changePassword(getUser('user-4'), { newPassword: 'newP4ssword' })

    assert.deepEqual(calls, [
      ['updateUser', 'user-4', { password: 'newP4ssword' }],
      ['deleteAuthenticationTokens', { filter: { user_id: 'user-4' } }],
    ])
  })

  it('refuses to change the password of a synchronized user', async () => {
    const { calls, service } = createService({ currentUserId: 'user-3' })

    await assert.rejects(
      service.changePassword(getUser('user-3'), { oldPassword: 'oldP4ssword', newPassword: 'newP4ssword' }),
      error => forbiddenOperation.is(error)
    )
    assert.deepEqual(calls, [])
  })
})

describe('UserService.deleteAuthenticationToken', () => {
  const tokens = [
    { id: 'token-1', user_id: 'user-1' },
    { id: 'token-2', user_id: 'user-2' },
  ]

  it('deletes a token of the user', async () => {
    const { calls, service } = createService({ tokens })

    await service.deleteAuthenticationToken('user-1' as XoUser['id'], 'token-1' as XoAuthenticationToken['id'])

    assert.deepEqual(calls, [
      ['getAuthenticationTokensForUser', 'user-1'],
      ['deleteAuthenticationTokens', { filter: { __and: [{ user_id: 'user-1' }, { id: 'token-1' }] } }],
    ])
  })

  it('rejects a token that does not belong to the given user without deleting anything', async () => {
    const { calls, service } = createService({ tokens })

    await assert.rejects(
      service.deleteAuthenticationToken('user-1' as XoUser['id'], 'token-2' as XoAuthenticationToken['id']),
      error => noSuchObject.is(error, { type: 'authentication-token' })
    )
    assert.deepEqual(calls, [['getAuthenticationTokensForUser', 'user-1']])
  })

  it('rejects an unknown token', async () => {
    const { calls, service } = createService({ tokens })

    await assert.rejects(
      service.deleteAuthenticationToken('user-1' as XoUser['id'], 'unknown' as XoAuthenticationToken['id']),
      error => noSuchObject.is(error, { type: 'authentication-token' })
    )
    assert.deepEqual(calls, [['getAuthenticationTokensForUser', 'user-1']])
  })
})

describe('UserService.updateAuthenticationToken', () => {
  const tokens = [
    { id: 'token-1', user_id: 'user-1' },
    { id: 'token-2', user_id: 'user-2' },
  ]

  it('updates the description of a token of the user', async () => {
    const { calls, service } = createService({ tokens })

    await service.updateAuthenticationToken('user-1' as XoUser['id'], 'token-1' as XoAuthenticationToken['id'], {
      description: 'CI token',
    })

    assert.deepEqual(calls, [
      ['updateAuthenticationToken', { id: 'token-1', user_id: 'user-1' }, { description: 'CI token' }],
    ])
  })

  it('forwards a null description to remove it', async () => {
    const { calls, service } = createService({ tokens })

    await service.updateAuthenticationToken('user-1' as XoUser['id'], 'token-1' as XoAuthenticationToken['id'], {
      description: null,
    })

    assert.deepEqual(calls, [
      ['updateAuthenticationToken', { id: 'token-1', user_id: 'user-1' }, { description: null }],
    ])
  })

  it('rejects a token that does not belong to the given user', async () => {
    const { service } = createService({ tokens })

    await assert.rejects(
      service.updateAuthenticationToken('user-1' as XoUser['id'], 'token-2' as XoAuthenticationToken['id'], {
        description: 'CI token',
      }),
      error => noSuchObject.is(error)
    )
  })

  it('rejects an unknown token', async () => {
    const { service } = createService({ tokens })

    await assert.rejects(
      service.updateAuthenticationToken('user-1' as XoUser['id'], 'unknown' as XoAuthenticationToken['id'], {
        description: 'CI token',
      }),
      error => noSuchObject.is(error)
    )
  })
})
