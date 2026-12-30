import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

import express from 'express'
import { noSuchObject } from 'xo-common/api-errors.js'
import createPlugin from './index.mjs'

// Opt-in integration test. Use xo-server's own dependencies and built mixins.
// No production configuration, Redis address, account or XAPI connection.
const requireServer = createRequire(new URL('../xo-server/package.json', import.meta.url))

async function privateRedis(t) {
  const dir = await mkdtemp(join(tmpdir(), 'xo-vdf-'))
  const path = join(dir, 'redis.sock')
  const child = spawn('redis-server', ['--port', '0', '--unixsocket', path, '--save', '', '--appendonly', 'no'], {
    cwd: dir,
  })
  const client = requireServer('redis').createClient({ socket: { path, reconnectStrategy: () => false } })
  t.after(async () => {
    try {
      if (client.isOpen) await client.quit()
    } finally {
      if (child.kill()) await once(child, 'exit')
      await rm(dir, { recursive: true, force: true })
    }
  })
  await once(child, 'spawn')
  for (let i = 0; ; ++i) {
    try {
      await client.connect()
      return client
    } catch (error) {
      if (i >= 100 || child.exitCode !== null || error.code !== 'ENOENT') throw error
      await delay(20)
    }
  }
}

async function setup(t) {
  const mixin = requireServer('@xen-orchestra/mixin/legacy.js')
  const app = express()
  app.use(requireServer('cookie-parser')())
  const redis = await privateRedis(t)
  const store = new Map()
  const { Collection } = requireServer('xo-collection')
  const { Index } = requireServer('xo-collection/index.js')
  const objects = new Collection()
  objects.createIndex('type', new Index('type'))
  const xapis = new Map()
  const changes = []
  const events = new Map()
  const mixins = await Promise.all(
    [
      'api',
      'authentication',
      'authorization',
      'acls',
      'acls-v2/index',
      'subjects',
      'reserved-tags',
      'placement-guards',
      'rest-api',
    ].map(async name => (await import(`../xo-server/dist/xo-mixins/${name}.mjs`)).default)
  )
  const Xo = mixin(mixins)(
    class extends EventEmitter {
      _redis = redis
      hooks = new EventEmitter()
      objects = objects
      tasks = { create: () => ({ run: cb => cb() }) }
      config = {
        allowNonAdminUsers: false,
        getOptionalDuration() {},
        get(key) {
          if (key === 'rest-api.maxRamAllocatedPerSseClient') return 1
          assert.equal(key, 'xo6.allowNonAdminUsers')
          return this.allowNonAdminUsers
        },
        getGuiRoutes: () => ({ v5: { url: '/v5' }, v6: { url: '/' } }),
        watch(key, cb) {
          assert.equal(key, 'authentication')
          cb({ defaultTokenValidity: '5 minutes', maxTokenValidity: '1 hour', throttlingDelay: '1 second' })
        },
      }

      getXoEventEmitterByType(type) {
        return events.get(type)
      }
      addConfigManager() {}
      touchXoObject() {}
      async clearObjectFilterCache() {}
      getLogger() {}
      getStore() {
        return {
          del: key => store.delete(key),
          has: key => store.has(key),
          get: key => store.get(key),
          put: async (key, value) => store.set(key, value),
        }
      }
      getObject(id, type) {
        const object = objects.all[id]
        if (!object || (type && !type.includes(object.type))) throw noSuchObject(id, type)
        return object
      }
      getObjectsByType(type) {
        return objects.indexes.type[type]
      }
      getXapi(pool) {
        return xapis.get(pool)
      }
    }
  )
  const xo = new Xo({ express: app })
  // Relay the user updates that invalidate SSE subscriptions when group
  // membership changes. VM updates go through XO's actual type index.
  xo.hooks.on('registerCollection', ({ type, collection }) => {
    const emitter = new EventEmitter()
    events.set(type, emitter)
    if (type === 'user') {
      collection.on('update', users => {
        for (const { id, permission, groups } of users) emitter.emit('update', { id, permission, groups })
      })
    }
  })
  xo.hooks.emit('core started')
  // Seed the empty database before startup, keeping the default-account
  // bootstrap (which reads XenStore on an appliance) out of this test.
  const password = randomUUID()
  const admin = await xo.createUser({ email: 'admin@example.test', password, permission: 'admin' })
  await Promise.all(xo.hooks.listeners('start').map(start => start()))
  xo.on('xo:reservedTagChanged', event => changes.push(event))
  for (const id of ['A', 'B']) {
    objects.set(id, { id, type: 'pool', name_label: id })
    xapis.set(id, {
      pool: { uuid: id, other_config: {} },
      async call(method, ref, tag) {
        const vm = xo.getObject(ref.slice('OpaqueRef:'.length), 'VM')
        assert.equal(vm.$pool, id)
        if (method === 'VM.get_tags') return [...vm.tags]
        assert.equal(tag, 'vdf:quarantine')
        assert.ok(['VM.add_tags', 'VM.remove_tags'].includes(method))
        const tags = method === 'VM.add_tags' ? [...vm.tags, tag] : vm.tags.filter(item => item !== tag)
        objects.update({ ...vm, tags })
      },
    })
  }
  for (const [id, pool] of [
    ['vm-a', 'A'],
    ['vm-b', 'B'],
    ['hidden', 'A'],
  ]) {
    const vm = { id, type: 'VM', $pool: pool, _xapiRef: 'OpaqueRef:' + id, tags: ['ordinary', 'vdf:role=app'] }
    objects.add(vm)
  }
  const plugin = createPlugin({ xo })
  await plugin.load()
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    plugin.unload()
    server.close()
    xo.hooks.emit('stop')
  })
  await once(server, 'listening')
  const root = `http://127.0.0.1:${server.address().port}/rest/v0`
  async function login(name) {
    const user = name === 'admin' ? admin : await xo.createUser({ email: name + '@example.test', password })
    const response = await fetch(root + '/users/me/authentication_tokens', {
      method: 'POST',
      headers: {
        authorization: 'Basic ' + Buffer.from(user.email + ':' + password).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: '{}',
    })
    assert.equal(response.status, 201)
    const { token } = await response.json()
    const request = async (path, status = 200, method = 'GET', body) => {
      const result = await fetch(root + path, {
        method,
        signal: AbortSignal.timeout(10000),
        headers: { cookie: 'token=' + token.id, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      assert.equal(result.status, status, method + ' ' + path + ' returned ' + result.status)
      return result
    }
    const me = await (await request('/users/me')).json()
    assert.equal(me.id, user.id)
    return {
      id: user.id,
      request,
      policy: async (pool = 'A', status) => (await request(`/plugins/vdf/pools/${pool}/policy`, status)).json(),
      set: async (quarantined, status = 200, pool = 'A', vm = 'vm-a') => {
        const response = await request(`/plugins/vdf/pools/${pool}/actions/set_quarantine`, status, 'POST', {
          vm,
          quarantined,
        })
        if (status === 200) return (await response.json()).changed
      },
    }
  }
  return { xo, login, changes, plugin }
}

async function subscribe(t, operator) {
  // The event service starts its ping timer on first use and registers its
  // shutdown callback on SIGTERM. Run that callback only, without signalling.
  const before = new Set(process.listeners('SIGTERM'))
  const response = await operator.request('/events')
  const shutdown = process.listeners('SIGTERM').filter(listener => !before.has(listener))
  t.after(() => {
    for (const listener of shutdown) {
      process.off('SIGTERM', listener)
      listener()
    }
  })
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  const next = async () => {
    while (!buffer.includes('\n\n')) {
      const { value, done } = await stream.read()
      assert.equal(done, false)
      buffer += value
    }
    const i = buffer.indexOf('\n\n')
    const [event, data] = buffer.slice(0, i).split('\n')
    buffer = buffer.slice(i + 2)
    return { event, data: JSON.parse(data.slice(6)) }
  }
  const init = await next()
  assert.equal(init.event, 'event: init')
  await operator.request('/events/' + init.data.id + '/subscriptions', 201, 'POST', {
    collection: 'VM',
    fields: ['id', 'tags'],
  })
  return { next, closed: stream.closed }
}

test('quarantine with XO sessions and Redis', { skip: process.env.VDF_SESSION_TEST !== '1' }, async t => {
  const { xo, login, changes, plugin } = await setup(t)
  await t.test('shared firewall drafts across XO sessions', async () => {
    const admin = await login('admin')
    const editor = await login('editor')
    const path = '/plugins/vdf/pools/A'
    const global = '/plugins/vdf/global'
    const document = { groups: { web: { tags: ['web'] } }, policies: [] }
    const save = (expectedVersion = '', doc = document) => ({
      expectedVersion,
      snapshot: JSON.stringify({
        document: doc,
        baseDocument: doc,
        baseDocId: 'original',
        author: 'untrusted',
        version: 'not-the-version',
      }),
    })
    const get = async (user, p = path) => (await (await user.request(p + '/draft')).json()).draft
    await editor.request(path + '/draft', 403)
    const role = async action =>
      xo.createAclV2Role({
        name: 'draft-' + action,
        privileges: [{ resource: 'firewall', action, effect: 'allow', selector: 'id:A' }],
      })
    await xo.addAclV2UserRole(editor.id, (await role('publish')).id)
    await editor.request(path + '/actions/save_draft', 403, 'POST', save())
    await xo.addAclV2UserRole(editor.id, (await role('read')).id)
    assert.equal(await get(editor), null)
    await editor.request(global + '/draft', 403)
    await editor.request('/plugins/vdf/pools/B/draft', 403)
    await admin.request(path + '/actions/save_draft', 400, 'POST', { expectedVersion: '', snapshot: '{}' })
    const saved = (await (await editor.request(path + '/actions/save_draft', 200, 'POST', save())).json()).draft
    assert.equal(saved.author, 'editor@example.test')
    assert.notEqual(saved.version, 'not-the-version')
    assert.deepEqual(await get(admin), saved)
    assert.equal(await get(admin, global), null)
    assert.equal(await get(admin, '/plugins/vdf/pools/B'), null)
    const update = path + '/actions/save_draft'
    const replies = await Promise.allSettled([
      admin.request(update, 200, 'POST', save(saved.version)),
      editor.request(update, 200, 'POST', save(saved.version)),
    ])
    assert.equal(replies.filter(x => x.status === 'fulfilled').length, 1)
    assert.match(replies.find(x => x.status === 'rejected').reason.message, /409/)
    const latest = await get(editor)
    await editor.request(path + '/actions/delete_draft', 409, 'POST', { expectedVersion: saved.version })
    await admin.request(path + '/actions/delete_draft', 200, 'POST', { expectedVersion: latest.version })
    assert.equal(await get(editor), null)
    await editor.request(update, 409, 'POST', save(saved.version))
    await admin.request(global + '/actions/save_draft', 200, 'POST', save('', { ...document, scope: { all: true } }))
    assert.equal((await get(admin, global)).document.scope.all, true)
    assert.deepEqual(changes, [])
  })

  const operator = await login('operator')
  await t.test('XO6 route configuration and no assigned role', async () => {
    await operator.policy('A', 403)
    const gui = async () => (await operator.request('/gui-routes')).json()
    assert.equal((await gui()).xo6AllowNonAdminUsers, false)
    xo.config.allowNonAdminUsers = true
    assert.equal((await gui()).xo6AllowNonAdminUsers, true)
  })
  const privileges = async () =>
    (await operator.request('/users/me/acl-privileges?fields=resource,action,effect,selector')).json()
  assert.deepEqual(await privileges(), [])
  const templates = await xo.getAclV2Roles()
  const copy = async name => {
    const role = await xo.copyAclV2Role(templates.find(template => template.name === name).id)
    for (const { id, resource } of await xo.getAclV2RolePrivileges(role)) {
      await xo.updateAclV2Privilege(id, { selector: resource === 'vm' ? '!id:hidden' : 'id:A' })
    }
    return role
  }
  await t.test('group operator, SSE, group revocation and direct assignment on the same session', async t => {
    const role = await copy('Firewall operator')
    const group = await xo.createGroup({ name: 'SOC' })
    await xo.addAclV2GroupRole(group.id, role)
    await xo.addUserToGroup(operator.id, group.id)
    assert.deepEqual((await operator.policy()).rights, {
      read: true,
      publish: false,
      membership: false,
      'quarantine:add': true,
      'quarantine:remove': true,
    })
    const rights = await privileges()
    assert.ok(rights.some(({ resource, action }) => resource === 'firewall' && action === 'quarantine:add'))
    assert.ok(!rights.some(({ resource, action }) => resource === 'vm' && action === 'update:tags'))
    // The operator sees one VM from each pool, but can act only in A.
    const inventory = await operator.request('/vms?fields=id,tags&ndjson=true')
    const visible = (await inventory.text())
      .trim()
      .split('\n')
      .map(line => JSON.parse(line).id)
    assert.deepEqual(visible.sort(), ['vm-a', 'vm-b'])
    await operator.policy('B', 403)
    await operator.request('/vms/vm-a/tags/ordinary', 403, 'PUT')
    await operator.set(true, 403, 'A', 'hidden')
    const events = await subscribe(t, operator)
    const [changed] = await Promise.all([operator.set(true), operator.set(true, 403, 'B', 'vm-b')])
    assert.equal(changed, true)
    assert.deepEqual(await events.next(), {
      event: 'event: update',
      data: { $subscription: 'VM', id: 'vm-a', tags: ['ordinary', 'vdf:role=app', 'vdf:quarantine'] },
    })
    assert.equal(await operator.set(true), false)
    // A change in collection visibility closes the current SSE stream.
    const closed = events.closed.catch(error => assert.match(error.message, /terminated/))
    await xo.removeUserFromGroup(operator.id, group.id)
    await closed
    assert.deepEqual(await privileges(), [])
    await operator.set(false, 403)
    assert.deepEqual(xo.getObject('vm-a').tags, ['ordinary', 'vdf:role=app', 'vdf:quarantine'])
    await xo.addAclV2UserRole(operator.id, role)
    assert.equal(await operator.set(false), true)
    assert.deepEqual(xo.getObject('vm-a').tags, ['ordinary', 'vdf:role=app'])
    assert.deepEqual(
      changes.map(({ userId, change }) => [userId, change]),
      [
        [operator.id, 'add'],
        [operator.id, 'remove'],
      ]
    )
  })
  const readRole = await xo.createAclV2Role({
    name: 'Viewer A',
    privileges: [
      { resource: 'firewall', action: 'read', effect: 'allow', selector: 'id:A' },
      { resource: 'vm', action: 'read', effect: 'allow', selector: 'id:vm-a' },
    ],
  })
  const readOnly = {
    read: true,
    publish: false,
    membership: false,
    'quarantine:add': false,
    'quarantine:remove': false,
  }
  await t.test('viewer and directional roles', async () => {
    const viewer = await login('viewer')
    await xo.addAclV2UserRole(viewer.id, readRole.id)
    assert.deepEqual((await viewer.policy()).rights, readOnly)
    await viewer.set(true, 403)
    const directional = async direction => {
      const user = await login(direction)
      await xo.addAclV2UserRole(user.id, readRole.id)
      const role = await xo.createAclV2Role({
        name: direction,
        privileges: [{ resource: 'firewall', action: 'quarantine:' + direction, effect: 'allow', selector: 'id:A' }],
      })
      await xo.addAclV2UserRole(user.id, role.id)
      return user
    }
    const add = await directional('add')
    const remove = await directional('remove')
    assert.equal((await add.policy()).rights['quarantine:remove'], false)
    assert.equal((await remove.policy()).rights['quarantine:add'], false)
    await remove.set(true, 403)
    await add.set(false, 403) // A no-op still requires the matching direction.
    assert.equal(await add.set(true), true)
    await remove.set(true, 403)
    await add.set(false, 403)
    assert.equal(await remove.set(false), true)
    assert.deepEqual(
      changes.slice(-2).map(({ userId }) => userId),
      [add.id, remove.id]
    )
  })
  await t.test('legacy ACL and REST visibility are both enforced', async () => {
    const legacy = await login('legacy')
    await xo.addAcl(legacy.id, 'A', 'viewer')
    assert.deepEqual((await legacy.policy()).rights, readOnly)
    await xo.addAcl(legacy.id, 'A', 'admin')
    assert.equal((await legacy.policy()).rights['quarantine:add'], true)
    // The legacy ACL alone does not grant VM read through REST.
    await legacy.set(true, 403)
    await xo.addAclV2UserRole(legacy.id, readRole.id)
    assert.equal(await legacy.set(true), true)
    assert.equal(await legacy.set(false), true)
  })
  await t.test('delegated and global administrators', async () => {
    const firewallAdmin = await login('firewall-admin')
    await xo.addAclV2UserRole(firewallAdmin.id, await copy('Firewall administrator'))
    const pool = await firewallAdmin.policy()
    assert.equal(pool.canEdit, true)
    assert.equal(pool.canManageLifecycle, false)
    const global = await (await firewallAdmin.request('/plugins/vdf/global')).json()
    assert.equal(global.canEdit, false)
    assert.deepEqual(
      global.pools.map(pool => pool.id),
      ['A']
    )
    const admin = await login('admin')
    assert.equal((await admin.policy('B')).canManageLifecycle, true)
    assert.equal((await (await admin.request('/plugins/vdf/global')).json()).canEdit, true)
    await xo.deleteAuthenticationTokens({ filter: { user_id: admin.id } })
    await admin.request('/plugins/vdf/global', 401)
  })
  await t.test('unchanged VMs and plugin unload', async () => {
    assert.deepEqual(xo.getObject('vm-b').tags, ['ordinary', 'vdf:role=app'])
    assert.deepEqual(xo.getObject('hidden').tags, ['ordinary', 'vdf:role=app'])
    plugin.unload()
    await operator.request('/plugins/vdf/pools/A/policy', 404)
    await operator.request('/vms/vm-a/tags/ordinary', 403, 'PUT')
  })
})
