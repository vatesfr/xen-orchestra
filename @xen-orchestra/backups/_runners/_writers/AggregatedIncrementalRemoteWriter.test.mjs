import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Task } from '@vates/task'

import { AggregatedIncrementalRemoteWriter } from './AggregatedIncrementalRemoteWriter.mjs'

function createWriter(settings = {}) {
  const writer = new AggregatedIncrementalRemoteWriter({ adapters: { remote: {} }, BackupWriter: class {}, settings })
  const calls = { deleteOldBackups: 0 }
  writer.deleteOldBackups = async () => {
    ++calls.deleteOldBackups
  }
  return { calls, writer }
}

describe('AggregatedIncrementalRemoteWriter#cleanup()', () => {
  it('deletes the old backups', async () => {
    const { calls, writer } = createWriter()

    await new Task({ onProgress() {} }).run(() => writer.cleanup())

    assert.equal(calls.deleteOldBackups, 1)
  })

  it('does not delete the old backups once the cleanup is skipped', async () => {
    const { calls, writer } = createWriter()
    // as the root task of a backup run: the cleanup subtasks created once the cleanup is skipped are skipped
    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })

    await vmTask.run(() => {
      vmTask.abort()
      vmTask.abortCleanup()
      return writer.cleanup()
    })

    assert.equal(calls.deleteOldBackups, 0)
  })
})
