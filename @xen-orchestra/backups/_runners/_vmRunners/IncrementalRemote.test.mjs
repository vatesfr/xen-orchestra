import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Task } from '@vates/task'

import { IncrementalRemote } from './IncrementalRemote.mjs'

const makeAdapter = () => ({
  listVmBackups: async () => [],
  _handler: { getInfo: async () => ({ available: 0 }), _remote: { id: 'remote-id' } },
})

const makeRunner = ({ distributeBackups = false, schedule } = {}) => {
  const remoteId = 'remote-id'
  return new IncrementalRemote({
    config: {},
    job: { id: 'job-id', mode: 'delta', remotes: { id: remoteId }, settings: {}, filter: undefined },
    healthCheckSr: undefined,
    remoteAdapters: { [remoteId]: makeAdapter() },
    schedule,
    settings: { distributeBackups, exportRetention: 1, deleteFirst: false, skipDeleteOldEntries: false },
    sourceRemoteAdapter: {},
    throttleGenerator: {},
    throttleStream: {},
    vmUuid: 'vm-uuid',
  })
}

describe('IncrementalRemote prepare()', () => {
  it('prepare() with IncrementalRemoteWriter (distributeBackups: false)', async () => {
    const schedule = { id: 'schedule-id' }
    const runner = makeRunner({ distributeBackups: false, schedule })
    for (const writer of runner._writers) {
      await writer.prepare({ isFull: false })
      assert.equal(writer._schedule, schedule)
    }
  })

  it('prepare() AggregatedIncrementalRemoteWriter (distributeBackups: true)', async () => {
    const schedule = { id: 'schedule-id' }
    const runner = makeRunner({ distributeBackups: true, schedule })
    const [aggWriter] = runner._writers
    await aggWriter.setupWriters()
    await aggWriter.prepare({ isFull: false })
    assert.equal(aggWriter.props.schedule, schedule)
  })
})

describe('IncrementalRemote#_run() after an abort', () => {
  it('does not open the disks of the next backup once aborted', async () => {
    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })
    let opened = 0
    // a real instance: `_run()` uses a private method
    const runner = Object.assign(makeRunner({ schedule: { id: 'schedule-id' } }), {
      _computeTransferList: async () => [
        { mode: 'delta', timestamp: 0, vm: {}, vmSnapshot: {} },
        { mode: 'delta', timestamp: 1, vm: {}, vmSnapshot: {} },
      ],
      _selectBaseVm: async () => {},
      _sourceRemoteAdapter: {
        getVhdDirectoryCompression: () => undefined,
        readIncrementalVmBackup: async () => {
          ++opened
          return { disks: {}, vbds: {}, vdis: {}, vifs: {}, vm: {}, vtpms: {} }
        },
      },
      _writers: new Set([
        {
          getVhdDirectoryCompression: () => undefined,
          prepare: async () => {},
          transfer: async () => {},
          // the abort lands during the writer steps of the first backup
          cleanup: async () => {
            vmTask.abort()
          },
        },
      ]),
    })

    await assert.rejects(
      vmTask.run(() => runner._run()),
      { name: 'AbortError' }
    )
    assert.equal(opened, 1)
  })
})
