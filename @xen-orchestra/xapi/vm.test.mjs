import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'

// vm.mjs cannot be imported alone (circular import with index.mjs)
import { Xapi } from './index.mjs'

function xapiError(code) {
  return Object.assign(new Error(code), { code })
}

describe('VM_enableCbt()', () => {
  // call it on a fake XAPI: `errors` maps a VDI ref to the error VDI.enable_cbt throws for it
  async function enable(errors = {}) {
    const enabled = []
    const xapi = {
      VM_getDisks: async () => ['vdi-1', 'vdi-2', 'vdi-3'],
      callAsync: async (method, vdiRef) => {
        assert.equal(method, 'VDI.enable_cbt')
        if (errors[vdiRef] !== undefined) {
          throw errors[vdiRef]
        }
        enabled.push(vdiRef)
      },
    }
    await Xapi.prototype.VM_enableCbt.call(xapi, 'vm-ref')
    return enabled
  }

  it('enables CBT on every disk', async () => {
    const enabled = await enable()
    assert.deepEqual(enabled.sort(), ['vdi-1', 'vdi-2', 'vdi-3'])
  })

  it('tries every disk and throws the failures once done', async () => {
    const notSupported = xapiError('SR_OPERATION_NOT_SUPPORTED')
    const enabled = []
    await assert.rejects(
      enable({ 'vdi-2': notSupported }).then(_ => enabled.push(..._)),
      error => {
        assert.deepEqual(error.errors, [notSupported])
        return true
      }
    )
  })
})

describe('VM_destroy()', () => {
  // call it on a fake XAPI, for a VM with a single disk which has 2 VBDs: the first one disappears before being read
  async function destroy(otherVmRef) {
    const destroyedVdis = []
    const xapi = {
      _vmDestroyRetryWhenInUse: { retries: 0 },
      callAsync: async () => {},
      getField: async (type, ref) => {
        if (type === 'VDI') {
          return ['vbd-gone', 'vbd-2']
        }
        if (type === 'VBD') {
          if (ref === 'vbd-gone') {
            throw xapiError('HANDLE_INVALID')
          }
          return otherVmRef
        }
        return ref === 'dom0-ref'
      },
      getRecord: async () => ({
        blocked_operations: {},
        other_config: {},
        power_state: 'Halted',
        set_is_a_template: async () => {},
        snapshots: [],
      }),
      VDI_destroy: async vdiRef => destroyedVdis.push(vdiRef),
      VM_getDisks: async () => ['vdi-ref'],
    }
    await Xapi.prototype.VM_destroy.call(xapi, 'vm-ref')
    return destroyedVdis
  }

  it('destroys a disk even if one of its VBDs disappears in the meantime', async () => {
    assert.deepEqual(await destroy('dom0-ref'), ['vdi-ref'])
  })

  it('still keeps a disk attached to another VM', async () => {
    assert.deepEqual(await destroy('other-vm-ref'), [])
  })
})
