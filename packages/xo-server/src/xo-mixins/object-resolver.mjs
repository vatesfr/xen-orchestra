import * as CM from 'complex-matcher'
import { asyncEach } from '@vates/async-each'
import { featureUnauthorized, noSuchObject } from 'xo-common/api-errors.js'
import { BACKUP_ARCHIVE_ID_REGEX } from './backups-ng/_backupArchiveId.mjs'
import { RBAC_RESOURCE_BY_XAPI_TYPE, hasPrivilegeOn } from '@xen-orchestra/acl'

class AggregateError extends Error {
  constructor(errors, message) {
    super(message)
    this.errors = errors
  }
}

/**
 * @typedef {import('@vates/types').XoApp} XoApp
 * @typedef {import('@vates/types').XoRecord} XoRecord
 * @typedef {import('complex-matcher').Node} CmNode
 * @typedef {import('complex-matcher').Resolver} CmResolver
 */

const getAnyObjectsConcurrency = 10

export default class ObjectResolver {
  /**
   * @param {XoApp} app
   */
  constructor(app) {
    this._app = app
    this._resourceByObject = new WeakMap()
  }

  /**
   * Record the RBAC resource an object was fetched as.
   *
   * XAPI records are recognised by their `type`, but no `NonXapiXoRecord` carries
   * a discriminator, so for those the resource is only knowable here, where the
   * getter which produced the object is known.
   *
   * @template {XoRecord} Record
   * @param {Record} object
   * @param {string} [resource]
   * @returns {Record} `object`, to be used inline in a `return`
   */
  _label(object, resource) {
    if (resource !== undefined && typeof object === 'object' && object !== null) {
      this._resourceByObject.set(object, resource)
    }
    return object
  }

  /**
   * @param {unknown} object
   * @returns {string | undefined} `undefined` when the object has no RBAC resource
   */
  _getResource(object) {
    if (typeof object !== 'object' || object === null) {
      return undefined
    }
    return this._resourceByObject.get(object) ?? RBAC_RESOURCE_BY_XAPI_TYPE[object.type]
  }

  /**
   * Whether `privilegeContext`'s user may read this object.
   *
   * An object whose resource cannot be determined is refused: `hasPrivilegeOn`
   * validates the resource before its admin shortcut and throws on an unknown
   * one, so guessing would turn a filter into a 500 instead of a refusal.
   *
   * @param {object} object
   * @param {{ user: object, userPrivileges: object[] } | undefined} privilegeContext
   * @param {CmResolver} [selectorResolver] resolver for the `[resolve]` of the selectors
   * @returns {boolean}
   */
  _mayRead(object, privilegeContext, selectorResolver) {
    if (privilegeContext === undefined) {
      return true
    }

    const resource = this._getResource(object)
    if (resource === undefined) {
      return false
    }

    const { user, userPrivileges } = privilegeContext
    return hasPrivilegeOn({ user, userPrivileges, resource, action: 'read', objects: object }, selectorResolver)
  }

  /**
   * The selectors of `userPrivileges` which dereference ids, parsed.
   *
   * Empty when no selector uses `[resolve]`, which is the common case: callers
   * then skip building a resolver for them entirely.
   *
   * @param {{ userPrivileges: { selector?: string }[] } | undefined} privilegeContext
   * @returns {CmNode[]}
   */
  _resolvingSelectorNodes(privilegeContext) {
    if (privilegeContext === undefined) {
      return []
    }

    const nodes = []
    for (const { selector } of privilegeContext.userPrivileges) {
      if (selector !== undefined) {
        const node = CM.parse(selector)
        if (CM.getResolveFields(node).length > 0) {
          nodes.push(node)
        }
      }
    }
    return nodes
  }

