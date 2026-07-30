import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Readable } from 'node:stream'
import { Task } from '@vates/task'
import { invalidParameters } from 'xo-common/api-errors.js'

// vdi.mjs cannot be imported alone (circular import with index.mjs)
import { Xapi } from './index.mjs'

const VDI_REF = 'OpaqueRef:vdi'
const CURRENT_SIZE = 1024
const NEW_SIZE = 2048

function xapiError(code) {
  return Object.assign(new Error(code), { code })
}

// call VDI_resize on a fake XAPI: `results` maps a XAPI method to the error it
// must throw (no entry = success), resolve with the ordered list of called methods
async function resize(size, results = {}) {
  const calledMethods = []
  const xapi = {
    // XAPI may return int64 fields as strings
    getField: async () => String(CURRENT_SIZE),
    callAsync: async (method, vdiRef, requestedSize) => {
      assert.equal(vdiRef, VDI_REF)
      assert.equal(requestedSize, size)
      calledMethods.push(method)
      if (results[method] !== undefined) {
        throw results[method]
      }
    },
  }
  await Xapi.prototype.VDI_resize.call(xapi, VDI_REF, size)
  return calledMethods
}

test('VDI_destroy reports each VDI_IN_USE retry as a warning of the current task', async () => {
  const xapi = new Xapi({ url: 'https://user:password@localhost', vdiDestroyRetryWhenInUse: { delay: 0, tries: 2 } })
  let destroyCalls = 0
  xapi.callAsync = async () => {
    destroyCalls++
    throw xapiError('VDI_IN_USE')
  }
  // no VBD to disconnect from the control domain
  xapi.getField = async () => []

  const warnings = []
  const task = new Task({
    onProgress(event) {
      if (event.type === 'warning') {
        warnings.push({ message: event.message, data: event.data })
      }
    },
  })
  await assert.rejects(
    task.run(() => xapi.VDI_destroy(VDI_REF)),
    { code: 'VDI_IN_USE' }
  )

  assert.equal(destroyCalls, 2)
  assert.deepEqual(warnings, [{ message: 'VDI in use, retrying to destroy it', data: { vdiRef: VDI_REF, attempt: 1 } }])
})

test('VM_destroy disconnects the disks of the VM from the control domain before each VDI_IN_USE retry', async () => {
  const VM_REF = 'OpaqueRef:vm'
  const xapi = new Xapi({ url: 'https://user:password@localhost', vdiDestroyRetryWhenInUse: { delay: 0, tries: 2 } })
  xapi.getRecord = async () => ({
    blocked_operations: {},
    other_config: {},
    power_state: 'Halted',
    set_is_a_template: async () => {},
    snapshots: [],
    VBDs: [],
  })
  xapi.VM_getDisks = async () => []
  let destroyCalls = 0
  xapi.callAsync = async method => {
    assert.equal(method, 'VM.destroy')
    destroyCalls++
    throw xapiError('VDI_IN_USE')
  }
  const disconnectedVms = []
  xapi.VM_disconnectFromControlDomain = async vmRef => {
    disconnectedVms.push(vmRef)
  }

  const warnings = []
  const task = new Task({
    onProgress(event) {
      if (event.type === 'warning') {
        warnings.push({ message: event.message, data: event.data })
      }
    },
  })
  await assert.rejects(
    task.run(() => xapi.VM_destroy(VM_REF)),
    { code: 'VDI_IN_USE' }
  )

  assert.equal(destroyCalls, 2)
  assert.deepEqual(disconnectedVms, [VM_REF])
  assert.deepEqual(warnings, [
    { message: 'a VDI of the VM is in use, retrying to destroy the VM', data: { vmRef: VM_REF, attempt: 1 } },
  ])
})

test('refuses a size below the current one without calling XAPI', async () => {
  await assert.rejects(resize(CURRENT_SIZE - 1), error => invalidParameters.is(error))
})

test('uses VDI.resize when it succeeds', async () => {
  assert.deepEqual(await resize(NEW_SIZE), ['VDI.resize'])
})

test('rethrows VDI.resize errors other than VDI_IN_USE without trying online', async () => {
  const srFull = xapiError('SR_FULL')
  await assert.rejects(resize(NEW_SIZE, { 'VDI.resize': srFull }), error => error === srFull)
})

test('falls back to VDI.resize_online when the VDI is in use', async () => {
  const calledMethods = await resize(NEW_SIZE, { 'VDI.resize': xapiError('VDI_IN_USE') })
  assert.deepEqual(calledMethods, ['VDI.resize', 'VDI.resize_online'])
})

