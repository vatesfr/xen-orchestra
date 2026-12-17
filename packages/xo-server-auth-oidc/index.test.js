'use strict'

const { beforeEach, describe, it, mock } = require('node:test')
const assert = require('node:assert/strict')

let mockData
let mockXo
let authOidc

beforeEach(() => {
  mockData = { xoGroups: [] }

  mockXo = {
    getAllGroups: mock.fn(async () => mockData.xoGroups),
    createGroup: mock.fn(async group => {
      const newGroup = { id: mockData.xoGroups.length + 1, users: [], ...group }
      mockData.xoGroups.push(newGroup)
      return newGroup
    }),
    addUserToGroup: mock.fn(async (userId, groupId) => {
      const group = mockData.xoGroups.find(group => group.id === groupId)
      if (!group) throw new Error(`Group ${groupId} not found`)
      if (!group.users.includes(userId)) group.users.push(userId)
    }),
    removeUserFromGroup: mock.fn(async (userId, groupId) => {
      const group = mockData.xoGroups.find(group => group.id === groupId)
      if (!group) throw new Error(`Group ${groupId} not found`)
      if (group.users.includes(userId)) group.users.splice(group.users.indexOf(userId), 1)
    }),
    registerPassportStrategy: mock.fn(strategy => {
      mockData.strategy = strategy
      return () => {}
    }),
    registerUser2: mock.fn(async () => ({ id: 'user1' })),
  }

  authOidc = require('./index.js').default({ xo: mockXo })
})

describe('AuthOidc._synchronizeGroups', () => {
  it('synchronizeGroups should create the user groups and add the user', async () => {
    mockData.xoGroups = []
    const mockUser = { id: 'id1' }
    const mockOidcGroups = ['group-1', 'group-2']

    await authOidc._synchronizeGroups(mockUser, mockOidcGroups)

    // We created 2 groups and added 1 user to each.
    assert.equal(mockXo.createGroup.mock.calls.length, 2)
    assert.equal(mockXo.addUserToGroup.mock.calls.length, 2)
    assert.equal(mockXo.removeUserFromGroup.mock.calls.length, 0)

    assert.deepEqual(mockData.xoGroups, [
      { id: 1, users: ['id1'], name: 'group-1', provider: 'oidc' },
      { id: 2, users: ['id1'], name: 'group-2', provider: 'oidc' },
    ])
  })

  it('synchronizeGroups should not recreate existing groups but still add the user', async () => {
    mockData.xoGroups = [
      { id: 1, users: [], name: 'group-1', provider: 'oidc' },
      { id: 2, users: [], name: 'group-2', provider: 'oidc' },
    ]
    const mockUser = { id: 'id1' }
    const mockOidcGroups = ['group-1', 'group-2']

    await authOidc._synchronizeGroups(mockUser, mockOidcGroups)

    // We added 1 user to each group.
    assert.equal(mockXo.createGroup.mock.calls.length, 0)
    assert.equal(mockXo.addUserToGroup.mock.calls.length, 2)
    assert.equal(mockXo.removeUserFromGroup.mock.calls.length, 0)

    assert.deepEqual(mockData.xoGroups, [
      { id: 1, users: ['id1'], name: 'group-1', provider: 'oidc' },
      { id: 2, users: ['id1'], name: 'group-2', provider: 'oidc' },
    ])
  })

  it('synchronizeGroups should check the provider of the existing groups', async () => {
    mockData.xoGroups = [{ id: 1, users: [], name: 'group-1', provider: 'ldap' }]
    const mockUser = { id: 'id1' }
    const mockOidcGroups = ['group-1']

    await authOidc._synchronizeGroups(mockUser, mockOidcGroups)

    // We created 1 group and added 1 user to it.
    assert.equal(mockXo.createGroup.mock.calls.length, 1)
    assert.equal(mockXo.addUserToGroup.mock.calls.length, 1)
    assert.equal(mockXo.removeUserFromGroup.mock.calls.length, 0)

    assert.deepEqual(mockData.xoGroups, [
      { id: 1, users: [], name: 'group-1', provider: 'ldap' },
      { id: 2, users: ['id1'], name: 'group-1', provider: 'oidc' },
    ])
  })

  it('synchronizeGroups should remove user from groups he is not a part of', async () => {
    mockData.xoGroups = [
      { id: 1, users: ['id1'], name: 'group-1', provider: 'oidc' },
      { id: 2, users: [], name: 'group-2', provider: 'oidc' },
      { id: 3, users: [], name: 'group-3', provider: 'oidc' },
      { id: 4, users: ['id1'], name: 'group-4', provider: 'ldap' },
    ]
    const mockUser = { id: 'id1' }
    const mockOidcGroups = ['group-2']

    await authOidc._synchronizeGroups(mockUser, mockOidcGroups)

    // We removed the user from 1 group and added him to 1 group.
    assert.equal(mockXo.createGroup.mock.calls.length, 0)
    assert.equal(mockXo.addUserToGroup.mock.calls.length, 1)
    assert.equal(mockXo.removeUserFromGroup.mock.calls.length, 1)

    assert.deepEqual(mockData.xoGroups, [
      { id: 1, users: [], name: 'group-1', provider: 'oidc' },
      { id: 2, users: ['id1'], name: 'group-2', provider: 'oidc' },
      { id: 3, users: [], name: 'group-3', provider: 'oidc' },
      { id: 4, users: ['id1'], name: 'group-4', provider: 'ldap' },
    ])
  })
})

