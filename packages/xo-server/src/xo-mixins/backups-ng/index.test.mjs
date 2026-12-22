import assert from 'assert/strict'
import Disposable from 'promise-toolbox/Disposable'
import EventEmitter from 'node:events'
import test from 'node:test'
import TimeoutError from 'promise-toolbox/TimeoutError'
import { formatJournalEvents, formatVmBackups } from '@xen-orchestra/backups/formatVmBackups.mjs'
import { makeOnProgress } from '@vates/task/combineEvents'
import { Task } from '@vates/task'

import BackupNg, { backupsListingRetryDelay, followCurrentTaskAbort } from './index.mjs'
import { filenameOf, journalEntryPath, metadataOf, VM } from './_vmBackupsFixtures.mjs'

const { afterEach, beforeEach, describe, it, mock } = test

// must be kept in sync with `index.mjs`
const LISTING_TIMEOUT = 30e3
const LISTING_DEBOUNCE = 60e3
const VM_BACKUP_ARCHIVES_POLL_INTERVAL = 60e3
const VM_BACKUP_ARCHIVES_FULL_POLL_INTERVAL = 10 * 60e3
const VM_BACKUP_JOURNAL_PURGE_TIMEOUT = 10 * 60e3

const getDuration = key => (key === 'backups.journalRetention' ? 30 * 24 * 60 * 60e3 : LISTING_DEBOUNCE)

// `mock.timers.tick()` is synchronous: yield to the event loop so that the promise continuations
// it scheduled have run before the assertions
const tick = async ms => {
  mock.timers.tick(ms)
  await new Promise(resolve => setImmediate(resolve))
}

const createBackupNg = () =>
  new BackupNg({
    config: { getDuration },
    hooks: { on() {} },
  })

describe('backupsListingRetryDelay()', () => {
  it('follows the Fibonacci sequence', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(backupsListingRetryDelay), [30e3, 30e3, 60e3, 90e3, 150e3, 240e3])
  })

  it('is capped at 1h', () => {
    assert.equal(backupsListingRetryDelay(100), 60 * 60 * 1e3)
  })
})

describe('followCurrentTaskAbort()', () => {
  // resolves with the reason once the signal of the current task is aborted
  const untilAborted = () =>
    new Promise(resolve => {
      const signal = Task.abortSignal
      signal.addEventListener('abort', () => resolve(signal.reason), { once: true })
    })

  it('aborts a root task when the task running it is aborted', async () => {
    const caller = new Task({ onProgress() {} })

    const pReason = caller.run(() => followCurrentTaskAbort(new Task({ onProgress() {} })).run(untilAborted))
    caller.abort('stop')

    assert.equal(await pReason, 'stop')
  })

  it('aborts a root task created by an already aborted task', async () => {
    const caller = new Task({ onProgress() {} })
    let hasRun = false

    await assert.rejects(
      caller.run(() => {
        caller.abort('stop')

        return followCurrentTaskAbort(new Task({ onProgress() {} })).run(() => {
          hasRun = true
        })
      }),
      reason => reason === 'stop'
    )
    assert.equal(hasRun, false)
  })

  it('leaves a task created outside of any task alone', async () => {
    const task = followCurrentTaskAbort(new Task({ onProgress() {} }))

    assert.equal(await task.run(() => Task.abortSignal.aborted), false)
  })
})

