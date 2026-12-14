import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { enableCbt } from './_enableCbt.mjs'

function xapiError(code) {
  return Object.assign(new Error(code), { code })
}

// VM_enableCbt() tries every disk, then throws the failures aggregated
function makeXapi(diskErrors) {
  return {
    VM_enableCbt: async () => {
      if (diskErrors !== undefined) {
        throw Object.assign(new Error('aggregated'), { errors: diskErrors })
      }
    },
  }
}

describe('enableCbt()', () => {
  it('reports nothing when CBT is enabled on every disk', async () => {
    const reported = []
    await enableCbt(makeXapi(), 'vm-ref', error => reported.push(error))
    assert.deepEqual(reported, [])
  })

  it('does not report a disk on an SR which does not support CBT', async () => {
    const reported = []
    await enableCbt(makeXapi([xapiError('SR_OPERATION_NOT_SUPPORTED')]), 'vm-ref', error => reported.push(error))
    assert.deepEqual(reported, [], 'an SR without CBT is expected, the user cannot fix it')
  })

  it('reports every other disk failure', async () => {
    const incompatible = xapiError('VDI_INCOMPATIBLE_TYPE')
    const reported = []
    await enableCbt(makeXapi([xapiError('SR_OPERATION_NOT_SUPPORTED'), incompatible]), 'vm-ref', error =>
      reported.push(error)
    )
    assert.deepEqual(reported, [incompatible])
  })

  it('reports a failure to list the disks instead of throwing', async () => {
    const unreachable = new Error('XAPI is unreachable')
    const reported = []
    await enableCbt(
      {
        VM_enableCbt: async () => {
          throw unreachable
        },
      },
      'vm-ref',
      error => reported.push(error)
    )
    assert.deepEqual(reported, [unreachable])
  })
})
