// The real VHDX reader on the files bundled with `@xen-orchestra/vhdx` (made by Hyper-V, with the hashes of what
// Windows reads from them), a fake XAPI, and no share: the files are served from memory

import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { describe, it } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { VhdxAccessor } from '@xen-orchestra/vhdx'
import { VDI_FORMAT_VHD, VHD_BLOCK_SIZE } from '@xen-orchestra/xapi'

import { VDI_DISK_PATH_KEY } from '../vmware/_diskIdentity.mjs'
import { importDisksFromSmb } from './importDisksFromSmb.mjs'

const FIXTURES = new URL('../fixtures/', import.meta.resolve('@xen-orchestra/vhdx'))
const MANIFEST = JSON.parse(readFileSync(new URL('manifest.json', FIXTURES), 'utf8'))

// a chain of three files: a base with blocks of 32 MiB, then two differencing files
const BASE = 'xo-vhdx-fx-b0-dyn-32m.vhdx'
const FROZEN = 'xo-vhdx-fx-b1-diff-2m.vhdx'
const ATTACHED = 'xo-vhdx-fx-b2-diff-1m.vhdx'

const getFixture = name => MANIFEST.files.find(file => file.file === name)
const readFixture = name => gunzipSync(readFileSync(new URL(name + '.gz', FIXTURES)))
const toWindowsPath = name => `C:\\vm\\${name}`

// stands for the handler of a share mounted by `@xen-orchestra/fs`
class MemoryShare {
  files = new Map()
  openedPaths = []
  openCount = 0

  /** @returns {string} the path of the file on the Hyper-V host */
  add(name, content = readFixture(name)) {
    this.files.set(`vm/${name}`, content)
    return toWindowsPath(name)
  }

  getFile = windowsPath => ({ handler: this, path: `vm/${windowsPath.slice(toWindowsPath('').length)}` })

  async list(directory) {
    return [...this.files.keys()].filter(path => posix.dirname(path) === directory).map(path => posix.basename(path))
  }

  async openFile(path) {
    const file = this.files.get(posix.normalize(path))
    if (file === undefined) {
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' })
    }
    this.openedPaths.push(path)
    this.openCount++
    return file
  }

  async read(file, buffer, position) {
    return { bytesRead: file.copy(buffer, 0, position, position + buffer.length), buffer }
  }

  async closeFile() {
    this.openCount--
  }
}

// ---- what Hyper-V does, and the bundled files do not show