describe('_listVmBackupsWithBackoff()', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('starts a new listing when the previous one never settled', async () => {
    const backupNg = createBackupNg()
    let calls = 0
    backupNg._listVmBackupsOnRemoteUncached = () => {
      ++calls
      return new Promise(() => {})
    }

    const first = backupNg._listVmBackupsWithBackoff('remote')
    await tick(LISTING_TIMEOUT)
    assert.ok((await first).error instanceof TimeoutError)
    assert.equal(calls, 1)

    // the repository is in its retry delay, it is reported as failing without being listed again
    assert.ok((await backupNg._listVmBackupsWithBackoff('remote')).error instanceof TimeoutError)
    assert.equal(calls, 1)

    // the debounce entry has been dropped even though the underlying listing is still running:
    // this is what putting the timeout *inside* the debounced call buys
    await tick(LISTING_DEBOUNCE)
    backupNg._listVmBackupsWithBackoff('remote')
    assert.equal(calls, 2)
  })

  it('counts a single attempt for all the callers of a listing', async () => {
    const backupNg = createBackupNg()
    const error = new Error('unreachable')
    let calls = 0
    backupNg._listVmBackupsOnRemoteUncached = () => {
      ++calls
      return Promise.reject(error)
    }

    const results = await Promise.all([
      backupNg._listVmBackupsWithBackoff('remote'),
      backupNg._listVmBackupsWithBackoff('remote'),
      backupNg._listVmBackupsWithBackoff('remote'),
    ])

    assert.deepEqual(results, [{ error }, { error }, { error }])
    assert.equal(calls, 1)
    assert.equal(backupNg._backupsListingRetry.remote.attempt, 1)
  })

  it('does not count a caller which arrives after the listing failed', async () => {
    const backupNg = createBackupNg()
    const error = new Error('unreachable')
    let calls = 0
    backupNg._listVmBackupsOnRemoteUncached = () => {
      ++calls
      return Promise.reject(error)
    }

    assert.deepEqual(await backupNg._listVmBackupsWithBackoff('remote'), { error })
    assert.equal(backupNg._backupsListingRetry.remote.attempt, 1)

    // past the retry delay but still inside the debounce window: the caller gets the cached
    // rejection back and it must not be counted a second time
    await tick(backupsListingRetryDelay(0) + 1e3)
    assert.deepEqual(await backupNg._listVmBackupsWithBackoff('remote'), { error })
    assert.equal(calls, 1)
    assert.equal(backupNg._backupsListingRetry.remote.attempt, 1)
  })

  it('increases the retry delay on each consecutive failure', async () => {
    const backupNg = createBackupNg()
    const error = new Error('unreachable')
    backupNg._listVmBackupsOnRemoteUncached = () => Promise.reject(error)

    await backupNg._listVmBackupsWithBackoff('remote')
    assert.equal(backupNg._backupsListingRetry.remote.nextAttemptAt, Date.now() + backupsListingRetryDelay(0))

    // past both the retry delay and the debounce window
    await tick(LISTING_DEBOUNCE + 1e3)
    await backupNg._listVmBackupsWithBackoff('remote')
    assert.equal(backupNg._backupsListingRetry.remote.attempt, 2)
    assert.equal(backupNg._backupsListingRetry.remote.nextAttemptAt, Date.now() + backupsListingRetryDelay(1))
  })

  it('clears the retry state when the listing succeeds again', async () => {
    const backupNg = createBackupNg()
    const backupsByVm = { vm: [] }
    const error = new Error('unreachable')
    let failing = true
    backupNg._listVmBackupsOnRemoteUncached = () => (failing ? Promise.reject(error) : Promise.resolve(backupsByVm))

    assert.deepEqual(await backupNg._listVmBackupsWithBackoff('remote'), { error })
    failing = false

    // the repository is not listed again before its retry delay has passed
    assert.deepEqual(await backupNg._listVmBackupsWithBackoff('remote'), { error })

    await tick(LISTING_DEBOUNCE + 1e3)
    assert.deepEqual(await backupNg._listVmBackupsWithBackoff('remote'), { backupsByVm })
    assert.equal(backupNg._backupsListingRetry.remote, undefined)
  })
})

describe('listVmBackupsNg()', () => {
  // as returned by a listing: a VM without any backup is not listed at all
  const BACKUPS_BY_VM = { vmWithBackups: [{ id: 'remote/backup' }] }

  // records `'*'` for a listing of the whole repository, the VM id for a per-VM one
  const createListing = backupNg => {
    const calls = []
    backupNg._listVmBackupsOnRemoteUncached = (remoteId, { vmId } = {}) => {
      calls.push(vmId ?? '*')
      return Promise.resolve(vmId === undefined ? { ...BACKUPS_BY_VM } : { [vmId]: BACKUPS_BY_VM[vmId] ?? [] })
    }
    return calls
  }

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('does not narrow down the listing of a caller which asked for every VM', async () => {
    const backupNg = createBackupNg()
    const calls = createListing(backupNg)

    // the VM dashboard asks for a single VM, which has no backup on this repository
    assert.deepEqual(await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithoutBackups' }), {
      remote: { vmWithoutBackups: [] },
    })

    // inside the debounce window, a caller which asked for every VM must still see them all,
    // which requires listing the repository as a whole
    assert.deepEqual(await backupNg.listVmBackupsNg(['remote']), { remote: BACKUPS_BY_VM })
    assert.deepEqual(calls, ['vmWithoutBackups', '*'])
  })

  it('narrows down the listing to the requested VM', async () => {
    const backupNg = createBackupNg()
    const calls = createListing(backupNg)

    assert.deepEqual(await backupNg.listVmBackupsNg(['remote']), { remote: BACKUPS_BY_VM })

    // inside the debounce window, a caller which asked for a single VM must only get that one
    assert.deepEqual(await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }), {
      remote: { vmWithBackups: BACKUPS_BY_VM.vmWithBackups },
    })

    // a VM without any backup is not listed by the repository, it must still be reported as empty
    assert.deepEqual(await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithoutBackups' }), {
      remote: { vmWithoutBackups: [] },
    })

    // a listing of the whole repository has its own cache entry: each VM is listed on its own
    assert.deepEqual(calls, ['*', 'vmWithBackups', 'vmWithoutBackups'])
  })

  it('lists a VM alone when the repository has not been listed as a whole', async () => {
    const backupNg = createBackupNg()
    const calls = createListing(backupNg)

    assert.deepEqual(await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }), {
      remote: { vmWithBackups: BACKUPS_BY_VM.vmWithBackups },
    })
    assert.deepEqual(calls, ['vmWithBackups'])
  })

  it('does not reuse the listing of a VM for another one', async () => {
    const backupNg = createBackupNg()
    const calls = createListing(backupNg)

    await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithoutBackups' })
    assert.deepEqual(await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }), {
      remote: { vmWithBackups: BACKUPS_BY_VM.vmWithBackups },
    })

    assert.deepEqual(calls, ['vmWithoutBackups', 'vmWithBackups'])
  })

  it('lists a VM only once for all the callers of a debounce window', async () => {
    const backupNg = createBackupNg()
    const calls = createListing(backupNg)

    await Promise.all([
      backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }),
      backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }),
    ])
    assert.deepEqual(calls, ['vmWithBackups'])

    await tick(LISTING_DEBOUNCE + 1e3)
    await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' })
    assert.deepEqual(calls, ['vmWithBackups', 'vmWithBackups'])
  })

  it('counts a single attempt for all the callers of a failed per-VM listing', async () => {
    const backupNg = createBackupNg()
    const error = new Error('unreachable')
    let calls = 0
    backupNg._listVmBackupsOnRemoteUncached = () => {
      ++calls
      return Promise.reject(error)
    }

    await Promise.all([
      backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }),
      backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }),
    ])

    assert.equal(calls, 1)
    assert.equal(backupNg._backupsListingRetry.remote.attempt, 1)
  })

  it('reports a failed listing as `null` whether a VM was requested or not', async () => {
    const backupNg = createBackupNg()
    backupNg._listVmBackupsOnRemoteUncached = () => Promise.reject(new Error('unreachable'))

    assert.deepEqual(await backupNg.listVmBackupsNg(['remote']), { remote: null })
    assert.deepEqual(await backupNg.listVmBackupsNg(['remote'], { vmId: 'vmWithBackups' }), { remote: null })
  })

  it('lists a repository only once for all the callers of a debounce window', async () => {
    const backupNg = createBackupNg()
    const calls = createListing(backupNg)

    await Promise.all([backupNg.listVmBackupsNg(['remote']), backupNg.listVmBackupsNg(['remote'])])
    assert.equal(calls.length, 1)

    await tick(LISTING_DEBOUNCE + 1e3)
    await backupNg.listVmBackupsNg(['remote'])
    assert.equal(calls.length, 2)
  })
})

