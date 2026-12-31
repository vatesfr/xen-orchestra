import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { noSuchObject } from 'xo-common/api-errors.js'

import { attachDisk } from './vm.mjs'

describe('vm.attachDisk', function () {
  it('falls back to the normal check if the resource set of the VM does not exist', async function () {
    const resourceSet = 'deleted-resource-set'
    const vbds = []
    const app = {
      apiContext: { user: { id: 'user-1' } },
      async checkResourceSetConstraints(id) {
        throw noSuchObject(id, 'resourceSet')
      },
      async allocateLimitsInResourceSet(limits, id) {
        throw noSuchObject(id, 'resourceSet')
      },
      getXapi: () => ({ VBD_create: async params => vbds.push(params) }),
    }
    const vm = { _xapiRef: 'vm-ref', resourceSet }
    const vdi = { _xapiRef: 'vdi-ref', $SR: 'sr-1', size: 1024 }

    await attachDisk.call(app, { vm, vdi })

    assert.equal(vbds.length, 1)
    assert.equal(vbds[0].VDI, 'vdi-ref')
    assert.equal(vbds[0].VM, 'vm-ref')
  })

  it('rethrows other resource set errors', async function () {
    const error = new Error('constraints not met')
    const app = {
      apiContext: { user: { id: 'user-1' } },
      async checkResourceSetConstraints() {
        throw error
      },
      getXapi: () => assert.fail('should not create the VBD'),
    }

    await assert.rejects(attachDisk.call(app, { vm: { resourceSet: 'rs-1' }, vdi: { $SR: 'sr-1', size: 1024 } }), error)
  })
})
