import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { RESOURCE_SET_KEY } from '@vates/types'

import { FullXapiWriter } from './FullXapiWriter.mjs'

describe('FullXapiWriter#_run() and resource sets', () => {
  // returns the `other_config` of the replicated VM
  async function replicate(settings) {
    const otherConfig = { [RESOURCE_SET_KEY]: '"set-id"', foo: 'bar' }
    const writer = new FullXapiWriter({
      config: {},
      job: { id: 'job', name: 'job' },
      schedule: { id: 'schedule' },
      settings: { copyRetention: 1, ...settings },
      sr: {
        name_label: 'sr',
        uuid: 'sr',
        $ref: 'OpaqueRef:sr',
        $xapi: {
          getRecord: async () => ({ ha_restart_priority: '', update_blocked_operations: async () => {} }),
          objects: { indexes: { type: { VM: {} } } },
          setFieldEntries: async (type, ref, field, entries) => {
            assert.deepEqual([type, ref, field], ['VM', 'OpaqueRef:replica', 'other_config'])
            for (const [key, value] of Object.entries(entries)) {
              if (value === null) {
                delete otherConfig[key]
              } else {
                otherConfig[key] = value
              }
            }
          },
          VM_getDisks: async () => [],
          VM_import: async () => 'OpaqueRef:replica',
        },
      },
      vmUuid: 'vm',
    })

    await writer._run({ timestamp: 0, sizeContainer: { size: 0 }, stream: undefined, vm: { uuid: 'vm' } })
    assert.equal(otherConfig.foo, 'bar')
    return otherConfig
  }

  it('does not put the replica in the resource set of the source', async () => {
    assert.equal(RESOURCE_SET_KEY in (await replicate({})), false)
  })

  it('keeps the resource set for a warm migration', async () => {
    assert.equal((await replicate({ _warmMigration: true }))[RESOURCE_SET_KEY], '"set-id"')
  })
})