describe('invalidateVmBackupsListing()', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('lists the repository again instead of waiting for its retry delay', async () => {
    const backupNg = createBackupNg()
    const backupsByVm = { vm: [] }
    let failing = true
    backupNg._listVmBackupsOnRemoteUncached = () =>
      failing ? Promise.reject(new Error('unreachable')) : Promise.resolve(backupsByVm)

    await backupNg._listVmBackupsWithBackoff('remote')
    failing = false

    backupNg.invalidateVmBackupsListing('remote')

    assert.deepEqual(await backupNg._listVmBackupsWithBackoff('remote'), { backupsByVm })
  })

  it('drops the listing of the whole repository and the per-VM ones', async () => {
    const backupNg = createBackupNg()
    const calls = []
    backupNg._listVmBackupsOnRemoteUncached = (remoteId, { vmId } = {}) => {
      calls.push(vmId ?? '*')
      return Promise.resolve(vmId === undefined ? { vm: [] } : { [vmId]: [] })
    }

    await backupNg.listVmBackupsNg(['remote'])
    await backupNg.listVmBackupsNg(['remote'], { vmId: 'vm' })
    assert.deepEqual(calls, ['*', 'vm'])

    backupNg.invalidateVmBackupsListing('remote')

    // both entries are gone: the per-VM one has its own cache key, which is not reached by
    // dropping the entry of the repository
    await backupNg.listVmBackupsNg(['remote'])
    await backupNg.listVmBackupsNg(['remote'], { vmId: 'vm' })
    assert.deepEqual(calls, ['*', 'vm', '*', 'vm'])
  })

  it('ignores the outcome of a listing which is still running', async () => {
    const backupNg = createBackupNg()
    let rejectListing
    backupNg._listVmBackupsOnRemoteUncached = () =>
      new Promise((resolve, reject) => {
        rejectListing = reject
      })

    const pending = backupNg._listVmBackupsWithBackoff('remote')
    backupNg.invalidateVmBackupsListing('remote')

    rejectListing(new Error('unreachable'))
    await pending

    // this listing no longer represents the state of the repository, it must not put it in a
    // retry delay
    assert.equal(backupNg._backupsListingRetry.remote, undefined)
  })
})

const REMOTE_ID = 'a-remote-id'

// mock of the subset of `RemoteAdapter` used to list and delete the backups
class Repository {
  metadataByFilename = new Map()
  journal = []

  nListings = 0

  // the `before` of each journal purge, in order
  purges = []

  // set to make every read fail, as an unreachable repository does
  failWith

  constructor(metadata) {
    metadata.forEach(_ => this.metadataByFilename.set(_._filename, _))
  }

  // writes a backup and its journal entry, as a backup job does
  add(metadata) {
    this.metadataByFilename.set(metadata._filename, metadata)
    const date = Date.now()
    this.journal.push({
      event: 'add',
      filename: metadata._filename,
      vmUuid: metadata.vm.uuid,
      date,
      _filename: journalEntryPath(date),
    })
  }