for (const code of ['MESSAGE_METHOD_UNKNOWN', 'MESSAGE_REMOVED', 'SR_OPERATION_NOT_SUPPORTED']) {
  test(`throws VDI_IN_USE when VDI.resize_online fails with ${code}`, async () => {
    const vdiInUse = xapiError('VDI_IN_USE')
    await assert.rejects(
      resize(NEW_SIZE, { 'VDI.resize': vdiInUse, 'VDI.resize_online': xapiError(code) }),
      error => error === vdiInUse
    )
  })
}

test('rethrows other VDI.resize_online errors', async () => {
  const srFull = xapiError('SR_FULL')
  await assert.rejects(
    resize(NEW_SIZE, { 'VDI.resize': xapiError('VDI_IN_USE'), 'VDI.resize_online': srFull }),
    error => error === srFull
  )
})

const MASTER_REF = 'OpaqueRef:master'
const SLAVE_REF = 'OpaqueRef:slave'
const VBD_REF = 'OpaqueRef:vbd'
const VM_REF = 'OpaqueRef:vm'

// call VDI_exportContent on a fake XAPI where the VDI has a single VBD,
// resolve with the `host` option passed to getResource
async function exportHost(format, { attached, residentOn }) {
  const hosts = []
  const records = {
    host: {
      [MASTER_REF]: { $ref: MASTER_REF },
      [SLAVE_REF]: { $ref: SLAVE_REF },
    },
    VBD: { [VBD_REF]: { currently_attached: attached, VM: VM_REF } },
  }
  const fields = {
    VDI: { [VDI_REF]: { VBDs: [VBD_REF], name_label: 'disk' } },
    VM: { [VM_REF]: { resident_on: residentOn } },
  }
  const xapi = {
    pool: { master: MASTER_REF },
    getField: async (type, ref, field) => fields[type][ref][field],
    getRecord: async (type, ref) => records[type][ref],
    getResource: async (signal, path, { host }) => {
      hosts.push(host)
      return { body: Readable.from([Buffer.from('content')], { objectMode: false }) }
    },
    task_create: async () => 'OpaqueRef:task',
    VDI_disconnectFromControlDomain: async () => {},
  }
  const stream = await Xapi.prototype.VDI_exportContent.call(xapi, VDI_REF, { format })
  stream.destroy()
  assert.equal(hosts.length, 1)
  return hosts[0]
}

for (const format of ['raw', 'vhd']) {
  test(`exportContent (${format}) does not pass a host when the VDI is not attached`, async () => {
    assert.equal(await exportHost(format, { attached: false, residentOn: SLAVE_REF }), undefined)
  })

  // passing the master record would make getResource lose the connection port
  test(`exportContent (${format}) does not pass a host when the VM is on the pool master`, async () => {
    assert.equal(await exportHost(format, { attached: true, residentOn: MASTER_REF }), undefined)
  })

  test(`exportContent (${format}) passes the host when the VM is on another host`, async () => {
    const host = await exportHost(format, { attached: true, residentOn: SLAVE_REF })
    assert.equal(host?.$ref, SLAVE_REF)
  })
}
const importContent = Xapi.prototype.VDI_importContent

// minimal fake Xapi exposing only what `importContent` uses, recording the task
// progress values it receives
function makeXapi() {
  const progresses = []
  return {
    progresses,
    call(method, _ref, value) {
      if (method === 'task.set_progress') {
        progresses.push(value)
      }
      return Promise.resolve()
    },
    getField: () => Promise.resolve('task-uuid'),
    getRecord: (type, ref) =>
      Promise.resolve(
        type === 'VDI'
          ? { SR: 'OpaqueRef:sr', name_label: 'vdi', update_other_config: () => Promise.resolve() }
          : { name_label: 'sr' }
      ),
    pool: { master: 'OpaqueRef:host' },
    putResource: (_cancelToken, content) =>
      // consume the payload like the real HTTP request does
      Buffer.isBuffer(content) ? Promise.resolve() : new Promise(resolve => content.on('end', resolve).resume()),
    task_create: () => Promise.resolve('OpaqueRef:task'),
  }
}

test('a Buffer content is imported without trying to watch its progress', async () => {
  const xapi = makeXapi()

  await importContent.call(xapi, 'OpaqueRef:vdi', Buffer.alloc(512), { format: 'raw' })

  assert.deepEqual(xapi.progresses, [])
})

test('a stream content has its progress reported', async () => {
  const xapi = makeXapi()

  await importContent.call(xapi, 'OpaqueRef:vdi', Object.assign(Readable.from([Buffer.alloc(512)]), { length: 512 }), {
    format: 'raw',
  })

  assert.equal(xapi.progresses.at(-1), 1)
})

test('a content without length is rejected', async () => {
  await assert.rejects(importContent.call(makeXapi(), 'OpaqueRef:vdi', Readable.from([]), { format: 'raw' }), /length/)
})
