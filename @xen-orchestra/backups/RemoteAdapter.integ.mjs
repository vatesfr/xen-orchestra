import test from 'node:test'
import { strict as assert } from 'node:assert'

import tmp from 'tmp'
import fs from 'fs-extra'
import * as uuid from 'uuid'
import { getHandler } from '@xen-orchestra/fs'
import { relativeFromFile } from '@xen-orchestra/fs/path'
import { Disposable, pFromCallback } from 'promise-toolbox'
import { RandomAccessDisk } from '@xen-orchestra/disk-transform'
import { openDisposableDisk } from '@xen-orchestra/backup-archive/disks'
import { BLOCK_STORE_PATH, HashedDiskDeduplicated } from '@xen-orchestra/backup-archive/disks/hashed'
import { RemoteAdapter } from './RemoteAdapter.mjs'
import { checkDisk } from './_runners/_writers/_checkDisk.mjs'
import { formatFilenameDate } from './_filenameDate.mjs'
import { VHDFOOTER, VHDHEADER } from './tests.fixtures.mjs'
import { openVhd, VhdFile, VhdAbstract, Constants, VhdDirectory } from 'vhd-lib'
import computeGeometryForSize from 'vhd-lib/_computeGeometryForSize.js'
import { dirname, basename } from 'node:path'
import { rimraf } from 'rimraf'
import { resolveVhdAlias } from 'vhd-lib/aliases.js'

const { beforeEach, afterEach, describe } = test

let tempDir, handler, jobId, vdiId, basePath, relativePath
const vmUuid = 'a1b2c3d4-0000-0000-0000-000000000000'
const rootPath = `xo-vm-backups/${vmUuid}`

// sum of the stored size of every file under `entry`, the reference `VhdDirectory#sizeOnDisk` is checked against
async function getFullSize(handler, entry) {
  let files
  try {
    files = await handler.list(entry, { prependDir: true })
  } catch (error) {
    if (error.code === 'ENOTDIR') {
      return await handler.getSizeOnDisk(entry)
    } else {
      throw error
    }
  }

  let size = 0
  for (const file of files) {
    size += await getFullSize(handler, file)
  }

  return size
}

beforeEach(async () => {
  tempDir = await pFromCallback(cb => tmp.dir(cb))
  jobId = uniqueId()
  vdiId = uniqueId()
  relativePath = `vdis/${jobId}/${vdiId}`
  basePath = `${rootPath}/${relativePath}`
  await fs.mkdirp(`${tempDir}/${basePath}`)
})

afterEach(async () => {
  await rimraf(tempDir)
  await handler.forget()
})

const uniqueId = () => uuid.v1()
const uniqueIdBuffer = () => uuid.v1({}, Buffer.alloc(16))

async function getAdapter({
  useVhdDirectory = false,
  diskFormat,
  vhdDirectoryCompression,
  remoteCompressionType,
} = {}) {
  handler = getHandler({
    url: `file://${tempDir}`,
    useVhdDirectory,
    diskFormat,
    compressionType: remoteCompressionType,
  })
  await handler.sync()
  return new RemoteAdapter(handler)
}

const listVmDir = () => handler.list(rootPath, { ignoreMissing: true })

// write a full backup the way a backup job would, i.e. through the adapter
function writeFullBackup(adapter, timestamp = Date.now()) {
  return adapter.writeVmBackupMetadata(vmUuid, {
    mode: 'full',
    xva: `./${formatFilenameDate(timestamp)}.xva`,
    vm: { uuid: vmUuid },
    jobId: uuid.v1(),
    scheduleId: uuid.v1(),
    timestamp,
  })
}