  #mayFail() {
    if (this.failWith !== undefined) {
      throw this.failWith
    }
  }

  get adapter() {
    return {
      deleteVmBackups: async filenames => {
        for (const filename of filenames) {
          this.metadataByFilename.delete(filename)
          const date = Date.now()
          this.journal.push({ event: 'del', filename, vmUuid: VM, date, _filename: journalEntryPath(date) })
        }
      },
      listAllVmBackups: async () => {
        this.#mayFail()
        this.nListings++
        return { [VM]: [...this.metadataByFilename.values()] }
      },
      purgeBackupJournal: async before => {
        this.purges.push(before)
      },
      readBackupJournalEvents: async cursor => {
        this.#mayFail()
        const entries = cursor === undefined ? this.journal.slice() : this.journal.filter(_ => _._filename > cursor)
        if (entries.length > 0) {
          cursor = entries[entries.length - 1]._filename
        }
        return {
          cursor,
          events: entries.map(({ event, filename, vmUuid }) => {
            const metadata = this.metadataByFilename.get(filename)
            // a backup which is gone is reported as deleted, whatever its last event says
            return metadata === undefined ? { event: 'del', vmUuid, filename } : { event, vmUuid, filename, metadata }
          }),
        }
      },
    }
  }
}

// instantiates the mixin with the minimum an `Xo` app provides to it
const createBackupNgWithRepository = repository => {
  const app = {
    config: { getDuration },
    getAllRemotes: async () => [{ id: REMOTE_ID, enabled: true }],
    getBackupsRemoteAdapter: () => new Disposable(() => {}, repository.adapter),
    getRemoteWithCredentials: async id => {
      assert.equal(id, REMOTE_ID)
      return { id: REMOTE_ID, url: 'file:///media/backup' }
    },
    hooks: new EventEmitter(),
    registerJobExecutor() {},
  }
  return new BackupNg(app)
}

const PROXY_ID = 'a-proxy-id'

// serves the same in-memory repository through the RPCs a proxy exposes
//
// `backupLogs` is what the proxy streams when it runs a backup job: an async iterable of task events
const createBackupNgWithProxiedRepository = (repository, { journal = true, failsToList = false, backupLogs } = {}) => {
  const adapter = repository.adapter
  const app = {
    config: { get: () => ({}), getDuration },
    getAllRemotes: async () => [{ id: REMOTE_ID, enabled: true }],
    getRemoteWithCredentials: async id => {
      assert.equal(id, REMOTE_ID)
      return { id: REMOTE_ID, url: 'file:///media/backup', proxy: PROXY_ID }
    },
    callProxyMethod: async (proxyId, method, params) => {
      assert.equal(proxyId, PROXY_ID)

      if (method === 'backup.listVmBackups') {
        // the proxy omits the repositories it failed to list
        return failsToList ? {} : { [REMOTE_ID]: formatVmBackups(await adapter.listAllVmBackups(), REMOTE_ID) }
      }

      if (method === 'backup.listVmBackupsJournal') {
        if (!journal) {
          throw { code: -32601, message: `method not found: ${method}`, data: method } // eslint-disable-line no-throw-literal
        }
        const { events, cursor } = await adapter.readBackupJournalEvents(params.cursor, { mustExist: params.mustExist })
        return { events: formatJournalEvents(events, REMOTE_ID), cursor }
      }

      if (method === 'backup.deleteVmBackups') {
        return adapter.deleteVmBackups(params.filenames)
      }

      if (method === 'backup.purgeVmBackupsJournal') {
        return adapter.purgeBackupJournal(params.before)
      }

      if (method === 'backup.run') {
        return backupLogs()
      }

      throw new Error(`unexpected proxy method ${method}`)
    },
    hooks: new EventEmitter(),
    jobExecutors: {},
    registerJobExecutor(type, executor) {
      this.jobExecutors[type] = executor
    },
    tasks: { createExternalProgressHandler: makeOnProgress },
  }
  return new BackupNg(app)
}

const idsOf = backupsByVmByRemote => backupsByVmByRemote[REMOTE_ID][VM].map(_ => _.id)

// a backup as `listVmBackupsNg()` names it, i.e. prefixed with the repository it was read from
const idOf = name => `${REMOTE_ID}/${filenameOf(VM, name)}`

describe('deleteVmBackupsNg', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('makes the deletion visible at once, without listing the repository again', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000'), metadataOf(VM, '20260811T093000')])
    const backupNg = createBackupNgWithRepository(repository)

    assert.deepEqual(idsOf(await backupNg.listVmBackupsNg([REMOTE_ID])), [
      idOf('20260811T090000'),
      idOf('20260811T093000'),
    ])

    await backupNg.deleteVmBackupsNg([idOf('20260811T093000')])

    // the deletion is replayed from the journal, well before the end of the refresh window
    assert.deepEqual(idsOf(await backupNg.listVmBackupsNg([REMOTE_ID])), [idOf('20260811T090000')])
    assert.equal(repository.nListings, 1)
  })
})

