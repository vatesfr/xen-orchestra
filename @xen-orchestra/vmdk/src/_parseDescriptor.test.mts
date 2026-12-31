import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'

import { parseDescriptor } from './_parseDescriptor.mjs'

// written by qemu-img 10.2
const QEMU_MONOLITHIC_SPARSE = `# Disk DescriptorFile
version=1
CID=9c1c0a5e
parentCID=ffffffff
createType="monolithicSparse"

# Extent description
RW 20480 SPARSE "disk.vmdk"

# The Disk Data Base
#DDB

ddb.virtualHWVersion = "4"
ddb.geometry.cylinders = "20"
ddb.geometry.heads = "16"
ddb.geometry.sectors = "63"
ddb.adapterType = "ide"
ddb.toolsVersion = "2147483647"
`

const minimal = ({
  cid = 'CID=12345678',
  createType = 'createType="monolithicSparse"',
  extents = ['RW 2048 SPARSE "disk.vmdk"'],
  others = [] as string[],
} = {}) => ['# Disk DescriptorFile', 'version=1', cid, ...others, createType, ...extents, ''].join('\n')

describe('parseDescriptor', () => {
  test('monolithicSparse descriptor of qemu-img', () => {
    assert.deepEqual(parseDescriptor(QEMU_MONOLITHIC_SPARSE), {
      cid: '9c1c0a5e',
      parentCid: 'ffffffff',
      parentFileNameHint: undefined,
      createType: 'monolithicSparse',
      extents: [{ access: 'RW', sizeSectors: 20480, type: 'SPARSE', fileName: 'disk.vmdk', offsetSectors: undefined }],
    })
  })

  test('streamOptimized descriptor of qemu-img', () => {
    const descriptor = parseDescriptor(QEMU_MONOLITHIC_SPARSE.replace('monolithicSparse', 'streamOptimized'))
    assert.equal(descriptor.createType, 'streamOptimized')
  })

  test('parent of a delta', () => {
    const descriptor = parseDescriptor(
      minimal({ others: ['parentCID=9c1c0a5e', 'parentFileNameHint="/vms/a=b/Base Disk.vmdk"'] })
    )
    assert.equal(descriptor.parentCid, '9c1c0a5e')
    assert.equal(descriptor.parentFileNameHint, '/vms/a=b/Base Disk.vmdk', 'only the first = is a separator')
  })

  test('keywords in another case, the values are kept as they are', () => {
    const descriptor = parseDescriptor(
      minimal({
        cid: 'cid=ABCDEF01',
        createType: 'CREATETYPE="monolithicSparse"',
        extents: ['rw 2048 sparse "My Disk.VMDK"'],
        others: ['ParentCid=FFFFFFFF'],
      })
    )
    assert.equal(descriptor.cid, 'abcdef01')
    assert.equal(descriptor.parentCid, 'ffffffff')
    assert.equal(descriptor.createType, 'monolithicSparse')
    assert.deepEqual(descriptor.extents, [
      { access: 'RW', sizeSectors: 2048, type: 'SPARSE', fileName: 'My Disk.VMDK', offsetSectors: undefined },
    ])
  })

  test('windows line endings, trailing spaces and zero padding', () => {
    const expected = parseDescriptor(QEMU_MONOLITHIC_SPARSE)
    assert.deepEqual(parseDescriptor(QEMU_MONOLITHIC_SPARSE.replaceAll('\n', '\r\n')), expected)
    assert.deepEqual(parseDescriptor(QEMU_MONOLITHIC_SPARSE.replaceAll('\n', '  \n')), expected)
    assert.deepEqual(parseDescriptor(QEMU_MONOLITHIC_SPARSE + '\0'.repeat(512)), expected)
    assert.deepEqual(parseDescriptor(QEMU_MONOLITHIC_SPARSE + '\0CID=00000000\n'), expected)
  })

  test('extents of every kind', () => {
    const { extents } = parseDescriptor(
      minimal({
        extents: [
          'RDONLY 4192256 SPARSE "generated-stream.vmdk"',
          'RW 2048 FLAT "disk-flat.vmdk" 128',
          'NOACCESS 63 ZERO',
        ],
      })
    )
    assert.deepEqual(extents, [
      {
        access: 'RDONLY',
        sizeSectors: 4192256,
        type: 'SPARSE',
        fileName: 'generated-stream.vmdk',
        offsetSectors: undefined,
      },
      { access: 'RW', sizeSectors: 2048, type: 'FLAT', fileName: 'disk-flat.vmdk', offsetSectors: 128 },
      { access: 'NOACCESS', sizeSectors: 63, type: 'ZERO', fileName: undefined, offsetSectors: undefined },
    ])
  })

  test('the error names the missing field', () => {
    assert.throws(() => parseDescriptor(minimal({ cid: '' })), /CID is missing/)
    assert.throws(() => parseDescriptor(minimal({ createType: '' })), /createType is missing/)
    assert.throws(() => parseDescriptor(minimal({ extents: [] })), /extent is missing/)
  })
})