const crc32cTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? (crc >>> 1) ^ 0x82f63b78 : crc >>> 1
  }
  return crc
})
function crc32c(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = crc32cTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

const HEADER_OFFSETS = [64 * 1024, 128 * 1024]
const HEADER_SIZE = 4096
const DATA_WRITE_GUID_OFFSET = 32

/**
 * A copy of `child` with the DataWriteGuid of `parent`: the `.avhdx` of a checkpoint keeps the DataWriteGuid of
 * its parent whatever a running VM writes into it. The bundled files have been written from the host, through
 * Mount-VHD, which changes it.
 */
function withDataWriteGuidOf(child, parent) {
  const [first, second] = HEADER_OFFSETS.map(offset => parent.subarray(offset, offset + HEADER_SIZE))
  // the current header is the one with the highest sequence number
  const current = first.readBigUInt64LE(8) > second.readBigUInt64LE(8) ? first : second
  const patched = Buffer.from(child)
  for (const offset of HEADER_OFFSETS) {
    const header = patched.subarray(offset, offset + HEADER_SIZE)
    current.copy(header, DATA_WRITE_GUID_OFFSET, DATA_WRITE_GUID_OFFSET, DATA_WRITE_GUID_OFFSET + 16)
    // the checksum of a header is computed with its own field at zero
    header.writeUInt32LE(0, 4)
    header.writeUInt32LE(crc32c(header), 4)
  }
  return patched
}

const REGION_TABLE_OFFSET = 192 * 1024
// 2DC27766-F623-4200-9D64-115E9BFD4A08, as stored
const BAT_REGION_GUID = Buffer.from('6677c22d23f600429d64115e9bfd4a08', 'hex')

/** A copy of a differencing file in which nothing has been written: its BAT, which has no checksum, is emptied */
function withoutBlocks(file) {
  const patched = Buffer.from(file)
  const entry = patched.indexOf(BAT_REGION_GUID, REGION_TABLE_OFFSET)
  assert.notEqual(entry, -1)
  const offset = Number(patched.readBigUInt64LE(entry + 16))
  patched.fill(0, offset, offset + patched.readUInt32LE(entry + 24))
  return patched
}

async function getDataWriteGuid(share, windowsPath) {
  const { handler, path } = share.getFile(windowsPath)
  const file = new VhdxAccessor(handler, path)
  await file.init()
  const { dataWriteGuid } = file.header
  await file.close()
  return dataWriteGuid
}

// ---- what reaches XAPI

/** The blocks of a dynamic VHD stream, by index */
async function readVhdBlocks(stream) {
  const chunks = []
  for await (const chunk of stream) {
    chunks.push(chunk)
  }
  const vhd = Buffer.concat(chunks)
  assert.equal(vhd.length, stream.length)
  // the header follows the footer, which is 512 bytes
  const tableOffset = Number(vhd.readBigUInt64BE(512 + 16))
  const maxTableEntries = vhd.readUInt32BE(512 + 28)
  const blocks = new Map()
  for (let index = 0; index < maxTableEntries; index++) {
    const sector = vhd.readUInt32BE(tableOffset + 4 * index)
    if (sector !== 0xffffffff) {
      // the data of a block follows its bitmap, which is 512 bytes
      const offset = sector * 512 + 512
      blocks.set(index, vhd.subarray(offset, offset + VHD_BLOCK_SIZE))
    }
  }
  return blocks
}

/** Every imported block has the content Windows reads at its place in the file `name` is the last one of */
function assertSameAsWindows(blocks, name) {
  const { sha256, virtualSize } = getFixture(name)
  for (const [index, data] of blocks) {
    const content = data.subarray(0, Math.min(VHD_BLOCK_SIZE, virtualSize - index * VHD_BLOCK_SIZE))
    if (sha256[index] === undefined) {
      // only the blocks which are not full of zeros are in the manifest
      assert.equal(
        content.every(byte => byte === 0),
        true,
        `block ${index} is not empty`
      )
    } else {
      assert.equal(createHash('sha256').update(content).digest('hex'), sha256[index], `block ${index}`)
    }
  }
}

// records what the import does on the XAPI side
function fakeVm(vdis = []) {
  const calls = []
  const addImport = vdi => {
    vdi.imports = []
    vdi.$importContent = async (stream, { format }) => {
      assert.equal(format, VDI_FORMAT_VHD)
      const blocks = await readVhdBlocks(stream)
      if (vdi.failsImport) {
        throw new Error('import failed')
      }
      vdi.imports.push(blocks)
    }
    return vdi
  }
  vdis.forEach(addImport)
  const xapi = {
    calls,
    vdis,
    getRecords: async (type, refs) => refs.map(ref => vdis.find(vdi => vdi.$ref === ref)),
    async VDI_create(props) {
      const vdi = addImport({ $ref: `vdi-${vdis.length}`, uuid: `uuid-${vdis.length}`, other_config: {}, ...props })
      vdi.failsImport = xapi.failsImport
      vdis.push(vdi)
      calls.push(['VDI_create', props.name_label, props.virtual_size, props.SR])
      return vdi.$ref
    },
    getObject: ref => vdis.find(vdi => vdi.$ref === ref),
    VBD_create: async props => calls.push(['VBD_create', props.VDI, props.userdevice]),
    VDI_destroy: async ref => calls.push(['VDI_destroy', ref]),
    setField: async (type, ref, field) => calls.push(['setField', ref, field]),
    setFieldEntries: async (type, ref, field, entries) => calls.push(['setFieldEntries', ref, entries]),
  }
  return { $ref: 'vm', uuid: 'vm-uuid', $xapi: xapi, $getDisks: async () => vdis.map(vdi => vdi.$ref) }
}

// the VDI a previous pass has imported up to a file
const importedVdi = windowsPath => ({
  $ref: 'vdi-imported',
  uuid: 'uuid-imported',
  name_description: '',
  other_config: { [VDI_DISK_PATH_KEY]: windowsPath },
})

const chain = (...windowsPaths) =>
  windowsPaths.map(diskPath => ({
    diskPath,
    capacity: getFixture(BASE).virtualSize,
    label: 'the disk',
  }))

describe('importDisksFromSmb()', () => {
  const run = (share, vm, chainsByKey, srsByKey) =>
    importDisksFromSmb({
      chainsByKey,
      getFile: share.getFile,
      sr: { $ref: 'sr', $xapi: vm.$xapi },
      srsByKey,
      vm,
      vmId: 'vm-guid',
    })
  const callsOf = (vm, name) => vm.$xapi.calls.filter(([call]) => call === name).map(([, ...args]) => args)
  const sortedIndexes = blocks => [...blocks.keys()].sort((a, b) => a - b)

  it('imports a whole chain into a new VDI, then marks it with the last file read', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN)]
    const vm = fakeVm()

    const [result] = await run(share, vm, { 'scsi0:0': chain(...chainPaths) })

    const { virtualSize } = getFixture(BASE)
    const alignedSize = Math.ceil(virtualSize / VHD_BLOCK_SIZE) * VHD_BLOCK_SIZE
    assert.notEqual(alignedSize, virtualSize)
    assert.deepEqual(callsOf(vm, 'VDI_create'), [[`[Hyper-V] ${BASE.slice(0, -'.vhdx'.length)}`, alignedSize, 'sr']])
    assert.deepEqual(callsOf(vm, 'VBD_create'), [['vdi-0', '0']])

    const [vdi] = vm.$xapi.vdis
    assert.equal(vdi.imports.length, 1)
    const [blocks] = vdi.imports
    // nothing Windows reads is missing
    for (const index of Object.keys(getFixture(FROZEN).sha256)) {
      assert.equal(blocks.has(Number(index)), true, `block ${index} is missing`)
    }
    assertSameAsWindows(blocks, FROZEN)
    assert.deepEqual(callsOf(vm, 'setFieldEntries'), [['vdi-0', { [VDI_DISK_PATH_KEY]: chainPaths[1] }]])
    assert.deepEqual(result, { size: blocks.size * VHD_BLOCK_SIZE })
    assert.equal(share.openCount, 0)
  })

  it('imports what a running VM wrote in a checkpoint file, which has the DataWriteGuid of its parent', async () => {
    const share = new MemoryShare()
    const basePath = share.add(BASE)
    const leafPath = share.add(FROZEN, withDataWriteGuidOf(readFixture(FROZEN), readFixture(BASE)))
    assert.equal(await getDataWriteGuid(share, leafPath), await getDataWriteGuid(share, basePath))
    const vdi = importedVdi(basePath)
    const vm = fakeVm([vdi])

    await run(share, vm, { 'scsi0:0': chain(basePath, leafPath) })

    assert.equal(vdi.imports.length, 1)
    // the blocks written in the checkpoint file, and no other one
    assert.deepEqual(sortedIndexes(vdi.imports[0]), [0, 1, 9, 15, 16])
    assertSameAsWindows(vdi.imports[0], FROZEN)
    assert.deepEqual(callsOf(vm, 'VDI_create'), [])
    assert.deepEqual(callsOf(vm, 'VBD_create'), [])
    assert.deepEqual(callsOf(vm, 'setFieldEntries'), [['vdi-imported', { [VDI_DISK_PATH_KEY]: leafPath }]])
    assert.equal(share.openCount, 0)
  })

  it('imports the blocks of every file newer than the one already imported', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN), share.add(ATTACHED)]
    const vdi = importedVdi(chainPaths[0])
    const vm = fakeVm([vdi])

    await run(share, vm, { 'scsi0:0': chain(...chainPaths) })

    assert.deepEqual(sortedIndexes(vdi.imports[0]), [0, 1, 5, 9, 15, 16])
    assertSameAsWindows(vdi.imports[0], ATTACHED)
    assert.deepEqual(callsOf(vm, 'setFieldEntries'), [['vdi-imported', { [VDI_DISK_PATH_KEY]: chainPaths[2] }]])
  })

  it('imports the blocks of the last file only when the one before it has been imported', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN), share.add(ATTACHED)]
    const vdi = importedVdi(chainPaths[1])
    const vm = fakeVm([vdi])

    await run(share, vm, { 'scsi0:0': chain(...chainPaths) })

    assert.deepEqual(sortedIndexes(vdi.imports[0]), [0, 5, 9, 16])
    assertSameAsWindows(vdi.imports[0], ATTACHED)
  })

  it('does nothing for a disk whose last file, frozen by a checkpoint, has already been imported', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN)]
    const vdi = importedVdi(chainPaths[1])
    const vm = fakeVm([vdi])

    const [result] = await run(share, vm, { 'scsi0:0': chain(...chainPaths) })

    assert.equal(result, undefined)
    assert.deepEqual(share.openedPaths, [])
    assert.deepEqual(vdi.imports, [])
    assert.deepEqual(vm.$xapi.calls, [])
  })

  it('refuses to resume from a VDI imported up to the file the source is attached to', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN)]
    const vdi = importedVdi(chainPaths[1])
    const vm = fakeVm([vdi])
    // the pass reads the whole chain of a source which is off
    const attachedChain = chain(...chainPaths)
    attachedChain[1].isAttached = true

    await assert.rejects(run(share, vm, { 'scsi0:0': attachedChain }), error => {
      assert.equal(error.code, 'UNRESUMABLE_DISKS')
      assert.equal(error.vmUuid, 'vm-uuid')
      assert.deepEqual(error.disks, [{ node: 'scsi0:0', vdiUuid: 'uuid-imported', importedDiskPath: chainPaths[1] }])
      assert.match(error.message, /uuid-imported.*b1-diff-2m.*attached to.*Delete the VM vm-uuid/)
      return true
    })

    assert.deepEqual(share.openedPaths, [])
    assert.deepEqual(vdi.imports, [])
    assert.deepEqual(vm.$xapi.calls, [])
  })

  it('imports the delta into a VDI marked with a frozen file when the last file is the attached one', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN)]
    const vdi = importedVdi(chainPaths[0])
    const vm = fakeVm([vdi])
    const attachedChain = chain(...chainPaths)
    attachedChain[1].isAttached = true

    await run(share, vm, { 'scsi0:0': attachedChain })

    assert.deepEqual(sortedIndexes(vdi.imports[0]), [0, 1, 9, 15, 16])
    assert.deepEqual(callsOf(vm, 'setFieldEntries'), [['vdi-imported', { [VDI_DISK_PATH_KEY]: chainPaths[1] }]])
  })

  it('moves the mark without importing anything when nothing has been written in the newer file', async () => {
    const share = new MemoryShare()
    const basePath = share.add(BASE)
    const leafPath = share.add(FROZEN, withoutBlocks(readFixture(FROZEN)))
    const vdi = importedVdi(basePath)
    const vm = fakeVm([vdi])

    const [result] = await run(share, vm, { 'scsi0:0': chain(basePath, leafPath) })

    assert.deepEqual(vdi.imports, [])
    assert.deepEqual(vm.$xapi.calls, [['setFieldEntries', 'vdi-imported', { [VDI_DISK_PATH_KEY]: leafPath }]])
    assert.deepEqual(result, { size: 0 })
    assert.equal(share.openCount, 0)
  })

  it('fails the disk when the files are not the chain the host listed', async () => {
    const share = new MemoryShare()
    // the host lists three files, the last one only has one parent
    const chainPaths = [toWindowsPath('merged-since.avhdx'), share.add(BASE), share.add(FROZEN)]
    const vdi = importedVdi(chainPaths[0])
    const vm = fakeVm([vdi])

    await assert.rejects(run(share, vm, { 'scsi0:0': chain(...chainPaths) }), error => {
      assert.equal(error.code, 'HYPERV_UNEXPECTED_CHAIN')
      assert.equal(error.cause.code, 'VHDX_BASE_NOT_FOUND')
      assert.equal(error.disk, 'scsi0:0')
      assert.equal(error.diskPath, chainPaths[2])
      assert.match(error.message, /scsi0:0.*b1-diff-2m.*merged-since/)
      return true
    })

    assert.deepEqual(vdi.imports, [])
    assert.deepEqual(vm.$xapi.calls, [])
    assert.equal(share.openCount, 0)
  })

  it('does nothing for an empty chain', async () => {
    const share = new MemoryShare()
    const vm = fakeVm()

    await run(share, vm, { 'scsi0:0': [] })

    assert.deepEqual(share.openedPaths, [])
    assert.deepEqual(vm.$xapi.calls, [])
  })

  it('gives each disk its position, and its own SR when it has one', async () => {
    const share = new MemoryShare()
    const names = [
      'xo-vhdx-fx-a0-dyn-1m.vhdx',
      'xo-vhdx-fx-d0-fixed.vhdx',
      'xo-vhdx-fx-e0-dyn-2m.vhdx',
      'xo-vhdx-fx-c0-dyn-4k.vhdx',
    ]
    const vm = fakeVm()
    const chainsByKey = Object.fromEntries(
      names.map((name, i) => [
        `scsi0:${i}`,
        [{ diskPath: share.add(name), capacity: getFixture(name).virtualSize, label: 'the disk' }],
      ])
    )

    await run(share, vm, chainsByKey, { 'scsi0:3': { $ref: 'other-sr', $xapi: vm.$xapi } })

    const userdeviceByVdi = Object.fromEntries(callsOf(vm, 'VBD_create'))
    const created = Object.fromEntries(
      vm.$xapi.vdis.map(vdi => [vdi.name_label, { sr: vdi.SR, userdevice: userdeviceByVdi[vdi.$ref] }])
    )
    // the fourth position is the one of the CD drive
    assert.deepEqual(created, {
      '[Hyper-V] xo-vhdx-fx-a0-dyn-1m': { sr: 'sr', userdevice: '0' },
      '[Hyper-V] xo-vhdx-fx-d0-fixed': { sr: 'sr', userdevice: '1' },
      '[Hyper-V] xo-vhdx-fx-e0-dyn-2m': { sr: 'sr', userdevice: '2' },
      '[Hyper-V] xo-vhdx-fx-c0-dyn-4k': { sr: 'other-sr', userdevice: '4' },
    })
    assert.equal(share.openCount, 0)
  })

  it('destroys the VDI it created, and does not mark it, when the import fails', async () => {
    const share = new MemoryShare()
    const vm = fakeVm()
    vm.$xapi.failsImport = true

    await assert.rejects(run(share, vm, { 'scsi0:0': chain(share.add(BASE)) }), { message: 'import failed' })

    assert.deepEqual(
      vm.$xapi.calls.map(([call]) => call),
      ['VDI_create', 'VBD_create', 'VDI_destroy']
    )
    assert.equal(share.openCount, 0)
  })

  it('keeps the VDI of a previous pass, and its mark, when its delta fails', async () => {
    const share = new MemoryShare()
    const chainPaths = [share.add(BASE), share.add(FROZEN)]
    const vdi = importedVdi(chainPaths[0])
    vdi.failsImport = true
    const vm = fakeVm([vdi])

    await assert.rejects(run(share, vm, { 'scsi0:0': chain(...chainPaths) }), { message: 'import failed' })

    assert.deepEqual(vm.$xapi.calls, [])
    assert.equal(share.openCount, 0)
  })
})