describe('the journal purge', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.parse('2026-08-11T10:00:00Z') })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('purges the days older than backups.journalRetention once started, then every day', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const { hooks } = backupNg._app

    hooks.emit('started')
    await tick(0)
    assert.deepEqual(repository.purges, [Date.parse('2026-07-12T10:00:00Z')])

    await tick(24 * 60 * 60e3)
    assert.deepEqual(repository.purges, [Date.parse('2026-07-12T10:00:00Z'), Date.parse('2026-07-13T10:00:00Z')])

    hooks.emit('stop')
  })

  it('purges the next repository when one does not answer', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const app = backupNg._app
    app.getAllRemotes = async () => [
      { id: 'hung', enabled: true },
      { id: REMOTE_ID, enabled: true },
    ]
    app.getRemoteWithCredentials = async id => ({ id, url: 'file:///media/backup' })
    app.getBackupsRemoteAdapter = ({ id }) =>
      new Disposable(() => {}, {
        ...repository.adapter,
        ...(id === 'hung' && { purgeBackupJournal: () => new Promise(() => {}) }),
      })

    app.hooks.emit('started')
    await tick(0)
    await tick(VM_BACKUP_JOURNAL_PURGE_TIMEOUT)
    app.hooks.emit('stop')

    assert.deepEqual(repository.purges, [Date.parse('2026-07-12T10:10:00Z')])
  })

  it('purges a repository attached to a proxy through the proxy', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithProxiedRepository(repository)
    const { hooks } = backupNg._app

    hooks.emit('started')
    await tick(0)
    hooks.emit('stop')

    assert.deepEqual(repository.purges, [Date.parse('2026-07-12T10:00:00Z')])
  })
})

describe('on a repository attached to a proxy', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('makes a deletion visible at once, without listing the repository again', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000'), metadataOf(VM, '20260811T093000')])
    const backupNg = createBackupNgWithProxiedRepository(repository)

    assert.deepEqual(idsOf(await backupNg.listVmBackupsNg([REMOTE_ID])), [
      idOf('20260811T090000'),
      idOf('20260811T093000'),
    ])

    await backupNg.deleteVmBackupsNg([idOf('20260811T093000')])

    // the deletion is replayed from the journal the proxy exposes, well before the end of the
    // refresh window
    assert.deepEqual(idsOf(await backupNg.listVmBackupsNg([REMOTE_ID])), [idOf('20260811T090000')])
    assert.equal(repository.nListings, 1)
  })

  it('lists a proxy which does not expose its journal again, instead of failing', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithProxiedRepository(repository, { journal: false })

    assert.deepEqual(idsOf(await backupNg.listVmBackupsNg([REMOTE_ID])), [idOf('20260811T090000')])
    assert.equal(repository.nListings, 1)

    await backupNg.deleteVmBackupsNg([idOf('20260811T090000')])

    // the journal cannot be read, so the repository is listed again rather than reported as failing
    assert.deepEqual(await backupNg.listVmBackupsNg([REMOTE_ID]), { [REMOTE_ID]: { [VM]: [] } })
    assert.equal(repository.nListings, 2)
  })

  it('reports a repository the proxy could not read as failing, and forgets it', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithProxiedRepository(repository, { failsToList: true })

    assert.deepEqual(await backupNg.listVmBackupsNg([REMOTE_ID]), { [REMOTE_ID]: null })
    assert.equal(backupNg._backupsListingRetry[REMOTE_ID].attempt, 1)
  })
})

describe('invalidateVmBackupsListing() on a cached repository', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  it('makes the next listing read the repository from scratch', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)

    await backupNg.listVmBackupsNg([REMOTE_ID])
    assert.equal(repository.nListings, 1)

    // as the `remotes` mixin does when the repository has been reconfigured
    backupNg.invalidateVmBackupsListing(REMOTE_ID)

    await backupNg.listVmBackupsNg([REMOTE_ID])
    assert.equal(repository.nListings, 2)
  })
})