// mirrors the helper in _cleanVm.integ.mjs, with compression support for VHD directories.
// VHD directories are only openable through their alias (see RemoteVhdDisk.init), so
// `path` here is always the alias-less name; the alias is created as `${path}.alias.vhd`.
async function generateVhd(path, opts = {}) {
  let vhd

  let dataPath = path
  const { mode = 'file' } = opts
  assert.ok(mode === 'file' || mode === 'directory', `unknown mode ${mode}`)
  if (mode === 'directory') {
    dataPath = dirname(path) + '/data/' + basename(path)
    await handler.mkdir(dirname(path) + '/data/')
    await handler.mkdir(dataPath)
    vhd = new VhdDirectory(handler, dataPath, { compression: opts.compression })
  } else {
    const fd = await handler.openFile(dataPath, 'wx')
    vhd = new VhdFile(handler, fd)
  }

  vhd.header = { ...VHDHEADER, ...opts.header }
  vhd.footer = { ...VHDFOOTER, ...opts.footer, uuid: opts.uuid ?? uniqueIdBuffer() }

  if (vhd.header.parentUuid) {
    vhd.footer.diskType = Constants.DISK_TYPES.DIFFERENCING
  } else {
    vhd.footer.diskType = Constants.DISK_TYPES.DYNAMIC
  }

  if (mode === 'directory') {
    await VhdAbstract.createAlias(handler, path + '.alias.vhd', dataPath)
  }

  await vhd.writeBlockAllocationTable()
  await vhd.writeHeader()
  await vhd.writeFooter()
  return vhd
}

describe('cache.json.gz on an immutable remote', { concurrency: 1 }, () => {
  test('writing a backup does not create it', async () => {
    const adapter = await getAdapter()
    handler.isImmutable = () => true

    await writeFullBackup(adapter)

    assert.ok(
      !(await listVmDir()).includes('cache.json.gz'),
      'cache.json.gz must never be created on an immutable remote'
    )
  })

  // deleteFullVmBackups() rather than deleteVmBackup(), because the latter also runs cleanVm()
  // which removes a leftover cache and would hide a cache wrongly written by the deletion itself
  test('deleting a backup does not create it', async () => {
    const adapter = await getAdapter()
    handler.isImmutable = () => true
    await writeFullBackup(adapter)
    const backups = await adapter.listVmBackups(vmUuid)
    assert.equal(backups.length, 1)

    await adapter.deleteFullVmBackups(backups)

    assert.ok(
      !(await listVmDir()).includes('cache.json.gz'),
      'cache.json.gz must never be created on an immutable remote'
    )
  })

  test('it is still created on a mutable remote', async () => {
    const adapter = await getAdapter()
    await writeFullBackup(adapter)

    assert.ok((await listVmDir()).includes('cache.json.gz'), 'a mutable remote must keep using the cache')
  })
})

describe('RemoteAdapter#isMergeableParent', { concurrency: 1 }, () => {
  for (const diskIsDirectory of [false, true]) {
    for (const useVhdDirectory of [false, true]) {
      for (const compressionMatches of [false, true]) {
        for (const uuidMatches of [false, true]) {
          const expected = uuidMatches && (diskIsDirectory ? useVhdDirectory && compressionMatches : !useVhdDirectory)

          test(`diskIsDirectory=${diskIsDirectory} useVhdDirectory=${useVhdDirectory} compressionMatches=${compressionMatches} uuidMatches=${uuidMatches} -> ${expected}`, async () => {
            const targetCompression = 'brotli'
            // no compressionType on the remote: brotli
            const adapter = await getAdapter({ useVhdDirectory })
            const targetUuid = uniqueIdBuffer()

            await generateVhd(`${basePath}/disk.vhd`, {
              mode: diskIsDirectory ? 'directory' : 'file',
              compression: diskIsDirectory ? (compressionMatches ? targetCompression : 'gzip') : undefined,
              uuid: uuidMatches ? targetUuid : uniqueIdBuffer(),
            })
            const path = diskIsDirectory ? `${basePath}/disk.vhd.alias.vhd` : `${basePath}/disk.vhd`

            assert.equal(await adapter.isMergeableParent(targetUuid, path), expected)
          })
        }
      }
    }
  }
})

