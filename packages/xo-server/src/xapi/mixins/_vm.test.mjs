import assert from 'assert/strict'
import test from 'node:test'

import vmMethods from './vm.mjs'

const { describe, it } = test

// Fake XAPI modelling only what `createVm` needs, with a template which has a single disk, on userdevice 0
function createXapi() {
  const calls = { created: [], moved: [], properties: [] }
  const vm = {
    $ref: 'OpaqueRef:vm',
    $type: 'VM',
    $xapi: { call: async () => {} },
    uuid: 'vm-uuid',
    $VBDs: [{ userdevice: '0', VDI: 'OpaqueRef:template-vdi', bootable: true }],
    $VIFs: [],
    HVM_boot_params: {},
    domain_type: 'hvm',
    other_config: {},
  }
  const objects = {
    template: { $ref: 'OpaqueRef:template', uuid: 'template', bios_strings: { vendor: 'xen' } },
    'OpaqueRef:template-vdi': { $id: 'template-vdi', $ref: 'OpaqueRef:template-vdi' },
  }
  const xapi = {
    __proto__: vmMethods,

    _cloneVm: async () => vm.$ref,
    _editVm: async () => {},
    _getOrWaitObject: async ref => (ref === vm.$ref ? vm : vm.$VBDs[0]),
    _setObjectProperties: async (_, properties) => calls.properties.push(properties),
    barrier: async () => vm,
    call: async () => {},
    callAsync: async () => {},
    getField: async () => ['OpaqueRef:vbd'],
    getObject: (id, type) => (type === 'SR' ? { $ref: `OpaqueRef:${id}` } : objects[id]),
    moveVdi: async (vdiId, srId) => {
      calls.moved.push([vdiId, srId])
      return { $id: vdiId }
    },
    VBD_create: async () => {},
    VDI_create: async ({ SR }) => {
      calls.created.push(SR)
      return 'OpaqueRef:new-vdi'
    },
  }
  return { calls, xapi }
}

describe('createVm() SR of the disks', () => {
  for (const [label, sr] of [
    ['srId', { srId: 'sr-1' }],
    ['the deprecated sr', { sr: 'sr-1' }],
    ['srId over sr', { srId: 'sr-1', sr: 'sr-2' }],
  ]) {
    it(`creates a new disk on ${label}`, async () => {
      const { calls, xapi } = createXapi()
      await xapi.createVm('template', { name_label: 'vm', vdis: [{ name_label: 'disk', size: 1, ...sr }] })
      assert.deepEqual(calls, { created: ['OpaqueRef:sr-1'], moved: [], properties: [] })
    })

    it(`moves a disk of the template to ${label}`, async () => {
      const { calls, xapi } = createXapi()
      await xapi.createVm('template', { name_label: 'vm', vdis: [{ userdevice: '0', name_label: 'disk', ...sr }] })
      // the SR must not be sent to XAPI as a property of the VDI
      assert.deepEqual(calls, { created: [], moved: [['template-vdi', 'sr-1']], properties: [{ name_label: 'disk' }] })
    })
  }

  it('does not move a disk of the template without SR', async () => {
    const { calls, xapi } = createXapi()
    await xapi.createVm('template', { name_label: 'vm', vdis: [{ userdevice: '0', name_label: 'disk' }] })
    assert.deepEqual(calls.moved, [])
  })
})