describe('the backup-archive collection', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] })
  })

  afterEach(() => {
    mock.timers.reset()
  })

  // the collection the mixin registers once the core of the app has started, as `xo.mjs` receives it
  const registeredCollection = backupNg => {
    const { hooks } = backupNg._app
    let registered
    hooks.on('registerCollection', payload => {
      registered = payload
    })
    hooks.emit('core started')
    return registered
  }

  // records what the mixin announces, in order, by the id of the one archive each event carries
  const recordEvents = backupNg => {
    const { collection } = registeredCollection(backupNg)
    const events = []
    for (const name of ['add', 'update', 'remove']) {
      collection.on(name, ([item]) => events.push({ event: name, id: name === 'remove' ? item : item.id }))
    }
    return events
  }

  it('is registered with the app as backup-archive', () => {
    const backupNg = createBackupNgWithRepository(new Repository([]))

    assert.equal(registeredCollection(backupNg).type, 'backup-archive')
  })

  it('announces each change once after the app has stopped and started again', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const { hooks } = backupNg._app
    const events = []
    // attaches the listeners as `xo.mjs` does each time the core starts: a restart must not attach a second set
    hooks.on('registerCollection', ({ collection }) => {
      collection.on('add', ([item]) => events.push(item.id))
    })

    hooks.emit('core started')
    hooks.emit('start')
    hooks.emit('stop')
    hooks.emit('core started')

    await backupNg.listVmBackupsNg([REMOTE_ID])

    assert.deepEqual(events, [idOf('20260811T090000')])
  })

  it('announces the archives a listing discovered', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const events = recordEvents(backupNg)

    await backupNg.listVmBackupsNg([REMOTE_ID])

    assert.deepEqual(events, [{ event: 'add', id: idOf('20260811T090000') }])
  })

  it('announces a backup deleted through the mixin, without waiting for a listing', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000'), metadataOf(VM, '20260811T093000')])
    const backupNg = createBackupNgWithRepository(repository)

    await backupNg.listVmBackupsNg([REMOTE_ID])
    const events = recordEvents(backupNg)

    await backupNg.deleteVmBackupsNg([idOf('20260811T093000')])
    await tick(0)

    assert.deepEqual(events, [{ event: 'remove', id: idOf('20260811T093000') }])
    assert.equal(repository.nListings, 1)
  })

  it('does not read a repository whose archives are not in the collection after a deletion', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000'), metadataOf(VM, '20260811T093000')])
    const backupNg = createBackupNgWithRepository(repository)
    const events = recordEvents(backupNg)

    await backupNg.deleteVmBackupsNg([idOf('20260811T093000')])
    await tick(0)

    assert.equal(repository.nListings, 0)
    assert.deepEqual(events, [])
  })

  it('announces the backup of a VM once it is exported, before the end of the job', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    let eventsWhenExported
    const backupNg = createBackupNgWithProxiedRepository(repository, {
      // a single VM exported to a single repository
      async *backupLogs() {
        yield { type: 'start', id: 'run', timestamp: 0, properties: { name: 'backup run' } }
        yield {
          type: 'start',
          id: 'export',
          parentId: 'run',
          timestamp: 0,
          properties: { id: REMOTE_ID, name: 'export', type: 'remote' },
        }
        repository.add(metadataOf(VM, '20260811T100000'))
        yield { type: 'end', id: 'export', timestamp: 0, status: 'success' }

        await tick(0)
        eventsWhenExported = events.slice()

        yield { type: 'end', id: 'run', timestamp: 0, status: 'success' }
      },
    })
    const { hooks, jobExecutors } = backupNg._app

    await backupNg.listVmBackupsNg([REMOTE_ID])
    const events = recordEvents(backupNg)
    hooks.emit('start')

    await jobExecutors.mirrorBackup({
      job: { id: 'job', name: 'job', proxy: PROXY_ID, remotes: { id: REMOTE_ID }, settings: { schedule: {} } },
      jobData: {},
      jobUpdateFct: async () => {},
      schedule: { id: 'schedule' },
    })

    assert.deepEqual(eventsWhenExported, [{ event: 'add', id: idOf('20260811T100000') }])
    assert.equal(repository.nListings, 1)

    hooks.emit('stop')
  })

  it('reads the repositories of the collection on a timer, for the changes made by other processes', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const { hooks } = backupNg._app

    await backupNg.listVmBackupsNg([REMOTE_ID])
    const events = recordEvents(backupNg)
    hooks.emit('start')

    // e.g. by another XO sharing the repository
    repository.add(metadataOf(VM, '20260811T100000'))
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)

    assert.deepEqual(events, [{ event: 'add', id: idOf('20260811T100000') }])
    assert.equal(repository.nListings, 1)

    hooks.emit('stop')
    repository.add(metadataOf(VM, '20260811T110000'))
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(events.length, 1)
  })

  it('lists the repositories of the collection whose journal cannot be read on a slower timer', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithProxiedRepository(repository, { journal: false })
    const { hooks } = backupNg._app

    await backupNg.listVmBackupsNg([REMOTE_ID])
    const events = recordEvents(backupNg)
    hooks.emit('start')

    // the first tick finds out that the journal cannot be read, by listing the repository instead
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(repository.nListings, 2)

    repository.add(metadataOf(VM, '20260811T100000'))
    await tick(VM_BACKUP_ARCHIVES_FULL_POLL_INTERVAL - 2 * VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(repository.nListings, 2)
    assert.deepEqual(events, [])

    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(repository.nListings, 3)
    assert.deepEqual(events, [{ event: 'add', id: idOf('20260811T100000') }])

    hooks.emit('stop')
  })

  // the mixin with three repositories in the collection, whose reads by the timers are recorded in
  // `started` and only settle when their function in `pending` is called
  const createBackupNgWithHeldReads = async () => {
    const backupNg = createBackupNgWithRepository(new Repository([metadataOf(VM, '20260811T090000')]))
    backupNg._app.getRemoteWithCredentials = async id => ({ id, url: 'file:///media/backup' })
    await backupNg.listVmBackupsNg(['a', 'b', 'c'])

    const started = []
    const pending = []
    backupNg._listVmBackupsWithBackoff = remoteId => {
      started.push(remoteId)
      return new Promise(resolve => pending.push(resolve))
    }
    return { backupNg, pending, started }
  }

  it('reads the repositories two at a time, and skips the ticks which come before they are done', async () => {
    const { backupNg, pending, started } = await createBackupNgWithHeldReads()
    const { hooks } = backupNg._app
    hooks.emit('start')

    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(started.length, 2)

    // the next tick does not add its reads to those still running
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(started.length, 2)

    // the third one starts as soon as one of the first two is done
    pending.shift()()
    await tick(0)
    assert.equal(started.length, 3)

    pending.splice(0).forEach(settle => settle())
    await tick(0)
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.equal(started.length, 5)

    hooks.emit('stop')
  })

  it('does not read a repository forgotten while it was waiting for its turn', async () => {
    const { backupNg, pending, started } = await createBackupNgWithHeldReads()
    const { hooks } = backupNg._app
    hooks.emit('start')
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)

    // as the `remotes` mixin does when the backup repository is removed or disabled: reading it would
    // put its archives back in the collection
    const [waiting] = ['a', 'b', 'c'].filter(id => !started.includes(id))
    backupNg.forgetVmBackupRepository(waiting)
    pending.splice(0).forEach(settle => settle())
    await tick(0)

    assert.equal(started.length, 2)

    hooks.emit('stop')
  })

  it('does not read the repositories still waiting for their turn once the app has stopped', async () => {
    const { backupNg, pending, started } = await createBackupNgWithHeldReads()
    const { hooks } = backupNg._app
    hooks.emit('start')
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)

    hooks.emit('stop')
    pending.splice(0).forEach(settle => settle())
    await tick(0)

    assert.equal(started.length, 2)
  })

  it('lists every enabled repository once the app has started', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const { _app: app } = backupNg
    app.getAllRemotes = async () => [
      { id: 'a-disabled-remote-id', enabled: false },
      { id: REMOTE_ID, enabled: true },
    ]
    const listed = []
    const { getRemoteWithCredentials } = app
    app.getRemoteWithCredentials = id => {
      listed.push(id)
      return getRemoteWithCredentials(id)
    }
    const events = recordEvents(backupNg)

    app.hooks.emit('start')
    app.hooks.emit('started')
    await tick(0)

    // once by the listing, once by the journal purge
    assert.deepEqual(listed, [REMOTE_ID, REMOTE_ID])
    assert.deepEqual(events, [{ event: 'add', id: idOf('20260811T090000') }])
    assert.equal(repository.nListings, 1)

    // and from then on, the timer reads it
    repository.add(metadataOf(VM, '20260811T100000'))
    await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    assert.deepEqual(events.slice(1), [{ event: 'add', id: idOf('20260811T100000') }])
    assert.equal(repository.nListings, 1)

    app.hooks.emit('stop')
  })

  it('does not list the repositories once the app has stopped', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const { hooks } = backupNg._app
    backupNg._app.getAllRemotes = async () => [{ id: REMOTE_ID, enabled: true }]

    hooks.emit('start')
    hooks.emit('started')
    hooks.emit('stop')
    await tick(0)

    assert.equal(repository.nListings, 0)
  })

  it('keeps the retry delay of a repository the timer fails to read', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)
    const { hooks } = backupNg._app

    await backupNg.listVmBackupsNg([REMOTE_ID])
    hooks.emit('start')

    repository.failWith = new Error('unreachable')
    for (let i = 0; i < 3; ++i) {
      await tick(VM_BACKUP_ARCHIVES_POLL_INTERVAL)
    }

    // each tick fails again once the retry delay of the previous failure is over: a timer which reset
    // the retry state would count a first failure each time
    assert.equal(backupNg._backupsListingRetry[REMOTE_ID].attempt, 3)

    hooks.emit('stop')
  })

  it('announces the removal of every archive of a repository which is gone', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000'), metadataOf(VM, '20260811T093000')])
    const backupNg = createBackupNgWithRepository(repository)

    await backupNg.listVmBackupsNg([REMOTE_ID])
    const events = recordEvents(backupNg)

    // as the `remotes` mixin does when the backup repository is removed or disabled
    backupNg.forgetVmBackupRepository(REMOTE_ID)

    assert.deepEqual(events, [
      { event: 'remove', id: idOf('20260811T090000') },
      { event: 'remove', id: idOf('20260811T093000') },
    ])
  })

  it('announces nothing when a repository is merely invalidated and read again', async () => {
    const repository = new Repository([metadataOf(VM, '20260811T090000')])
    const backupNg = createBackupNgWithRepository(repository)

    await backupNg.listVmBackupsNg([REMOTE_ID])
    const events = recordEvents(backupNg)

    // as `_forceRefresh` does
    backupNg.invalidateVmBackupsListing(REMOTE_ID)
    await backupNg.listVmBackupsNg([REMOTE_ID])

    assert.equal(repository.nListings, 2)
    assert.deepEqual(events, [])
  })
})