// a folder can hold disks of several formats, but a chain never mixes them: only a disk
// of the format this remote writes can be the parent of the next delta
describe('RemoteAdapter#isMergeableParent across disk formats', { concurrency: 1 }, () => {
  const COMPRESSION = 'brotli'
  // disk kind on the remote -> the only remote format that may chain onto it
  const DISK_KINDS = {
    file: 'vhd',
    directory: 'vhdDirectory',
    hbd: 'hbd',
  }

  async function createParent(kind, diskUuid) {
    if (kind === 'hbd') {
      const path = `${basePath}/disk.hbd`
      const disk = await HashedDiskDeduplicated.create({
        handler,
        path,
        virtualSize: DEFAULT_BLOCK_SIZE,
        blockSize: DEFAULT_BLOCK_SIZE,
        uuid: uuid.stringify(diskUuid),
        dedupType: 'PER_BACKUP_REPOSITORY',
      })
      await disk.close()
      return path
    }
    await generateVhd(`${basePath}/disk.vhd`, {
      mode: kind,
      compression: kind === 'directory' ? COMPRESSION : undefined,
      uuid: diskUuid,
    })
    return kind === 'directory' ? `${basePath}/disk.vhd.alias.vhd` : `${basePath}/disk.vhd`
  }

  for (const [kind, matchingFormat] of Object.entries(DISK_KINDS)) {
    for (const diskFormat of Object.values(DISK_KINDS)) {
      for (const uuidMatches of [false, true]) {
        const expected = uuidMatches && diskFormat === matchingFormat

        test(`${kind} disk on a ${diskFormat} remote, uuidMatches=${uuidMatches} -> ${expected}`, async () => {
          const adapter = await getAdapter({ diskFormat, remoteCompressionType: COMPRESSION })
          const targetUuid = uniqueIdBuffer()
          const path = await createParent(kind, uuidMatches ? targetUuid : uniqueIdBuffer())

          assert.equal(await adapter.isMergeableParent(targetUuid, path), expected)
        })
      }
    }
  }
})

describe('RemoteAdapter#isMergeableParent compression resolution', { concurrency: 1 }, () => {
  test('the compressionType of the remote is the one compared against', async () => {
    const adapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'gzip' })
    const targetUuid = uniqueIdBuffer()
    await generateVhd(`${basePath}/disk.vhd`, { mode: 'directory', compression: 'gzip', uuid: targetUuid })

    assert.equal(await adapter.isMergeableParent(targetUuid, `${basePath}/disk.vhd.alias.vhd`), true)
  })

  test('a disk compressed with another codec than the remote is rejected', async () => {
    const adapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'gzip' })
    const targetUuid = uniqueIdBuffer()
    await generateVhd(`${basePath}/disk.vhd`, { mode: 'directory', compression: 'brotli', uuid: targetUuid })

    assert.equal(await adapter.isMergeableParent(targetUuid, `${basePath}/disk.vhd.alias.vhd`), false)
  })

  test('a remote without compressionType uses brotli', async () => {
    const adapter = await getAdapter({ useVhdDirectory: true })
    const targetUuid = uniqueIdBuffer()
    await generateVhd(`${basePath}/disk.vhd`, { mode: 'directory', compression: 'brotli', uuid: targetUuid })

    assert.equal(await adapter.isMergeableParent(targetUuid, `${basePath}/disk.vhd.alias.vhd`), true)
  })

  test("a remote-level 'none' means no compression", async () => {
    const adapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'none' })
    const targetUuid = uniqueIdBuffer()
    // no compression option => VhdDirectory's own getCompressionType() is undefined, matching 'none'
    await generateVhd(`${basePath}/disk.vhd`, { mode: 'directory', uuid: targetUuid })

    assert.equal(await adapter.isMergeableParent(targetUuid, `${basePath}/disk.vhd.alias.vhd`), true)
  })
})

const DEFAULT_BLOCK_SIZE = 0x00200000 // 2MB, from vhd-lib spec

// minimal source disk, enough for writeDisk() to produce a real, readable VHD
class MockDisk extends RandomAccessDisk {
  #size
  #blockIndexes
  #fillByte
  #differencing

