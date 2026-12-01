import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Task } from '@vates/task'

import { IncrementalXapiWriter } from './IncrementalXapiWriter.mjs'

// a writer whose retention is recorded instead of destroying the old replicas
function createWriter({ healthCheckSr } = {}) {
  const calls = { deleteOldEntries: 0, deleteOrphanVdis: 0 }
  const writer = new IncrementalXapiWriter({
    config: {},
    healthCheckSr,
    job: { id: 'job' },
    schedule: { id: 'schedule' },
    settings: {},
    sr: { name_label: 'sr', uuid: 'sr' },
    vmUuid: 'vm',
  })

  // what `prepare()` wraps in its "export" task
  writer._prepare = async () => {}
  writer.transfer = async () => {}
  writer._deleteOldEntries = async () => {
    ++calls.deleteOldEntries
  }
  writer._deleteOrphanVdis = async () => {
    ++calls.deleteOrphanVdis
  }

  return { calls, writer }
}

// the steps of a VM backup for this writer, in the order `IncrementalXapi#_copy()` calls them
async function runSteps(writer, { afterTransfer = () => {} } = {}) {
  const events = []
  const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress: event => events.push(event) })
  let cleanupError

  await vmTask
    .run(async () => {
      await writer.prepare({ isFull: true })
      await writer.transfer()
      afterTransfer(vmTask)
      await writer.cleanup().catch(error => {
        cleanupError = error
      })
    })
    .catch(() => {})

  return { cleanupError, events }
}

const retentionTaskOf = events => events.find(_ => _.type === 'start' && _.properties?.name === 'retention')

for (const [label, healthCheckSr] of [
  ['without health check', undefined],
  ['with health check', { uuid: 'health-check-sr' }],
]) {
  describe(`IncrementalXapiWriter#cleanup() and abort, ${label}`, () => {
    it('applies the retention in the export task when the backup is not aborted', async () => {
      const { calls, writer } = createWriter({ healthCheckSr })

      const { cleanupError, events } = await runSteps(writer)

      assert.equal(cleanupError, undefined)
      assert.deepEqual(calls, { deleteOldEntries: 1, deleteOrphanVdis: 1 })
      assert.equal(retentionTaskOf(events), undefined, 'no retention subtask')
    })

    it('still applies the retention when the abort arrives after the transfer, in a retention subtask', async () => {
      const { calls, writer } = createWriter({ healthCheckSr })

      const { cleanupError, events } = await runSteps(writer, { afterTransfer: vmTask => vmTask.abort() })

      assert.equal(cleanupError, undefined)
      assert.deepEqual(calls, { deleteOldEntries: 1, deleteOrphanVdis: 1 })
      const retentionStart = retentionTaskOf(events)
      assert.notEqual(retentionStart, undefined)
      const retentionEnd = events.find(_ => _.type === 'end' && _.id === retentionStart.id)
      assert.equal(retentionEnd.status, 'success')
    })
  })
}