describe('the backup executor in the main thread (backups.disableWorkers)', () => {
  it('aborts the run when the job run is cancelled, as job.cancel does', async () => {
    const logs = []
    const app = {
      config: { get: key => (key === 'backups' ? { disableWorkers: true } : {}), getDuration },
      // the repository only answers once the backup is aborted: the run ends only if the cancellation reaches it
      getRemoteWithCredentials: () =>
        new Promise((resolve, reject) => {
          const signal = Task.abortSignal
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        }),
      hooks: new EventEmitter(),
      jobExecutors: {},
      registerJobExecutor(type, executor) {
        this.jobExecutors[type] = executor
      },
      tasks: {
        createExternalProgressHandler: ({ onRootTaskStart, onTaskUpdate }) =>
          makeOnProgress({
            onRootTaskStart(log, event) {
              logs.push(log)
              onRootTaskStart?.(log, event)
            },
            onTaskUpdate,
          }),
      },
    }
    const backupNg = new BackupNg(app)
    backupNg._checkAuthorizations = async () => {}
    app.hooks.emit('start')

    // the signal `jobs.executeJobRun()` gives to the executor, aborted by `jobs.cancelJobRun()`
    const controller = new AbortController()
    const pRun = app.jobExecutors.backup({
      job: {
        id: 'job',
        mode: 'full',
        name: 'job',
        remotes: { id: REMOTE_ID },
        settings: { '': {}, schedule: {} },
        srs: { id: { __or: [] } },
        type: 'backup',
        vms: { id: VM },
      },
      jobData: {},
      jobUpdateFct: async () => {},
      logger: {},
      runJobId: 'run',
      schedule: { id: 'schedule' },
      signal: controller.signal,
    })
    await new Promise(resolve => setImmediate(resolve))
    controller.abort()

    await assert.rejects(pRun, { name: 'AbortError' })
    assert.equal(logs[0].status, 'interrupted')
    assert.equal(logs[0].result.name, 'AbortError')

    app.hooks.emit('stop')
  })
})

