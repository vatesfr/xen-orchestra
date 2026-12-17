import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'

import Xo from './xo.mjs'

const { before, describe, it } = test

// resolves with the arguments of the next `name` event of `emitter`
const nextEvent = (emitter, name) => new Promise(resolve => emitter.once(name, (...args) => resolve(args)))

describe('registerCollection', () => {
  // a single instance for all the tests: each instance opens the LevelDB of `datadir`, and the ones that do not
  // get its lock retry forever to connect to the first one, which keeps the test process from exiting
  let xo
  before(() => {
    xo = new Xo({
      config: {
        datadir: '/tmp/xo-test-datadir',
        resourceCacheDelay: '1s',
        backups: { listingDebounce: '1m', journalRetention: '30 days' },
      },
      appVersion: 'test',
    })
  })

  // the `backup-archive` SSE events are built from this wrapper: the collection emits arrays of items, the
  // emitter returned by `getXoEventEmitterByType` emits one `(object, previous)` event per item
  it('turns the array payloads of a collection into add, update and remove events', async () => {
    const collection = new EventEmitter()
    collection.get = async () => []

    xo.hooks.emit('registerCollection', { collection, type: 'backup-archive' })
    // the registration is asynchronous (it waits for the initial load): let it finish
    await new Promise(resolve => setImmediate(resolve))
    const emitter = xo.getXoEventEmitterByType('backup-archive')

    const archive = { id: 'archive-1', vm: 'vm-1' }

    const added = nextEvent(emitter, 'add')
    collection.emit('add', [archive])
    assert.deepEqual(await added, [archive, undefined])

    const updated = nextEvent(emitter, 'update')
    collection.emit('update', [{ ...archive, size: 2 }])
    assert.deepEqual(await updated, [{ ...archive, size: 2 }, archive])

    const removed = nextEvent(emitter, 'remove')
    collection.emit('remove', ['archive-1'])
    assert.deepEqual(await removed, [undefined, { ...archive, size: 2 }])
  })

  describe('isolates the cached objects from the ones emitted by the collection', () => {
    // the SSE listeners compare an `update` with its `previous` to skip the ones without visible changes:
    // if a caller mutates the object it passed to the collection, the mutation must not leak into the cache,
    // otherwise `previous` already contains the changes of the next `update`, which is then never sent
    const registerJobs = async () => {
      const collection = new EventEmitter()
      collection.get = async () => []

      xo.hooks.emit('registerCollection', { collection, type: 'job' })
      await new Promise(resolve => setImmediate(resolve))

      return { collection, emitter: xo.getXoEventEmitterByType('job') }
    }

    // a job created with settings keyed by a temporary schedule ID, then updated with the real schedule ID
    const createdJob = () => ({
      id: 'job-1',
      settings: { '': { reportWhen: 'failure' }, tmpId: { exportRetention: 7 } },
    })
    const updatedJob = () => ({
      id: 'job-1',
      settings: { '': { reportWhen: 'failure' }, realId: { exportRetention: 7 } },
    })
    const replaceTmpId = job => {
      job.settings.realId = job.settings.tmpId
      delete job.settings.tmpId
    }

    it('after the add event has been emitted', async () => {
      const { collection, emitter } = await registerJobs()
      const job = createdJob()

      const added = nextEvent(emitter, 'add')
      collection.emit('add', [job])
      await added

      replaceTmpId(job)

      const updated = nextEvent(emitter, 'update')
      collection.emit('update', [updatedJob()])
      const [, previous] = await updated

      assert.deepEqual(previous, createdJob())
    })

    // the events of an object are handled one after the other: the copy must be made when the collection
    // emits the object, not when its event is handled, which can be later
    it('before the add event has been emitted', async () => {
      const { collection, emitter } = await registerJobs()
      const job = createdJob()

      const added = nextEvent(emitter, 'add')
      collection.emit('add', [job])
      replaceTmpId(job)
      const [object] = await added

      assert.deepEqual(object, createdJob())

      const updated = nextEvent(emitter, 'update')
      collection.emit('update', [updatedJob()])
      const [, previous] = await updated

      assert.deepEqual(previous, createdJob())
    })
  })
})