// ===================================================================

const ISSUER = 'https://idp.example.org'
const CLIENT_ID = 'xo-client'
const USERINFO_URL = 'https://idp.example.org/userinfo'

function makeIdToken(claims) {
  const now = Math.floor(Date.now() / 1000)
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  return [
    encode({ alg: 'RS256', typ: 'JWT' }),
    encode({ iss: ISSUER, sub: 'user-sub', aud: CLIENT_ID, iat: now, exp: now + 300, ...claims }),
    'signature',
  ].join('.')
}

/**
 * Runs the whole authorization code callback flow of the strategy with the
 * network (token and userinfo endpoints) and the state store mocked.
 *
 * Resolves with `{ type: 'success' | 'error' | 'fail', value }`.
 */
async function login({ usernameField, idTokenClaims = {}, userinfo = {}, advanced = {} }) {
  await authOidc.configure(
    {
      clientID: CLIENT_ID,
      clientSecret: 'secret',
      advanced: {
        issuer: ISSUER,
        authorizationURL: 'https://idp.example.org/authorize',
        tokenURL: 'https://idp.example.org/token',
        userInfoURL: USERINFO_URL,
        callbackURL: 'https://xo.example.org/signin/oidc/callback',
        scope: 'profile email',
        usernameField,
        ...advanced,
      },
    },
    { loaded: false }
  )
  await authOidc.load()

  const { strategy } = mockData
  strategy._stateStore.verify = (req, state, cb) => cb(null, {}, undefined)
  strategy._oauth2.getOAuthAccessToken = (code, params, cb) =>
    cb(null, 'access-token', undefined, { id_token: makeIdToken(idTokenClaims) })
  strategy._oauth2.get = mock.fn((url, accessToken, cb) => cb(null, JSON.stringify({ sub: 'user-sub', ...userinfo })))

  return new Promise(resolve => {
    strategy.success = value => resolve({ type: 'success', value })
    strategy.error = value => resolve({ type: 'error', value })
    strategy.fail = value => resolve({ type: 'fail', value })
    strategy.authenticate({ query: { code: 'code', state: 'state' } }, {})
  })
}

describe('AuthOidc login', () => {
  describe('with a thin ID token', () => {
    it('fetches the username from /userinfo when usernameField is email', async () => {
      const result = await login({ usernameField: 'email', userinfo: { email: 'jdoe@example.org' } })

      assert.equal(mockData.strategy._oauth2.get.mock.calls.length, 1)
      assert.deepEqual(mockData.strategy._oauth2.get.mock.calls[0].arguments.slice(0, 2), [
        USERINFO_URL,
        'access-token',
      ])
      assert.deepEqual(result, { type: 'success', value: { id: 'user1' } })
      assert.equal(mockXo.registerUser2.mock.calls[0].arguments[1].user.name, 'jdoe@example.org')
    })

    it('fetches the username from /userinfo when usernameField is username', async () => {
      const result = await login({ usernameField: 'username', userinfo: { preferred_username: 'jdoe' } })

      assert.equal(mockData.strategy._oauth2.get.mock.calls.length, 1)
      assert.equal(result.type, 'success')
      assert.equal(mockXo.registerUser2.mock.calls[0].arguments[1].user.name, 'jdoe')
    })

    it('synchronizes the groups returned by /userinfo', async () => {
      const result = await login({
        usernameField: 'username',
        idTokenClaims: { preferred_username: 'jdoe' },
        userinfo: { preferred_username: 'jdoe', groups: ['admins'] },
      })

      assert.equal(result.type, 'success')
      assert.deepEqual(mockData.xoGroups, [{ id: 1, users: ['user1'], name: 'admins', provider: 'oidc' }])
    })

    it('rejects a /userinfo response whose sub does not match the ID token', async () => {
      const result = await login({
        usernameField: 'username',
        userinfo: { sub: 'someone-else', preferred_username: 'jdoe' },
      })

      assert.notEqual(result.type, 'success')
      assert.equal(mockXo.registerUser2.mock.calls.length, 0)
    })
  })

  describe('without a user info endpoint', () => {
    // `userinfo_endpoint` is optional in the discovery document
    it('does not call /userinfo and uses the ID token claims', async () => {
      const result = await login({
        usernameField: 'username',
        idTokenClaims: { preferred_username: 'jdoe' },
        advanced: { userInfoURL: undefined },
      })

      assert.equal(mockData.strategy._oauth2.get.mock.calls.length, 0)
      assert.equal(result.type, 'success')
      assert.equal(mockXo.registerUser2.mock.calls[0].arguments[1].user.name, 'jdoe')
      assert.deepEqual(mockData.xoGroups, [])
    })
  })

  describe('with a thick ID token', () => {
    it('does not call /userinfo', async () => {
      const result = await login({
        usernameField: 'username',
        idTokenClaims: { preferred_username: 'jdoe', groups: ['admins'] },
      })

      assert.equal(mockData.strategy._oauth2.get.mock.calls.length, 0)
      assert.equal(result.type, 'success')
      assert.equal(mockXo.registerUser2.mock.calls[0].arguments[1].user.name, 'jdoe')
      assert.deepEqual(mockData.xoGroups, [{ id: 1, users: ['user1'], name: 'admins', provider: 'oidc' }])
    })
  })
})
