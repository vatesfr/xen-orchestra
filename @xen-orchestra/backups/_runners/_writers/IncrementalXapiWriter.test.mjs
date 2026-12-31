import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { RESOURCE_SET_KEY } from '@vates/types'
import { Task } from '@vates/task'
import { Constants } from 'vhd-lib'
import { createFooter, createHeader } from 'vhd-lib/_createFooterHeader.js'
import computeGeometryForSize from 'vhd-lib/_computeGeometryForSize.js'

import { IncrementalXapiWriter, ReplicaDiskStateError } from './IncrementalXapiWriter.mjs'
import { CONTENT_KEY } from '../../_otherConfig.mjs'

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

const retentionTaskOf = events => events.find(_ => _.type === 'start' && _.properties?.name === 'destination retention')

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

describe('IncrementalXapiWriter#_enableCbtOnTarget()', () => {
  // `_transfer()` calls it on the replicated VM right before the target snapshot
  const makeWriter = (diskErrors = []) => {
    const calls = []
    const warnings = []
    const vmTask = new Task({
      onProgress(event) {
        if (event.type === 'warning') {
          warnings.push(event)
        }
      },
    })
    const writer = new IncrementalXapiWriter({
      config: {},
      job: { id: 'job' },
      schedule: { id: 'schedule' },
      settings: {},
      sr: {
        name_label: 'sr',
        uuid: 'sr',
        $xapi: {
          // VM_enableCbt() tries every disk, then throws the failures aggregated
          VM_enableCbt: async vmRef => {
            calls.push(vmRef)
            if (diskErrors.length !== 0) {
              throw Object.assign(new Error('aggregated'), { errors: diskErrors })
            }
          },
        },
      },
      vmUuid: 'vm',
    })
    return { calls, warnings, vmTask, writer }
  }

  it('enables CBT on the replicated VM', async () => {
    const { calls, warnings, vmTask, writer } = makeWriter()

    await vmTask.run(() => writer._enableCbtOnTarget('target-vm-ref'))

    assert.deepEqual(calls, ['target-vm-ref'])
    assert.deepEqual(warnings, [])
  })

  it('does not warn for a disk on an SR which does not support CBT', async () => {
    const error = Object.assign(new Error('SR_OPERATION_NOT_SUPPORTED(OpaqueRef:sr)'), {
      code: 'SR_OPERATION_NOT_SUPPORTED',
    })
    const { warnings, vmTask, writer } = makeWriter([error])

    await vmTask.run(() => writer._enableCbtOnTarget('target-vm-ref'))

    assert.deepEqual(warnings, [], 'an SR without CBT is expected, the user cannot fix it')
  })

  it('warns on any other error and does not throw', async () => {
    const notSupported = Object.assign(new Error('SR_OPERATION_NOT_SUPPORTED(OpaqueRef:sr)'), {
      code: 'SR_OPERATION_NOT_SUPPORTED',
    })
    const error = Object.assign(new Error('VDI_INCOMPATIBLE_TYPE(OpaqueRef:vdi, suspend)'), {
      code: 'VDI_INCOMPATIBLE_TYPE',
    })
    const { warnings, vmTask, writer } = makeWriter([notSupported, error])

    await vmTask.run(() => writer._enableCbtOnTarget('target-vm-ref'))

    assert.equal(warnings.length, 1)
    assert.equal(warnings[0].data.error, error)
    assert.equal(warnings[0].data.targetVmRef, 'target-vm-ref')
  })
})

// the VHD export of an empty dynamic disk: footer, header and an unused BAT
function createEmptyVhdStream() {
  const { BLOCK_UNUSED, DISK_TYPES, FOOTER_SIZE, HEADER_SIZE, SECTOR_SIZE } = Constants
  const size = 2 * 1024 * 1024
  const footer = createFooter(size, 0, computeGeometryForSize(size), FOOTER_SIZE, DISK_TYPES.DYNAMIC)
  const header = createHeader(1, FOOTER_SIZE + HEADER_SIZE)
  const bat = Buffer.alloc(SECTOR_SIZE)
  bat.writeUInt32BE(BLOCK_UNUSED, 0)
  return Readable.from([Buffer.concat([footer, header, bat])], { objectMode: false })
}