  constructor(nbBlocks, blockIndexes, fillByte, { differencing = false } = {}) {
    super()
    const { actualSize } = computeGeometryForSize(nbBlocks * DEFAULT_BLOCK_SIZE)
    this.#size = actualSize
    this.#blockIndexes = blockIndexes
    this.#fillByte = fillByte
    this.#differencing = differencing
  }

  async readBlock(index) {
    const remaining = this.#size - DEFAULT_BLOCK_SIZE * index
    return { index, data: Buffer.alloc(Math.min(remaining, DEFAULT_BLOCK_SIZE), this.#fillByte) }
  }

  getVirtualSize() {
    return this.#size
  }

  getBlockSize() {
    return DEFAULT_BLOCK_SIZE
  }

  isDifferencing() {
    return this.#differencing
  }

  getBlockIndexes() {
    return this.#blockIndexes
  }

  hasBlock(index) {
    return this.#blockIndexes.includes(index)
  }

  async init() {}
  async close() {}
}

// IncrementalRemoteWriter._transfer(): the disk is written
// through the adapter, and the *real* checkDisk() is used as the validator
describe('RemoteAdapter#writeDisk validated by checkDisk', { concurrency: 1 }, () => {
  for (const useVhdDirectory of [false, true]) {
    const mode = useVhdDirectory ? 'directory' : 'file'

    test(`${mode}: writes a base disk that passes validation and reads back`, async () => {
      const adapter = await getAdapter({ useVhdDirectory })
      const path = `${basePath}/${adapter.getDiskFileName('base')}`

      const { size, sizeOnDisk } = await adapter.writeDisk(path, new MockDisk(2, [0, 1], 0x42), {
        validator: tmpPath => checkDisk(handler, tmpPath),
        uuid: uniqueIdBuffer(),
      })

      if (mode === 'directory') {
        assert.equal(
          sizeOnDisk,
          (await getFullSize(handler, await resolveVhdAlias(handler, path))) + (await handler.getSizeOnDisk(path))
        )
      } else {
        assert.equal(sizeOnDisk, await handler.getSizeOnDisk(path))
      }

      assert.ok(size > 0, 'reported size should be greater than 0')
      assert.equal(basename(path).endsWith('.alias.vhd'), useVhdDirectory)
      await Disposable.use(openVhd(handler, path), async vhd => {
        assert.equal(vhd.footer.diskType, Constants.DISK_TYPES.DYNAMIC)
        await vhd.readBlockAllocationTable()
        const { data } = await vhd.readBlock(1)
        assert.ok(
          data.every(byte => byte === 0x42),
          'block 1 should contain the source disk data'
        )
      })
    })

    test(`${mode}: writes a differencing disk chained to its parent that passes validation`, async () => {
      const adapter = await getAdapter({ useVhdDirectory })
      const parentPath = `${basePath}/${adapter.getDiskFileName('20000101T000000Z')}`
      const childPath = `${basePath}/${adapter.getDiskFileName('20000102T000000Z')}`
      const parentUuid = uniqueIdBuffer()

      await adapter.writeDisk(parentPath, new MockDisk(2, [0, 1], 0xaa), {
        validator: tmpPath => checkDisk(handler, tmpPath),
        uuid: parentUuid,
      })
      await adapter.writeDisk(childPath, new MockDisk(2, [1], 0xbb, { differencing: true }), {
        validator: tmpPath => checkDisk(handler, tmpPath),
        uuid: uniqueIdBuffer(),
        parentUuid,
        parentPath: relativeFromFile(childPath, parentPath),
      })

      await Disposable.use(openVhd(handler, childPath), async vhd => {
        assert.equal(vhd.footer.diskType, Constants.DISK_TYPES.DIFFERENCING)
        assert.deepEqual(vhd.header.parentUuid, parentUuid)
        assert.equal(vhd.header.parentUnicodeName, relativeFromFile(childPath, parentPath))
      })
    })

    test(`${mode}: a rejected validation leaves no disk behind`, async () => {
      const adapter = await getAdapter({ useVhdDirectory })
      const path = `${basePath}/${adapter.getDiskFileName('base')}`

      await assert.rejects(
        adapter.writeDisk(path, new MockDisk(1, [0], 0x11), {
          validator: async () => {
            throw new Error('boom')
          },
          uuid: uniqueIdBuffer(),
        }),
        /boom/
      )

      // neither the alias/file nor the VHD directory it points to must survive, otherwise the
      // next run would chain onto a disk that was never validated
      assert.deepEqual(await handler.list(basePath, { ignoreMissing: true }), useVhdDirectory ? ['data'] : [])
      assert.deepEqual(await handler.list(`${basePath}/data`, { ignoreMissing: true }), [])
    })

    test(`${mode}: an aborted write stops and leaves no disk behind`, async () => {
      const adapter = await getAdapter({ useVhdDirectory })
      const path = `${basePath}/${adapter.getDiskFileName('base')}`
      const controller = new AbortController()
      const read = []
      // the backup is aborted once the first block has been read
      class AbortedDisk extends MockDisk {
        async readBlock(index) {
          read.push(index)
          if (read.length === 1) {
            controller.abort()
          }
          return super.readBlock(index)
        }
      }

      await assert.rejects(
        adapter.writeDisk(path, new AbortedDisk(8, [0, 1, 2, 3, 4, 5, 6, 7], 0x11), {
          signal: controller.signal,
          uuid: uniqueIdBuffer(),
        }),
        { name: 'AbortError' }
      )

      assert.deepEqual(await handler.list(basePath, { ignoreMissing: true }), useVhdDirectory ? ['data'] : [])
      assert.deepEqual(await handler.list(`${basePath}/data`, { ignoreMissing: true }), [])
    })
  }
})

// every `<hash>` entry of the shared block store
async function listBlockStore() {
  const hashes = []
  for (const ab of await handler.list(BLOCK_STORE_PATH, { ignoreMissing: true })) {
    for (const cd of await handler.list(`${BLOCK_STORE_PATH}/${ab}`)) {
      hashes.push(...(await handler.list(`${BLOCK_STORE_PATH}/${ab}/${cd}`)))
    }
  }
  return hashes
}

describe('RemoteAdapter#writeDisk on a hbd remote', { concurrency: 1 }, () => {
  const writeHbdDisk = (adapter, path, disk, opts) =>
    adapter.writeDisk(path, disk, {
      validator: tmpPath => checkDisk(handler, tmpPath),
      uuid: uniqueIdBuffer(),
      ...opts,
    })

  test('names the disk file .hbd', async () => {
    const adapter = await getAdapter({ diskFormat: 'hbd' })

    assert.equal(adapter.getDiskFileName('20000101T000000Z'), '20000101T000000Z.hbd')
  })

  test('writes a base disk that passes validation and reads back', async () => {
    const adapter = await getAdapter({ diskFormat: 'hbd' })
    const path = `${basePath}/${adapter.getDiskFileName('base')}`
    const source = new MockDisk(2, [0, 1], 0x42)
    const diskUuid = uniqueIdBuffer()

    const { size } = await writeHbdDisk(adapter, path, source, { uuid: diskUuid })

    // what was read from the source: its 2 blocks, not its (geometry rounded) virtual size
    assert.equal(size, 2 * DEFAULT_BLOCK_SIZE)
    await Disposable.use(openDisposableDisk({ handler, path }), async disk => {
      // the writer passes packed uuids, the hbd metadata holds them as strings
      assert.equal(disk.getUuid(), uuid.stringify(diskUuid))
      assert.equal(disk.isDifferencing(), false)
      assert.deepEqual(disk.getBlockIndexes(), [0, 1])
      for (const index of [0, 1]) {
        const { data } = await disk.readBlock(index)
        const expected = (await source.readBlock(index)).data
        assert.deepEqual(data.subarray(0, expected.length), expected, `block ${index} should match the source`)
      }
    })
  })

  test('writes a differencing disk chained to its parent that passes validation', async () => {
    const adapter = await getAdapter({ diskFormat: 'hbd' })
    const parentPath = `${basePath}/${adapter.getDiskFileName('20000101T000000Z')}`
    const childPath = `${basePath}/${adapter.getDiskFileName('20000102T000000Z')}`
    const parentUuid = uniqueIdBuffer()

    await writeHbdDisk(adapter, parentPath, new MockDisk(2, [0, 1], 0xaa), { uuid: parentUuid })
    await writeHbdDisk(adapter, childPath, new MockDisk(2, [1], 0xbb, { differencing: true }), {
      parentUuid,
      parentPath: relativeFromFile(childPath, parentPath),
    })

    await Disposable.use(openDisposableDisk({ handler, path: childPath }), async disk => {
      assert.equal(disk.isDifferencing(), true)
      assert.equal(disk.getParentUuid(), uuid.stringify(parentUuid))
      assert.equal(disk.getParentPath(), `/${parentPath}`)
      assert.deepEqual(disk.getBlockIndexes(), [1])
    })
  })

  test('identical content is stored once for the whole remote', async () => {
    const adapter = await getAdapter({ diskFormat: 'hbd' })
    const otherBasePath = `${rootPath}/vdis/${jobId}/${uniqueId()}`

    await writeHbdDisk(adapter, `${basePath}/${adapter.getDiskFileName('a')}`, new MockDisk(2, [0, 1], 0x42))
    const storeAfterFirst = await listBlockStore()

    // another VDI of the same remote, same content
    await writeHbdDisk(adapter, `${otherBasePath}/${adapter.getDiskFileName('b')}`, new MockDisk(2, [0, 1], 0x42))

    assert.deepEqual((await listBlockStore()).sort(), storeAfterFirst.sort())
  })

  test('a rejected validation leaves no disk and no block behind', async () => {
    const adapter = await getAdapter({ diskFormat: 'hbd' })
    const path = `${basePath}/${adapter.getDiskFileName('base')}`

    await assert.rejects(
      writeHbdDisk(adapter, path, new MockDisk(1, [0], 0x11), {
        validator: async () => {
          throw new Error('boom')
        },
      }),
      /boom/
    )

    // `data/` itself is shared with the other disks of the directory
    assert.deepEqual(await handler.list(basePath, { ignoreMissing: true }), ['data'])
    assert.deepEqual(await handler.list(`${basePath}/data`, { ignoreMissing: true }), [])
    assert.deepEqual(await listBlockStore(), [])
  })
})

// IncrementalRemote runner when source and targets use the same compression: the blocks are copied as stored
describe('RemoteAdapter raw blocks copy', { concurrency: 1 }, () => {
  // copy a disk the way the IncrementalRemote runner does, and check the target content
  async function copyAndCheck(adapter, sourcePath, { rawBlocksCompression, expectedCompression }) {
    const targetPath = `${basePath}/${adapter.getDiskFileName('target')}`
    const source = await adapter._createVhdDisk(handler, sourcePath, { useChain: false, rawBlocksCompression })
    await adapter.writeDisk(targetPath, source, {
      validator: tmpPath => checkDisk(handler, tmpPath),
      uuid: uniqueIdBuffer(),
    })

    await Disposable.use(openVhd(handler, targetPath), async vhd => {
      assert.equal(vhd.compressionType, expectedCompression)
      await vhd.readBlockAllocationTable()
      assert.ok(vhd.containsBlock(0))
      assert.ok(!vhd.containsBlock(1))
      const { data } = await vhd.readBlock(2)
      assert.ok(
        data.every(byte => byte === 0x42),
        'block 2 should contain the source disk data'
      )
    })
  }

  for (const compression of ['brotli', 'gzip', 'none']) {
    test(`${compression}: a disk read with the same compression is copied as stored, readable and identical`, async () => {
      const adapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: compression })
      const sourcePath = `${basePath}/${adapter.getDiskFileName('source')}`
      await adapter.writeDisk(sourcePath, new MockDisk(3, [0, 2], 0x42), { uuid: uniqueIdBuffer() })

      const source = await adapter._createVhdDisk(handler, sourcePath, {
        useChain: false,
        rawBlocksCompression: compression,
      })
      const block = await source.readBlock(2)
      await source.close()
      assert.equal(block.compression, compression)
      if (compression !== 'none') {
        assert.ok(block.data.length < 2 * 1024 * 1024, 'the block should be read compressed')
      }

      await copyAndCheck(adapter, sourcePath, { rawBlocksCompression: compression, expectedCompression: compression })
    })
  }

  test('a disk written before a compression change is read normally and copied', async () => {
    const gzipAdapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'gzip' })
    const sourcePath = `${basePath}/${gzipAdapter.getDiskFileName('source')}`
    await gzipAdapter.writeDisk(sourcePath, new MockDisk(3, [0, 2], 0x42), { uuid: uniqueIdBuffer() })
    await handler.forget()

    const brotliAdapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'brotli' })
    const source = await brotliAdapter._createVhdDisk(handler, sourcePath, {
      useChain: false,
      rawBlocksCompression: 'brotli',
    })
    const block = await source.readBlock(2)
    await source.close()
    assert.equal(block.compression, undefined)
    assert.equal(block.data.length, 2 * 1024 * 1024)

    await copyAndCheck(brotliAdapter, sourcePath, { rawBlocksCompression: 'brotli', expectedCompression: 'brotli' })
  })

  test('a VHD file written before the switch to VHD directories is read normally and copied', async () => {
    const fileAdapter = await getAdapter({ useVhdDirectory: false })
    const sourcePath = `${basePath}/${fileAdapter.getDiskFileName('source')}`
    await fileAdapter.writeDisk(sourcePath, new MockDisk(3, [0, 2], 0x42), { uuid: uniqueIdBuffer() })
    await handler.forget()

    const directoryAdapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'brotli' })
    await copyAndCheck(directoryAdapter, sourcePath, { rawBlocksCompression: 'brotli', expectedCompression: 'brotli' })
  })

  // blocks as read from a VHD directory using `compression`, without their real content: only the checks are tested
  class MockCompressedDisk extends MockDisk {
    #compression
    constructor(compression, ...args) {
      super(...args)
      this.#compression = compression
    }

    async readBlock(index) {
      return { ...(await super.readBlock(index)), compression: this.#compression }
    }
  }

  test('a VHD directory target refuses blocks compressed differently', async () => {
    const adapter = await getAdapter({ useVhdDirectory: true, remoteCompressionType: 'brotli' })
    await assert.rejects(
      adapter.writeDisk(
        `${basePath}/${adapter.getDiskFileName('target')}`,
        new MockCompressedDisk('gzip', 1, [0], 0x42),
        {
          uuid: uniqueIdBuffer(),
        }
      ),
      /can't write a gzip compressed block 0/
    )
  })
})