describe('estimateVmBackupRestoreSize()', () => {
  const SR_ID = 'an-sr-id'
  const METADATA_FILENAME = filenameOf(VM, '20260811T090000')
  const ARCHIVE_ID = `${REMOTE_ID}/${METADATA_FILENAME}`
  const SETTINGS = { mapVdisSrs: {}, useDifferentialRestore: true }

  // `callProxyMethod` is only set for a repository attached to a proxy
  const createBackupNgForEstimate = ({ callProxyMethod } = {}) => {
    const proxy = callProxyMethod === undefined ? undefined : PROXY_ID
    const app = {
      callProxyMethod,
      config: { getDuration },
      // a full backup: its estimate is read from its metadata alone
      getBackupsRemoteAdapter: () =>
        new Disposable(() => {}, {
          readVmBackupMetadata: async filename => {
            assert.equal(filename, METADATA_FILENAME)
            return { mode: 'full', size: 42 }
          },
        }),
      getRemoteWithCredentials: async id => {
        assert.equal(id, REMOTE_ID)
        return { id: REMOTE_ID, options: 'some-options', proxy, url: 'file:///media/backup' }
      },
      getXapi: id => {
        assert.equal(id, SR_ID)
        return { getObject: () => ({ $id: SR_ID, uuid: 'sr-uuid' }) }
      },
      getXenServerIdByObject: () => 'a-server-id',
      getXenServerWithCredentials: async () => ({
        allowUnauthorized: true,
        host: 'pool.example.org',
        password: 'a-password',
        username: 'a-user',
      }),
      hooks: new EventEmitter(),
      registerJobExecutor() {},
    }
    return new BackupNg(app)
  }

  it('estimates in xo-server for a repository without a proxy', async () => {
    const backupNg = createBackupNgForEstimate()

    assert.deepEqual(await backupNg.estimateVmBackupRestoreSize(ARCHIVE_ID, SR_ID), { size: 42, disks: {} })
  })

  it('asks the proxy of the repository, with the parameters of a restore', async () => {
    const calls = []
    const backupNg = createBackupNgForEstimate({
      callProxyMethod: async (proxyId, method, params) => {
        calls.push({ proxyId, method, params })
        return { size: 7, disks: {} }
      },
    })

    assert.deepEqual(await backupNg.estimateVmBackupRestoreSize(ARCHIVE_ID, SR_ID, SETTINGS), { size: 7, disks: {} })
    assert.deepEqual(calls, [
      {
        proxyId: PROXY_ID,
        method: 'backup.estimateVmBackupRestoreSize',
        params: {
          backupId: METADATA_FILENAME,
          remote: { url: 'file:///media/backup', options: 'some-options' },
          settings: SETTINGS,
          srUuid: 'sr-uuid',
          xapi: {
            allowUnauthorized: true,
            credentials: { username: 'a-user', password: 'a-password' },
            url: 'pool.example.org',
          },
        },
      },
    ])
  })

  it('asks to upgrade a proxy which does not know the method', async () => {
    const backupNg = createBackupNgForEstimate({
      callProxyMethod: async (_, method) => {
        throw { code: -32601, message: `method not found: ${method}`, data: method } // eslint-disable-line no-throw-literal
      },
    })

    await assert.rejects(backupNg.estimateVmBackupRestoreSize(ARCHIVE_ID, SR_ID), {
      message: `the proxy ${PROXY_ID} is too old to estimate the size of a restore, upgrade it`,
    })
  })

  it('forwards any other error of the proxy as is', async () => {
    const error = new Error('the backup repository is unreachable')
    const backupNg = createBackupNgForEstimate({
      callProxyMethod: async () => {
        throw error
      },
    })

    await assert.rejects(backupNg.estimateVmBackupRestoreSize(ARCHIVE_ID, SR_ID), error)
  })
})
