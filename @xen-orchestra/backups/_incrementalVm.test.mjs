import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { importIncrementalVm } from './_incrementalVm.mjs'

// minimal XAPI which, like the real one, rejects a vCPU write breaking VCPUs_at_startup <= VCPUs_max
function makeXapi(targetVm) {
  const xapi = {
    objects: { all: {} },
    call: async () => {},
    callAsync: async () => {},
    getField: async () => [],
    getObject: () => undefined,
    getRecord: async () => targetVm,
    getObjectByRef: () => targetVm,
    async setField(type, ref, field, value) {
      const next = { ...targetVm, [field]: value }
      if (Number(next.VCPUs_at_startup) > Number(next.VCPUs_max)) {
        throw new Error('INVALID_VALUE(VCPU values must satisfy: 0 < VCPUs_at_startup ≤ VCPUs_max)')
      }
      targetVm[field] = value
    },
    async setFields(type, ref, fields) {
      await Promise.all(
        Object.entries(fields)
          .filter(([, value]) => value !== undefined)
          .map(([field, value]) => xapi.setField(type, ref, field, value))
      )
    },
  }
  return xapi
}

async function updateVcpus(from, to) {
  const targetVm = {
    $ref: 'OpaqueRef:target',
    VCPUs_at_startup: from[0],
    VCPUs_max: from[1],
    update_blocked_operations: async () => {},
  }
  await importIncrementalVm(
    {
      version: '1.0.0',
      vm: { VCPUs_at_startup: to[0], VCPUs_max: to[1] },
      vbds: {},
      vdis: {},
      vifs: {},
      vtpms: [],
      disks: {},
    },
    { $xapi: makeXapi(targetVm) },
    { targetRef: targetVm.$ref }
  )
  return [targetVm.VCPUs_at_startup, targetVm.VCPUs_max]
}

describe('importIncrementalVm() updating an existing VM', () => {
  it('raises VCPUs_at_startup above the previous VCPUs_max', async () => {
    assert.deepEqual(await updateVcpus([1, 1], [2, 2]), [2, 2])
  })

  it('lowers VCPUs_max below the previous VCPUs_at_startup', async () => {
    assert.deepEqual(await updateVcpus([4, 4], [2, 2]), [2, 2])
  })

  // XAPI int64 values may be strings, which do not order like numbers
  it('raises string values from 8 to 16', async () => {
    assert.deepEqual(await updateVcpus(['8', '8'], ['16', '16']), ['16', '16'])
  })

  it('lowers string values from 10 to 8', async () => {
    assert.deepEqual(await updateVcpus(['10', '10'], ['8', '8']), ['8', '8'])
  })
})