  /**
   * Resolver for the ids a privilege *selector* dereferences, built over the
   * objects that selector is about to be matched against.
   *
   * A selector may itself use `[resolve]` — that is what this PR enables — and
   * `Resolve.match()` throws without a resolver. So deciding whether the caller
   * may read a batch needs its own resolver, one level down.
   *
   * It is deliberately built *without* a privilege context: whether the caller
   * may read these objects is precisely what the selectors are being resolved
   * for, so filtering them by that same decision would be circular. This is the
   * same trade-off `buildPrivilegeResolver()` already makes in the REST layer,
   * and the selectors are administrator-authored, not caller-supplied.
   *
   * Having no context also terminates the recursion: the inner call cannot
   * build a selector resolver of its own.
   *
   * @param {XoRecord[]} objects
   * @param {CmNode[]} selectorNodes from {@link _resolvingSelectorNodes}
   * @returns {Promise<CmResolver | undefined>}
   */
  async _buildSelectorResolver(objects, selectorNodes) {
    if (selectorNodes.length === 0) {
      return undefined
    }

    return this.buildResolver(objects, new CM.And(selectorNodes))
  }

  /**
   * Synchronous resolver, limited to XAPI objects: they are the only ones held
   * in memory and therefore the only ones reachable without awaiting.
   *
   * @template {import('@vates/types').XapiXoRecord} Record
   * @param {Record['id']} id
   * @returns {Record | undefined} `undefined` when the id is unknown
   */
  xapiObjectResolver(id) {
    try {
      return this._app.getObject(id)
    } catch {
      return undefined
    }
  }

  /**
   * Build a resolver for a specific filter, by prefetching every object that
   * filter will dereference.
   *
   * complex-matcher cannot do this itself: `match()` is synchronous, because the
   * predicate it produces is handed to `Array#filter`. Yet only XAPI objects can
   * be read synchronously, every other record is fetched from a database by the
   * asynchronous `getAnyObject()`. So the awaiting is lifted out of matching and
   * done up front and what matching gets is a plain synchronous lookup.
   *
   * Resolution is walked level by level because a level's ids are only known
   * once the previous one has been fetched, and each id is fetched at most once
   * for the whole filter run.
   *
   * Objects the caller may not read are left out, so that they resolve to
   * `undefined` exactly like an id which holds nothing. Without this a filter is
   * an oracle: which of the caller's *own* objects come back answers questions
   * about objects they cannot see.
   *
   * @param {XoRecord | XoRecord[]} objects the objects the filter will be matched against
   * @param {CmNode} filterNode
   * @param {{ user: object, userPrivileges: object[] }} [privilegeContext]
   * @returns {Promise<CmResolver>}
   */
  async buildResolver(objects, filterNode, privilegeContext) {
    /** @type {XoRecord[]} */
    let objectArray
    if (!Array.isArray(objects)) {
      objectArray = [objects]
    } else {
      objectArray = objects
    }

    /** @type {Map<XoRecord['id'], XoRecord>} */
    const anyObjects = new Map()

    // ids which `getAnyObject()` could not resolve, remembered so that a filter
    // reaching the same dangling id from another branch does not walk the whole
    // getter chain again
    /** @type {Set<XoRecord['id']>} */
    const unresolvableIds = new Set()

    // parsed once for the whole run: a selector is re-parsed per object by
    // `hasPrivilegeOn` anyway, but this one only decides whether a resolver is
    // needed at all
    const selectorNodes = this._resolvingSelectorNodes(privilegeContext)

    /**
     * @param {XoRecord[]} objectsToProcess
     * @param {CmNode} node
     * @returns {Promise<void>}
     */
    const process = async (objectsToProcess, node) => {
      const fields = CM.getResolveFields(node)

      for (const field of fields) {
        /** @type {Set<XoRecord['id']>} */
        const objectIds = new Set()
        for (const objectToProcess of objectsToProcess) {
          const ids = field.path.reduce((object, path) => object?.[path], objectToProcess)
          if (ids !== undefined) {
            for (const id of Array.isArray(ids) ? ids : [ids]) {
              if (typeof id === 'string') {
                objectIds.add(id)
              }
            }
          }
        }

        // fetched first, authorized second: the privilege check of a whole batch
        // may itself need a resolver, which can only be built once the batch is
        // known
        /** @type {Map<XoRecord['id'], XoRecord>} */
        const fetchedObjects = new Map()

        await asyncEach(
          objectIds,
          async objectId => {
            if (!anyObjects.has(objectId) && !unresolvableIds.has(objectId)) {
              let fetchedObject
              try {
                fetchedObject = await this._app.getAnyObject(objectId)
              } catch (error) {
                if (!noSuchObject.is(error)) {
                  throw error
                }
              }

              if (fetchedObject !== undefined) {
                fetchedObjects.set(objectId, fetchedObject)
              } else {
                unresolvableIds.add(objectId)
              }
            }
          },
          { concurrency: getAnyObjectsConcurrency }
        )

        if (fetchedObjects.size > 0) {
          const selectorResolver = await this._buildSelectorResolver(Array.from(fetchedObjects.values()), selectorNodes)

          for (const [objectId, fetchedObject] of fetchedObjects) {
            // a denied object is remembered as unresolvable: the resolver then
            // cannot tell the filter apart from a dangling id, and `process()`
            // does not walk into it
            if (this._mayRead(fetchedObject, privilegeContext, selectorResolver)) {
              anyObjects.set(objectId, fetchedObject)
            } else {
              unresolvableIds.add(objectId)
            }
          }
        }

        /** @type {XoRecord[]} */
        const resolvedObjects = []
        for (const objectId of objectIds) {
          const resolvedObject = anyObjects.get(objectId)
          if (resolvedObject !== undefined) {
            resolvedObjects.push(resolvedObject)
          }
        }

        if (resolvedObjects.length > 0) {
          await process(resolvedObjects, field.resolveNode.child)
        }
      }
    }

    await process(objectArray, filterNode)

    return id => anyObjects.get(id)
  }