describe('RemoteAdapter#cleanVm() with a signal', { concurrency: 1 }, () => {
  const strayFile = `${rootPath}/stray.xva`

  async function prepare() {
    const adapter = await getAdapter()
    const timestamp = Date.now()
    await writeFullBackup(adapter, timestamp)
    // the xva of the backup, without it a clean removes the backup as incomplete
    await handler.writeFile(`${rootPath}/${formatFilenameDate(timestamp)}.xva`, 'xva')
    // an orphan that a clean with `remove` deletes
    await handler.writeFile(strayFile, 'not a backup')
    return adapter
  }

  test('removes nothing and rejects with the abort reason once the signal is aborted', async () => {
    const adapter = await prepare()
    const controller = new AbortController()
    controller.abort()

    await assert.rejects(adapter.cleanVm(rootPath, { remove: true, lock: false, signal: controller.signal }), {
      name: 'AbortError',
    })

    assert.ok((await listVmDir()).includes('stray.xva'), 'the orphan is left to the next clean')
  })

  test('the next clean, without a signal, removes what the aborted one left', async () => {
    const adapter = await prepare()
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(adapter.cleanVm(rootPath, { remove: true, lock: false, signal: controller.signal }))

    await adapter.cleanVm(rootPath, { remove: true, lock: false })

    assert.ok(!(await listVmDir()).includes('stray.xva'))
    assert.equal((await adapter.listVmBackups(vmUuid)).length, 1, 'the backup is still listed')
  })
})
