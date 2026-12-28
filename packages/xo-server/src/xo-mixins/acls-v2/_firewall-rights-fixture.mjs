import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'

import ReservedTags from '../reserved-tags.mjs'

// Exercise the actual role assignments, lookups and pool selectors without a Redis server.
export function createApp(AclsV2) {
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
  const createRole = (name, action, effect = 'allow', selector = 'id:pool-a') =>
    acl.createAclV2Role({
      name,
      privileges: [{ resource: 'firewall', action, effect, selector }],
    })
  return { app, acl, user, can, createRole, tags }
}