  /**
   * Look an id up in every collection which can hold an `XoRecord`.
   *
   * Ordered by cost and parallelized where pertinent.
   *
   * @template {XoRecord} Record
   * @param {Record['id']} id
   * @returns {Promise<Record>}
   * @throws `noSuchObject` when no collection holds this id
   */
  async getAnyObject(id) {
    // We do getObject first because it covers all XAPI object
    try {
      return await this._app.getObject(id)
    } catch (error) {
      if (!noSuchObject.is(error)) {
        throw error
      }
    }

    // Then the cheap getters in parallel
    // paired with the RBAC resource they hold: this is the only place a non-XAPI
    // record can be classified, since none of them carries a type discriminator
    const parallelGetters = [
      ['acl-privilege', () => this._app.getAclV2Privilege(id)],
      ['acl-role', () => this._app.getAclV2Role(id)],
      ['group', () => this._app.getGroup(id)],
      ['backup-job', () => this._app.getJob(id)],
      ['proxy', () => this._app.getProxy(id)],
      ['backup-repository', () => this._app.getRemote(id)],
      ['schedule', () => this._app.getSchedule(id)],
      ['task', () => this._app.tasks.get(id)],
      ['user', () => this._app.getUser(id, { obfuscatePassword: true })],
      ['server', () => this._app.getXenServer(id)],
    ]

    // the thunks and the `async` are both deliberate: a getter which throws
    // *synchronously* must become a rejection like any other.
    //
    // Building the promises directly in the array literal, or calling the getters
    // inside the executor below, lets such a throw escape it: the promise then
    // rejects with that error instead of the `errors` array — so the `catch`
    // iterates an `Error` and reports `errors is not iterable` rather than the real cause.
    const parallelPromises = parallelGetters.map(async ([resource, getter]) => this._label(await getter(), resource))
    try {
      return await new Promise((resolve, reject) => {
        let pending = parallelPromises.length
        const errors = []
        for (const promise of parallelPromises) {
          promise.then(resolve, error => {
            if (!noSuchObject.is(error) && !featureUnauthorized.is(error)) {
              errors.push(error)
            }

            if (--pending === 0) {
              reject(errors)
            }
          })
        }
      })
    } catch (errors) {
      if (errors.length > 0) {
        throw new AggregateError(errors, `object-resolver failed on the id: ${id}`)
      }
    }

    // Then the more costly logs and archives
    if (typeof id === 'string') {
      const getters = []

      if (id.match(BACKUP_ARCHIVE_ID_REGEX)) {
        getters.push(['backup-archive', () => this._app.getVmBackupArchive(id)])
      }

      if (/^\d+$/.test(id)) {
        getters.push(['backup-log', async () => (await this._app.getBackupNgLogs())[id]])
      }

      for (const [resource, getter] of getters) {
        try {
          return this._label(await getter(), resource)
        } catch (error) {
          if (!noSuchObject.is(error) && !featureUnauthorized.is(error)) {
            throw error
          }
        }
      }
    }

    throw noSuchObject(id)
  }
}
