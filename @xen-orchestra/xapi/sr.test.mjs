import { strict as assert } from 'node:assert'
import { buffer } from 'node:stream/consumers'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

// sr.mjs cannot be imported alone (circular import with index.mjs)
import { Xapi } from './index.mjs'

const VIRTUAL_SIZE = 10 * 1024 ** 3

function makeQcow2(magic = 0x514649fb) {
  const header = Buffer.alloc(104)
  header.writeUInt32BE(magic, 0)
  header.writeUInt32BE(3, 4) // version
  header.writeBigUInt64BE(BigInt(VIRTUAL_SIZE), 24)
  return header
}

// call SR_importVdi in qcow2 on a fake XAPI, resolve with the size given to
// VDI_create and the content given to VDI_importContent
async function importQcow2(content) {
  const stream = new PassThrough()
  stream.end(content)
  const result = {}
  const xapi = {
    VDI_create: async ({ virtual_size }) => {
      result.virtualSize = virtual_size
      return 'OpaqueRef:vdi'
    },
    VDI_importContent: async (vdiRef, stream) => {
      result.content = await buffer(stream)
    },
    VDI_destroy: async () => {},
  }
  await Xapi.prototype.SR_importVdi.call(xapi, 'OpaqueRef:sr', stream, { format: 'qcow2' })
  return result
}

test('reads the virtual size from the qcow2 header and imports the whole file', async () => {
  const qcow2 = makeQcow2()
  assert.deepEqual(await importQcow2(qcow2), { virtualSize: VIRTUAL_SIZE, content: qcow2 })
})

for (const [label, content] of [
  ['an invalid magic', makeQcow2(0xdeadbeef)],
  ['a file smaller than the header', Buffer.alloc(10)],
  ['an empty file', Buffer.alloc(0)],
]) {
  test(`rejects ${label}`, async () => {
    await assert.rejects(importQcow2(content), error => invalidParameters.is(error))
  })
}
