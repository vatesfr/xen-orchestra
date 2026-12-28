import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { describe, it } from 'node:test'
import { featureUnauthorized } from 'xo-common/api-errors.js'

import ReservedTags from '../reserved-tags.mjs'
import AclsV2 from './index.mjs'

// Exercise the actual role assignments, lookups and pool selectors without a Redis server.
function createApp() {
  const values = new Map()
  const sets = new Map()
  const user = { id: 'alice', permission: 'none', groups: [] }
  const app = {
    _redis: {
      get: async key => values.get(key) ?? null,
      set: async (key, value) => values.set(key, value),
      async sAdd(key, member) {
        const set = sets.get(key) ?? new Set()
        sets.set(key, set)
        const size = set.size
        return set.add(member).size - size
      },
      async sInter([first, ...others]) {
        return [...(sets.get(first) ?? [])].filter(id => others.every(key => sets.get(key)?.has(id)))
      },
    },
    hooks: new EventEmitter(),
    addConfigManager() {},
    touchXoObject() {},
    checkFeatureAuthorization() {},
    getUser: async id => {
      assert.equal(id, user.id)
      return user
    },
    getObject: (id, type) => ({ id, type, $pool: id }),
    hasPermissions: async () => false,
  }
  const acl = new AclsV2(app)
  app.getAclV2UserPrivileges = acl.getAclV2UserPrivileges.bind(acl)
  app.hooks.emit('core started')
  const tags = new ReservedTags(app)
  const can = (action, pool = 'pool-a') => tags.hasFirewallRight(user, pool, action)
  const createRole = (name, action, effect = 'allow') =>
    acl.createAclV2Role({
      name,
      privileges: [{ resource: 'firewall', action, effect, selector: 'id:pool-a' }],
    })
  return { app, acl, user, can, createRole }
}

describe('firewall authorization through user and group roles', () => {
  it('uses the current assignments and the scope of each role on every call', async () => {
    const { acl, user, can, createRole } = createApp()
    const reader = await createRole('Reader', 'read')
    const responder = await createRole('Responder', 'quarantine:add')
    await acl.addAclV2GroupRole('soc', responder.id)
    assert.equal(await can('read'), false)
    assert.equal(await can('quarantine:add'), false)

    user.groups.push('soc')
    assert.equal(await can('quarantine:add'), true)
    assert.equal(await can('quarantine:remove'), false)
    assert.equal(await can('read'), false)

    await acl.addAclV2UserRole(user.id, reader.id)
    assert.equal(await can('read'), true)
    assert.equal(await can('quarantine:add'), true)
    assert.equal(await can('read', 'pool-b'), false)
    assert.equal(await can('quarantine:add', 'pool-b'), false)

    user.groups = []
    assert.equal(await can('read'), true)
    assert.equal(await can('quarantine:add'), false)
  })

  it('honors a group deny over a direct grant but preserves the legacy pool ACL', async () => {
    const { app, acl, user, can, createRole } = createApp()
    const both = await createRole('Both directions', 'quarantine')
    const restrict = await createRole('No release', 'quarantine:remove', 'deny')
    await acl.addAclV2UserRole(user.id, both.id)
    await acl.addAclV2GroupRole('trainees', restrict.id)
    assert.equal(await can('quarantine:remove'), true)
    user.groups.push('trainees')
    assert.equal(await can('quarantine:add'), true)
    assert.equal(await can('quarantine:remove'), false)

    app.hasPermissions = async (id, [[pool, permission]]) =>
      id === user.id && pool === 'pool-a' && permission === 'administrate'
    assert.equal(await can('quarantine:remove'), true)
    assert.equal(await can('quarantine:remove', 'pool-b'), false)
  })

  it('keeps only legacy grants and XO administrator rights when RBAC becomes unavailable', async () => {
    const { app, acl, user, can, createRole } = createApp()
    const operator = await createRole('Operator', 'quarantine')
    await acl.addAclV2UserRole(user.id, operator.id)
    assert.equal(await can('quarantine:add'), true)
    app.checkFeatureAuthorization = featureCode => {
      throw featureUnauthorized({ featureCode })
    }
    app.hasPermissions = async (id, [[pool, permission]]) => pool === 'pool-a' && permission === 'view'
    assert.equal(await can('read'), true)
    assert.equal(await can('read', 'pool-b'), false)
    assert.equal(await can('quarantine:add'), false)
    assert.equal(await can('quarantine:remove'), false)
    user.permission = 'admin'
    assert.equal(await can('quarantine:add', 'pool-b'), true)
    assert.equal(await can('quarantine:remove', 'pool-b'), true)
  })
})
