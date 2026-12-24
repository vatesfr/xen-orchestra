import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'

import { SECTOR_SIZE } from './_constants.mjs'
import { buildSparseVmdk, createDescriptor, MemoryAccessor } from './_sparse.fixtures.mjs'
import { openVmdk } from './index.mjs'

const CAPACITY_SECTORS = 2048

async function assertRefused(file: Buffer, expected: RegExp) {
  const accessor = new MemoryAccessor({ 'disk.vmdk': file })
  await assert.rejects(openVmdk({ accessor, path: 'disk.vmdk' }), expected)
  assert.equal(accessor.nbClosed, accessor.nbOpened, 'every opened file is closed')
}

describe('openVmdk', () => {
  test('returns an initialized disk, whatever the name of the file', async () => {
    const { file } = buildSparseVmdk({ capacitySectors: CAPACITY_SECTORS })
    for (const path of ['disk.vmdk', 'DISK.VMDK', 'disk', 'disk.vhd']) {
      const accessor = new MemoryAccessor({ [path]: file })
      const disk = await openVmdk({ accessor, path })
      assert.equal(disk.getVirtualSize(), CAPACITY_SECTORS * SECTOR_SIZE)
      await disk.close()
      assert.equal(accessor.nbClosed, accessor.nbOpened)
    }
  })

  test('refuses what is not a VMDK', async () => {
    await assertRefused(Buffer.alloc(0), /not a VMDK file/)
    await assertRefused(Buffer.from('KDMV'), /not a VMDK file/)
    await assertRefused(Buffer.alloc(64 * 1024), /not a VMDK file/)
    await assertRefused(Buffer.from('conectix'.padEnd(1024)), /not a VMDK file/)
  })

  test('refuses a separate descriptor and gives its type', async () => {
    const descriptor = createDescriptor({
      capacitySectors: CAPACITY_SECTORS,
      createType: 'monolithicFlat',
      extents: [`RW ${CAPACITY_SECTORS} FLAT "disk-flat.vmdk" 0`],
    })
    assert.ok(descriptor.length < SECTOR_SIZE, 'a descriptor can be smaller than a header')
    const expected = /separate descriptor.*not supported.*monolithicFlat/
    await assertRefused(Buffer.from(descriptor), expected)
    await assertRefused(Buffer.from(descriptor + '# comment\n'.repeat(100)), expected)
    await assertRefused(Buffer.from(descriptor.replace('# Disk DescriptorFile', '# disk descriptorfile')), expected)
  })

  test('refuses the formats of the ESXi deltas and names them', async () => {
    await assertRefused(Buffer.from('COWD'.padEnd(2048, '\0')), /COWD.*not supported/)
    const seSparse = Buffer.alloc(2048)
    seSparse.writeUInt32LE(0xcafebabe)
    await assertRefused(seSparse, /SeSparse.*not supported/)
  })

  test('gives the error of the accessor', async () => {
    await assert.rejects(openVmdk({ accessor: new MemoryAccessor({}), path: 'missing.vmdk' }), /ENOENT/)
  })

  test('closes the file and gives the original error when the initialization fails', async () => {
    const { file } = buildSparseVmdk({ capacitySectors: CAPACITY_SECTORS })
    file.writeUInt32LE(1024, 44)
    await assertRefused(file, /numGTEsPerGT/)
  })

  test('gives the original error even if the file cannot be closed', async () => {
    const { file } = buildSparseVmdk({ capacitySectors: CAPACITY_SECTORS })
    file.writeUInt32LE(1024, 44)
    const accessor = new MemoryAccessor({ 'disk.vmdk': file })
    const closeFile = accessor.closeFile.bind(accessor)
    accessor.closeFile = async fd => {
      await closeFile(fd)
      if (accessor.nbClosed === 2) {
        throw new Error('EIO')
      }
    }
    await assert.rejects(openVmdk({ accessor, path: 'disk.vmdk' }), /numGTEsPerGT/)
  })
})
