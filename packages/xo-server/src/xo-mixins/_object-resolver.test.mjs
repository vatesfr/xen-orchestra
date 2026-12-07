import assert from 'assert/strict'
import test from 'node:test'
import * as CM from 'complex-matcher'
import { featureUnauthorized, noSuchObject } from 'xo-common/api-errors.js'

import ObjectResolver from './object-resolver.mjs'

const { describe, it } = test

describe('ObjectResolver', function () {
  describe('buildResolver', function () {
    // only XAPI objects are reachable through `getObject`, the others are only
    // reachable through the asynchronous `getAnyObject`
    const xapiObjects = {
      // `creation` is written by xo-server on the XAPI object itself, so a XAPI
      // object can reference a non-XAPI one
      vm1: { $SR: 'sr1', creation: { user: 'user1' } },
      sr1: { tags: ['prod'] },
    }
    const anyObjects = { ...xapiObjects, user1: { email: 'test@test.com' } }

    const makeApp = (over = {}) => ({
      // `getObject` is synchronous and throws when the id is unknown
      getObject: id => {
        const object = xapiObjects[id]
        if (object === undefined) {
          throw noSuchObject(id)
        }
        return object
      },
      getAnyObject: async id => {
        const object = anyObjects[id]
        if (object === undefined) {
          throw noSuchObject(id)
        }
        return object
      },
      ...over,
    })

    it('resolves a single referenced id', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$SR:[resolve]:tags:prod')

      const resolver = await objectResolver.buildResolver({ $SR: 'sr1' }, node)

      assert.deepEqual(resolver('sr1'), { tags: ['prod'] })
    })

    it('skips an unresolvable id (noSuchObject) instead of throwing', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$SR:[resolve]:tags:prod')

      await assert.doesNotReject(() => objectResolver.buildResolver({ $SR: 'missing' }, node))
    })

    it('propagates a genuine (non-noSuchObject) error', async function () {
      const objectResolver = new ObjectResolver(
        makeApp({
          getAnyObject: async () => {
            throw new Error('db down')
          },
        })
      )
      const node = CM.parse('$SR:[resolve]:tags:prod')

      await assert.rejects(() => objectResolver.buildResolver({ $SR: 'sr1' }, node), /db down/)
    })

    it('resolves a nested referenced id via getAnyObject prefetch', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('properties:userId:[resolve]:email:"test@test.com"')

      const resolver = await objectResolver.buildResolver({ properties: { userId: 'user1' } }, node)

      assert.deepEqual(resolver('user1'), { email: 'test@test.com' })
    })

    it('prefetches and matches through a grouped property', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      // the resolve sits inside a group, so its path has two segments
      const node = CM.parse('properties:(userId:[resolve]:email:"test@test.com" method:vm.start)')
      const object = { properties: { userId: 'user1', method: 'vm.start' } }

      const resolver = await objectResolver.buildResolver([object], node)

      assert.deepEqual(resolver('user1'), { email: 'test@test.com' })
      assert(node.createPredicate(resolver)(object))
    })

    it('resolves a non-XAPI object referenced by a XAPI object', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$VM:[resolve]:creation:user:[resolve]:email:"test@test.com"')

      const resolver = await objectResolver.buildResolver({ $VM: 'vm1' }, node)

      // first hop is a XAPI object, second one is only reachable through `getAnyObject`
      assert.deepEqual(resolver('vm1'), xapiObjects.vm1)
      assert.deepEqual(resolver('user1'), { email: 'test@test.com' })
    })

    describe('when the same id is reached from two branches', function () {
      // both branches dereference `shared`, but each one continues through a
      // different field of it
      const store = {
        shared: { x: 'xobj', y: 'yobj' },
        xobj: { tags: ['tx'] },
        yobj: { tags: ['ty'] },
      }
      const sharedApp = {
        getObject: id => {
          throw noSuchObject(id)
        },
        getAnyObject: async id => {
          const object = store[id]
          if (object === undefined) {
            throw noSuchObject(id)
          }
          return object
        },
      }
      const object = { a: 'shared', b: 'shared' }
      const filter = 'a:[resolve]:x:[resolve]:tags:tx b:[resolve]:y:[resolve]:tags:ty'

      it('prefetches both branches', async function () {
        const node = CM.parse(filter)

        const resolver = await new ObjectResolver(sharedApp).buildResolver([object], node)

        assert.deepEqual(resolver('shared'), store.shared)
        assert.deepEqual(resolver('xobj'), store.xobj)
        // only reachable by walking `shared` a second time, for the other branch
        assert.deepEqual(resolver('yobj'), store.yobj)
      })

      it('matches on both branches', async function () {
        const node = CM.parse(filter)

        const resolver = await new ObjectResolver(sharedApp).buildResolver([object], node)

        assert(node.createPredicate(resolver)(object))
      })

      it('looks a shared dangling id up only once', async function () {
        // an id which resolves to nothing must be remembered too, otherwise the
        // second branch walks the whole getter chain again
        let lookups = 0
        const objectResolver = new ObjectResolver({
          ...sharedApp,
          getAnyObject: async id => {
            lookups++
            return sharedApp.getAnyObject(id)
          },
        })
        const node = CM.parse('a:[resolve]:x:y b:[resolve]:x:z')

        await objectResolver.buildResolver([{ a: 'ghost', b: 'ghost' }], node)

        assert.equal(lookups, 1)
      })

      it('fetches the shared object only once', async function () {
        let fetches = 0
        const node = CM.parse(filter)
        const objectResolver = new ObjectResolver({
          ...sharedApp,
          getAnyObject: async id => {
            if (id === 'shared') {
              fetches++
            }
            return sharedApp.getAnyObject(id)
          },
        })

        await objectResolver.buildResolver([object], node)

        assert.equal(fetches, 1)
      })
    })

    it('matches through a XAPI object onto a non-XAPI one', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$VM:[resolve]:creation:user:[resolve]:email:"test@test.com"')
      const object = { $VM: 'vm1' }

      const resolver = await objectResolver.buildResolver(object, node)

      assert(node.createPredicate(resolver)(object))
    })
  })

  // RBAC guarantees the answer only holds objects the caller may read, but says nothing
  // about which objects the *question* was evaluated against.
  // Resolving through an object the caller cannot read turns their own objects into an oracle:
  // whether their object comes back answers a yes/no question about a host they cannot see.
  describe('buildResolver privilege filtering', function () {
    const objects = {
      vm1: { id: 'vm1', type: 'VM', $container: 'host1', name_label: 'contractor-vm' },
      // the contractor holds no privilege on this host, nor on the VM beside theirs
      host1: {
        id: 'host1',
        type: 'host',
        address: '10.42.7.19',
        name_label: 'esx-prod-03',
        residentVms: ['vm1', 'vm2'],
      },
      vm2: { id: 'vm2', type: 'VM', $container: 'host1', name_label: 'db-finance-prod' },
      host2: { id: 'host2', type: 'host', name_label: 'esx-dev-01', residentVms: ['vm3'] },
      vm3: { id: 'vm3', type: 'VM', $container: 'host2', name_label: 'dev-vm' },
    }

    const makeApp = (over = {}) => ({
      getObject: id => {
        const object = objects[id]
        if (object === undefined) {
          throw noSuchObject(id)
        }
        return object
      },
      getAnyObject: async id => {
        const object = objects[id]
        if (object === undefined) {
          throw noSuchObject(id)
        }
        return object
      },
      ...over,
    })

    // read on vm1 and nothing else: not on the host it runs on, not on its co-tenant
    const asContractor = {
      user: { id: 'contractor', permission: 'none' },
      userPrivileges: [{ id: 'p1', roleId: 'r1', resource: 'vm', action: 'read', effect: 'allow', selector: 'id:vm1' }],
    }

    it('does not resolve an object the caller cannot read', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$container:[resolve]:address:/^10\\./')

      const resolver = await objectResolver.buildResolver([objects.vm1], node, asContractor)

      assert.equal(resolver('host1'), undefined)
    })

    it('still resolves the objects the caller can read', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('residentVms:[resolve]:name_label:contractor-vm')

      const resolver = await objectResolver.buildResolver([objects.host1], node, asContractor)

      assert.deepEqual(resolver('vm1'), objects.vm1)
      assert.equal(resolver('vm2'), undefined)
    })

    it('cannot probe a field of an object the caller cannot read', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      // bisecting the host IP: the answer is carried by whether vm1 comes back
      const node = CM.parse('$container:[resolve]:address:/^10\\./')

      const resolver = await objectResolver.buildResolver([objects.vm1], node, asContractor)

      assert.equal(node.createPredicate(resolver)(objects.vm1), false)
    })

    it('cannot enumerate co-tenant VMs through an unreadable host', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$container:[resolve]:residentVms:[resolve]:name_label:/^db/')

      const resolver = await objectResolver.buildResolver([objects.vm1], node, asContractor)

      assert.equal(node.createPredicate(resolver)(objects.vm1), false)
    })

    it('makes a denied object indistinguishable from a missing one', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$container:[resolve]:address:/^10\\./')
      const ghost = { id: 'vm3', type: 'VM', $container: 'ghost' }

      const resolver = await objectResolver.buildResolver([objects.vm1, ghost], node, asContractor)

      assert.equal(resolver('host1'), resolver('ghost'))
    })

    it('does not prefetch through a denied object', async function () {
      const fetched = []
      const objectResolver = new ObjectResolver(
        makeApp({
          getAnyObject: async id => {
            fetched.push(id)
            const object = objects[id]
            if (object === undefined) {
              throw noSuchObject(id)
            }
            return object
          },
        })
      )
      const node = CM.parse('$container:[resolve]:residentVms:[resolve]:name_label:/^db/')

      await objectResolver.buildResolver([objects.vm1], node, asContractor)

      // the host is denied, so walking its residentVms is both a leak and a waste
      assert.deepEqual(fetched, ['host1'])
    })

    it('denies an object whose resource cannot be determined', async function () {
      // fail closed: a record which cannot be mapped to an ACL resource cannot be
      // privilege-checked, so it must not be handed to the filter
      const objectResolver = new ObjectResolver(makeApp({ getAnyObject: async () => ({ id: 'mystery' }) }))
      const node = CM.parse('$container:[resolve]:id:mystery')

      const resolver = await objectResolver.buildResolver([objects.vm1], node, asContractor)

      assert.equal(resolver('host1'), undefined)
    })

    it('an admin resolves everything', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$container:[resolve]:address:/^10\\./')
      const asAdmin = { user: { id: 'admin', permission: 'admin' }, userPrivileges: [] }

      const resolver = await objectResolver.buildResolver([objects.vm1], node, asAdmin)

      assert.deepEqual(resolver('host1'), objects.host1)
      assert(node.createPredicate(resolver)(objects.vm1))
    })

    it('is unfiltered when no privilege context is given', async function () {
      // `buildPrivilegeResolver` resolves admin-authored selectors on behalf of the
      // system: filtering those by the caller's privileges would require knowing the
      // privileges before they can be computed
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('$container:[resolve]:address:/^10\\./')

      const resolver = await objectResolver.buildResolver([objects.vm1], node)

      assert.deepEqual(resolver('host1'), objects.host1)
    })

    // a privilege selector may itself use `[resolve]` — that is what this PR
    // enables — and `Resolve.match()` throws without a resolver
    const asContractorByHost = {
      user: { id: 'contractor', permission: 'none' },
      userPrivileges: [
        {
          id: 'p1',
          roleId: 'r1',
          resource: 'vm',
          action: 'read',
          effect: 'allow',
          selector: '$container:[resolve]:name_label:esx-prod-03',
        },
      ],
    }

    it('applies a privilege whose selector uses [resolve]', async function () {
      const objectResolver = new ObjectResolver(makeApp())
      const node = CM.parse('residentVms:[resolve]:[some]:name_label:/./')

      const resolver = await objectResolver.buildResolver([objects.host1, objects.host2], node, asContractorByHost)

      // vm1 and vm2 run on esx-prod-03, so the selector allows them
      assert.deepEqual(resolver('vm1'), objects.vm1)
      assert.deepEqual(resolver('vm2'), objects.vm2)
      // vm3 runs on esx-dev-01: the selector does not match, it stays a hole
      assert.equal(resolver('vm3'), undefined)
    })

    it('does not build a selector resolver when no selector resolves', async function () {
      // the common case must pay nothing: only `vm1` and `vm2` are fetched, no
      // extra round trip for the selectors
      const fetched = []
      const app = makeApp()
      const objectResolver = new ObjectResolver({
        ...app,
        getAnyObject: async id => {
          fetched.push(id)
          return app.getAnyObject(id)
        },
      })
      const node = CM.parse('residentVms:[resolve]:[some]:name_label:/./')

      await objectResolver.buildResolver([objects.host1], node, asContractor)

      assert.deepEqual(fetched, ['vm1', 'vm2'])
    })
  })

  describe('getAnyObject', function () {
    const notFound = async () => {
      throw noSuchObject()
    }

    // the costly getters only run for ids shaped like what they hold
    const ARCHIVE_ID =
      '11111111-1111-1111-1111-111111111111/xo-vm-backups/22222222-2222-2222-2222-222222222222/20250101T000000Z.json'
    const LOG_ID = '1753776067468'

    // `getAnyObject` looks an id up in three tiers, ordered by cost:
    //   1. `getObject`, synchronous, every XAPI object
    //   2. the cheap store reads, raced against each other
    //   3. the costly backup archive and log lookups
    const makeApp = (over = {}) => ({
      getObject: id => {
        if (id !== 'vm') {
          throw noSuchObject(id)
        }
        return { id, type: 'VM' }
      },
      // an installation without an RBAC licence rejects these
      getAclV2Privilege: async () => {
        throw featureUnauthorized({ featureCode: 'RBAC' })
      },
      getAclV2Role: async () => {
        throw featureUnauthorized({ featureCode: 'RBAC' })
      },
      getGroup: notFound,
      getJob: notFound,
      getProxy: notFound,
      getRemote: notFound,
      getSchedule: notFound,
      tasks: { get: notFound },
      getUser: async id => {
        if (id !== 'user') {
          throw noSuchObject(id)
        }
        return { id, email: 'test@test.com' }
      },
      getXenServer: notFound,
      getVmBackupArchive: async id => {
        if (id !== ARCHIVE_ID) {
          throw noSuchObject(id)
        }
        return { id, kind: 'archive' }
      },
      // called without an argument so that every id of a filter run shares one
      // scan: it returns the whole map and misses are `undefined`, not a throw
      getBackupNgLogs: async () => ({ [LOG_ID]: { id: LOG_ID, message: 'backup' } }),
      ...over,
    })

    it('returns an XAPI object', async function () {
      assert.deepEqual(await new ObjectResolver(makeApp()).getAnyObject('vm'), { id: 'vm', type: 'VM' })
    })

    it('returns an object found by one of the cheap getters', async function () {
      assert.deepEqual(await new ObjectResolver(makeApp()).getAnyObject('user'), {
        id: 'user',
        email: 'test@test.com',
      })
    })

    it('obfuscates the password of a resolved user', async function () {
      let opts
      const objectResolver = new ObjectResolver(
        makeApp({
          getUser: async (id, _opts) => {
            opts = _opts
            return { id, pw_hash: 'secret' }
          },
        })
      )

      await objectResolver.getAnyObject('user')

      assert.deepEqual(opts, { obfuscatePassword: true })
    })

    it('ignores featureUnauthorized raised by the RBAC getters', async function () {
      // `user` is only found once the RBAC rejections have been ignored
      assert.deepEqual(await new ObjectResolver(makeApp()).getAnyObject('user'), {
        id: 'user',
        email: 'test@test.com',
      })
    })

    it('falls through to the costly getters', async function () {
      const objectResolver = new ObjectResolver(makeApp())

      assert.deepEqual(await objectResolver.getAnyObject(ARCHIVE_ID), { id: ARCHIVE_ID, kind: 'archive' })
      assert.deepEqual(await objectResolver.getAnyObject(LOG_ID), { id: LOG_ID, message: 'backup' })
    })

    it('does not reach the costly getters when a cheaper one matches', async function () {
      let costlyCalls = 0
      const costly = async () => {
        costlyCalls++
        throw noSuchObject()
      }
      const objectResolver = new ObjectResolver(makeApp({ getVmBackupArchive: costly, getBackupNgLogs: costly }))

      await objectResolver.getAnyObject('vm')
      await objectResolver.getAnyObject('user')

      assert.equal(costlyCalls, 0)
    })

    it('throws noSuchObject when no collection holds the id', async function () {
      await assert.rejects(
        () => new ObjectResolver(makeApp()).getAnyObject('ghost'),
        error => noSuchObject.is(error)
      )
    })

    it('propagates a genuine error raised by a cheap getter', async function () {
      const objectResolver = new ObjectResolver(
        makeApp({
          getGroup: async () => {
            throw new Error('db down')
          },
        })
      )

      await assert.rejects(
        () => objectResolver.getAnyObject('ghost'),
        error => error.errors.some(_ => _.message === 'db down')
      )
    })

    it('reports every genuine error raised by the cheap getters', async function () {
      const objectResolver = new ObjectResolver(
        makeApp({
          getGroup: async () => {
            throw new Error('db down')
          },
          getProxy: async () => {
            throw new Error('connection refused')
          },
        })
      )

      await assert.rejects(
        () => objectResolver.getAnyObject('ghost'),
        error => {
          assert.deepEqual(error.errors.map(_ => _.message).sort(), ['connection refused', 'db down'])
          return true
        }
      )
    })

    it('propagates a genuine error raised by a costly getter', async function () {
      const objectResolver = new ObjectResolver(
        makeApp({
          getBackupNgLogs: async () => {
            throw new Error('remote unreachable')
          },
        })
      )

      await assert.rejects(() => objectResolver.getAnyObject(LOG_ID), /remote unreachable/)
    })
  })
})