describe('IncrementalXapiWriter#checkBaseVdis()', () => {
  // the target SR holds one replica snapshot of a halted VM, so the diff with its active disk is computed
  function createWriter(xapi) {
    const targetVm = { $ref: 'OpaqueRef:vm', is_control_domain: false, power_state: 'Halted' }
    const activeVdi = { $ref: 'OpaqueRef:active', uuid: 'active', $VBDs: [{ $VM: targetVm }] }
    const snapshot = {
      $ref: 'OpaqueRef:snapshot',
      uuid: 'snapshot',
      managed: true,
      is_a_snapshot: true,
      $snapshot_of: activeVdi,
      other_config: { [CONTENT_KEY]: 'content-key' },
    }
    Object.assign(xapi, { getObject: () => activeVdi, VDI_disconnectFromControlDomain: async () => {} })
    return new IncrementalXapiWriter({
      config: {},
      job: { id: 'job' },
      schedule: { id: 'schedule' },
      settings: { preferNbd: false },
      sr: { name_label: 'sr', uuid: 'sr', $xapi: xapi, $VDIs: [snapshot] },
      vmUuid: 'vm',
    })
  }

  function assertReplicaDiskStateError(error, causeMessage) {
    assert.ok(error instanceof ReplicaDiskStateError)
    assert.equal(error.message, `can't check target replica disk state: ${causeMessage}`)
    assert.equal(error.vdi, 'active')
    assert.equal(error.cause.message, causeMessage)
    return true
  }

  it('fails the writer when the diff with the replica disk cannot be computed', async () => {
    const xapiError = new Error('VDI chain is broken')
    const writer = createWriter({
      // XapiDiskSource#init() reads the VDI before exporting it
      getField: async () => {
        throw xapiError
      },
    })

    await assert.rejects(
      writer.checkBaseVdis(new Map([['base', 'source']]), new Map([['base', 'content-key']])),
      error => {
        assert.equal(error.cause, xapiError)
        return assertReplicaDiskStateError(error, xapiError.message)
      }
    )
  })

  it('fails the writer when the diff export falls back to a full', async () => {
    const fields = { sm_config: { 'image-format': 'vhd' } }
    const writer = createWriter({
      getField: async (type, ref, field) => fields[field],
      // the delta can't be exported, XapiDiskSource then exports a full
      VDI_exportContent: async (ref, { baseRef }) => {
        if (baseRef !== undefined) {
          throw new Error('VDI chain is broken')
        }
        return createEmptyVhdStream()
      },
    })

    await assert.rejects(
      writer.checkBaseVdis(new Map([['base', 'source']]), new Map([['base', 'content-key']])),
      error => assertReplicaDiskStateError(error, 'the export of the replica disk fell back to a full')
    )
  })
})

describe('IncrementalXapiWriter#_transfer() and resource sets', () => {
  // returns the `other_config` the replicated VM is created with
  async function replicate(settings) {
    let created
    const writer = new IncrementalXapiWriter({
      config: {},
      job: { id: 'job' },
      schedule: { id: 'schedule' },
      settings,
      sr: {
        name_label: 'sr',
        uuid: 'sr',
        $xapi: {
          VM_create: async record => {
            created = record
            throw new Error('stop after the creation')
          },
        },
      },
      vmUuid: 'vm',
    })
    const vm = { uuid: 'vm', name_label: 'vm', other_config: { [RESOURCE_SET_KEY]: '"set-id"', foo: 'bar' }, tags: [] }
    const deltaExport = { disks: {}, vbds: {}, vdis: {}, version: '1.1.0', vifs: {}, vm, vtpms: [] }

    await assert.rejects(writer._transfer({ timestamp: 0, deltaExport, vm }), { message: 'stop after the creation' })
    assert.equal(created.other_config.foo, 'bar')
    return created.other_config
  }

  it('does not put the replica in the resource set of the source', async () => {
    assert.equal(RESOURCE_SET_KEY in (await replicate({})), false)
  })

  it('keeps the resource set for a warm migration', async () => {
    assert.equal((await replicate({ _warmMigration: true }))[RESOURCE_SET_KEY], '"set-id"')
  })
})
