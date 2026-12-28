import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { featureUnauthorized } from 'xo-common/api-errors.js'

import { createApp } from './_firewall-rights-fixture.mjs'
import AclsV2 from './index.mjs'

describe('firewall authorization through user and group roles', () => {
  it('uses the current assignments and the scope of each role on every call', async () => {
    const { acl, user, can, createRole } = createApp(AclsV2)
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

  it('shares one load across concurrent checks of one request and reloads the next time', async () => {
    const { app, acl, user, createRole, tags } = createApp(AclsV2)
    const reader = await createRole('Reader', 'read')
    const responder = await createRole('Responder', 'quarantine:add')
    await acl.addAclV2GroupRole('readers', reader.id)
    await acl.addAclV2GroupRole('responders', responder.id)
    user.groups = ['readers', 'responders']
    let loads = 0
    app.getAclV2UserPrivileges = id => {
      loads++
      return acl.getAclV2UserPrivileges(id)
    }
    const check = tags.createFirewallRightChecker(user)
    assert.deepEqual(
      await Promise.all([check('pool-a', 'read'), check('pool-b', 'read'), check('pool-a', 'quarantine:add')]),
      [true, false, true]
    )
    assert.equal(loads, 1)
    app.hasPermissions = async () => true
    assert.equal(await check('pool-b', 'read'), true)
    assert.equal(loads, 1)
    app.hasPermissions = async () => false
    user.groups = []
    assert.equal(await tags.createFirewallRightChecker(user)('pool-a', 'read'), false)
    assert.equal(loads, 2)
  })

  it('propagates unexpected privilege errors and retries on the next request', async () => {
    const { app, tags, user } = createApp(AclsV2)
    let loads = 0
    app.getAclV2UserPrivileges = async () => {
      loads++
      throw new Error('role store unavailable')
    }
    const check = tags.createFirewallRightChecker(user)
    await assert.rejects(check('pool-a', 'read'), /role store unavailable/)
    await assert.rejects(check('pool-b', 'read'), /role store unavailable/)
    assert.equal(loads, 1)
    app.getAclV2UserPrivileges = async () => []
    assert.equal(await tags.createFirewallRightChecker(user)('pool-a', 'read'), false)
  })

  it('honors a group deny over a direct grant but preserves the legacy pool ACL', async () => {
    const { app, acl, user, can, createRole } = createApp(AclsV2)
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
    const { app, acl, user, can, createRole } = createApp(AclsV2)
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
