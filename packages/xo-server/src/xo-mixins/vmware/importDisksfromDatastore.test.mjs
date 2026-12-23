import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Task } from '@vates/task'

import { importDisksFromDatastore } from './importDisksfromDatastore.mjs'

describe('importDisksFromDatastore()', () => {
  it('does not start the disks when aborted while reading the change tracking', async () => {
    const task = new Task({ onProgress() {} })
    let nDisksStarted = 0
    const esxi = {
      async getChangeTracking(_vmId, { signal }) {
        task.abort()
        signal.throwIfAborted()
      },
      async getDataMap() {
        ++nDisksStarted
        throw new Error('the disk was started')
      },
    }
    const vm = { $xapi: { getRecords: async () => [] }, $getDisks: async () => [] }
    const chainsByNodes = { 'scsi0:0': [{ capacity: 1024, datastore: 'ds', diskPath: 'disk.vmdk' }] }

    await assert.rejects(
      task.run(() => importDisksFromDatastore({ chainsByNodes, esxi, sr: {}, vm, vmId: '1' })),
      { name: 'AbortError' }
    )
    assert.equal(nDisksStarted, 0)
  })
})
