import { test } from 'node:test'
import { strict as assert } from 'node:assert'

import tmp from 'tmp'
import fs from 'fs-extra'
import * as uuid from 'uuid'
import { getHandler } from '@xen-orchestra/fs'
import { pFromCallback } from 'promise-toolbox'
import { VHDFOOTER, VHDHEADER } from '../tests.fixtures.mjs'
import { VhdFile, Constants, VhdDirectory, VhdAbstract } from 'vhd-lib'
import { RemoteVhdDisk } from './RemoteVhdDisk.mjs'
import { RemoteVhdDiskChain } from './RemoteVhdDiskChain.mjs'
import { dirname, basename } from 'node:path'
import { rimraf } from 'rimraf'
import { MergeRemoteDisk } from './MergeRemoteDisk.mjs'
import { resolveVhdAlias } from 'vhd-lib/aliases.js'
import { normalize, relativeFromFile } from '@xen-orchestra/fs/path'
import { openDiskChain } from './openDiskChain.mjs'

const { beforeEach, afterEach, describe } = test

let tempDir, handler, jobId, vdiId, basePath, relativePath
const rootPath = 'xo-vm-backups/VMUUID'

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
  handler = getHandler({ url: `file://${tempDir}` })
  await handler.sync()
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

async function generateVhd(path, opts = {}) {
  let vhd

  let dataPath = path
  if (opts.useAlias) {
    await handler.mkdir(dirname(path) + '/data/')
    dataPath = dirname(path) + '/data/' + basename(path)
  }
  if (opts.mode === 'directory') {
    await handler.mkdir(dataPath)
    vhd = new VhdDirectory(handler, dataPath)
  } else {
    const fd = await handler.openFile(dataPath, 'wx')
    vhd = new VhdFile(handler, fd)
  }

  vhd.header = { ...VHDHEADER, ...opts.header }
  vhd.footer = { ...VHDFOOTER, ...opts.footer, uuid: uniqueIdBuffer() }

  if (vhd.header.parentUuid) {
    vhd.footer.diskType = Constants.DISK_TYPES.DIFFERENCING
  } else {
    vhd.footer.diskType = Constants.DISK_TYPES.DYNAMIC
  }

  if (opts.useAlias === true) {
    await VhdAbstract.createAlias(handler, path + '.alias.vhd', dataPath)
  }

  if (opts.blocks) {
    for (const blockId of opts.blocks) {
      await vhd.writeEntireBlock({ id: blockId, buffer: Buffer.alloc(2 * 1024 * 1024 + 512, blockId) })
    }
  }
  await vhd.writeBlockAllocationTable()
  await vhd.writeHeader()
  await vhd.writeFooter()
  if (opts.mode === 'directory' && opts.writeSize !== false) {
    await vhd.saveSize()
  }
  return vhd
}

/**
 * RemoteVhdDisk
 */
describe('tests RemoteVhdDisk', { concurrency: 1 }, () => {
  test('RemoteVhdDisk should read block', async () => {
    // Create VHD disk
    await generateVhd(`${basePath}/disk.vhd`, { blocks: [0, 1] })

    const disk = new RemoteVhdDisk({ handler, path: `${basePath}/disk.vhd` })

    await disk.init({ force: false })

    const readBlock = await disk.readBlock(1)

    assert.equal(readBlock.data.length, 2097152, 'block should be readable')
  })

  test('RemoteVhdDisk should write block', async () => {
    // Create VHD disk
    await generateVhd(`${basePath}/disk.vhd`, { blocks: [0, 1] })

    const disk = new RemoteVhdDisk({ handler, path: `${basePath}/disk.vhd` })

    await disk.init({ force: false })

    const blockId = 2
    await disk.writeBlock({ index: blockId, data: Buffer.alloc(2 * 1024 * 1024, blockId) })
    const readBlock = await disk.readBlock(blockId)

    assert.equal(readBlock.data.length, 2097152, 'block should be readable')
  })

  test('RemoteVhdDisk should read block on VHD directory', async () => {
    // Create VHD disk
    await generateVhd(`${basePath}/directory.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })

    const directory = new RemoteVhdDisk({ handler, path: `${basePath}/directory.vhd.alias.vhd` })

    await directory.init({ force: false })

    const readBlock = await directory.readBlock(1)

    assert.equal(readBlock.data.length, 2097152, 'block should be readable')
  })

  test('RemoteVhdDisk should write block on VHD directory', async () => {
    // Create VHD disk
    await generateVhd(`${basePath}/directory.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })

    const directory = new RemoteVhdDisk({ handler, path: `${basePath}/directory.vhd.alias.vhd` })

    await directory.init({ force: false })

    const blockId = 2
    await directory.writeBlock({ index: blockId, data: Buffer.alloc(2 * 1024 * 1024, blockId) })
    const readBlock = await directory.readBlock(blockId)

    assert.equal(readBlock.data.length, 2097152, 'block should be readable')
  })

  test('RemoteVhdDisk should not support non alias VHD directory', async () => {
    // Create VHD directory
    await generateVhd(`${basePath}/directory.vhd`, { blocks: [0, 1], mode: 'directory' })

    const directory = new RemoteVhdDisk({ handler, path: `${basePath}/directory.vhd` })

    try {
      await directory.init({ force: true })
    } catch (err) {
      assert.strictEqual(
        err.code,
        'NOT_SUPPORTED',
        'Initializing a vhd directory without using alias should raise a not supported error'
      )
      return
    }

    assert.strictEqual(
      true,
      false,
      'Initializing a vhd directory without using alias should raise a not supported error'
    )
  })

  test('RemoteVhdDisk closes disk on init error', async () => {
    // Create VHD disk
    await generateVhd(`${basePath}/disk.vhd`, { blocks: [0] })

    const disk = new RemoteVhdDisk({ handler, path: `${basePath}/disk.vhd` })

    // Override the disk close method to monitor its execution
    let diskClosed = false
    const originalClose = disk.close.bind(disk)
    disk.close = async () => {
      diskClosed = true
      await originalClose()
    }

    // Make isDirectory throw an error to simulate init failure
    disk.isDirectory = async () => {
      throw new Error('simulated write error')
    }

    // Run init and expect it to throw
    let threw = false
    try {
      await disk.init()
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated write error')
    }

    assert.equal(threw, true, 'merge should throw')
    assert.equal(diskClosed, true, 'disk disk should be closed on error')
  })
})

/**
 * RemoteVhdDiskChain
 */
describe('tests RemoteVhdDiskChain', { concurrency: 1 }, () => {
  test('RemoteVhdDiskChain should read block', async () => {
    // Create parent and child VHDs
    const chainParent = await generateVhd(`${basePath}/parent.vhd`, { blocks: [0] })
    const chainChild = await generateVhd(`${basePath}/child.vhd`, {
      header: {
        parentUnicodeName: 'parent.vhd',
        parentUuid: chainParent.footer.uuid,
      },
      blocks: [1],
    })
    await generateVhd(`${basePath}/child_2.vhd`, {
      header: {
        parentUnicodeName: 'child.vhd',
        parentUuid: chainChild.footer.uuid,
      },
      blocks: [1],
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/parent.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })
    const child_2 = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd` })
    const diskChain = new RemoteVhdDiskChain({ handler, disks: [parent, child, child_2] })

    await diskChain.init({ force: false })

    const readBlock = await diskChain.readBlock(1)

    assert.equal(readBlock.data.length, 2097152, 'block should be readable')
  })

  test('RemoteVhdDiskChain should read block on VHD directory', async () => {
    // Create parent and child VHD directories
    const chainParent = await generateVhd(`${basePath}/parent.vhd`, { blocks: [0], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, {
      header: {
        parentUnicodeName: 'parent.vhd',
        parentUuid: chainParent.footer.uuid,
      },
      blocks: [1],
      mode: 'directory',
      useAlias: true,
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/parent.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    const directoryChain = new RemoteVhdDiskChain({ handler, disks: [parent, child] })

    await directoryChain.init({ force: false })

    const readBlock = await directoryChain.readBlock(1)

    assert.equal(readBlock.data.length, 2097152, 'block should be readable')
  })

  test('RemoteVhdDiskChain should closes disks on init error', async () => {
    // Create parent and child VHDs
    const chainParent = await generateVhd(`${basePath}/parent.vhd`, { blocks: [0] })
    await generateVhd(`${basePath}/child.vhd`, {
      header: {
        parentUnicodeName: 'parent.vhd',
        parentUuid: chainParent.footer.uuid,
      },
      blocks: [1],
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/parent.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })
    const diskChain = new RemoteVhdDiskChain({ handler, disks: [parent, child] })

    // Override the disks close method to monitor their execution
    let parentClosed = false
    const originalParentClose = parent.close.bind(parent)
    parent.close = async () => {
      parentClosed = true
      await originalParentClose()
    }
    let childClosed = false
    const originalChildClose = child.close.bind(child)
    child.close = async () => {
      childClosed = true
      await originalChildClose()
    }

    // Make isDifferencing throw an error to simulate init failure of the child disk
    child.isDifferencing = () => {
      throw new Error('simulated write error')
    }

    // Run init and expect it to throw
    let threw = false
    try {
      await diskChain.init({ force: false })
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated write error')
    }

    assert.equal(threw, true, 'merge should throw')
    assert.equal(parentClosed, true, 'parent disk should be closed on error')
    assert.equal(childClosed, true, 'child disk should be closed on error')
  })

  test('RemoteVhdDiskChain should not support non differencing VHD chain children', async () => {
    // Create VHD chain
    await generateVhd(`${basePath}/disk_1.vhd`, { blocks: [2] })
    await generateVhd(`${basePath}/disk_2.vhd`, { blocks: [3] })

    const disk1 = new RemoteVhdDisk({ handler, path: `${basePath}/disk_1.vhd` })
    const disk2 = new RemoteVhdDisk({ handler, path: `${basePath}/disk_2.vhd` })
    const diskChain = new RemoteVhdDiskChain({ handler, disks: [disk1, disk2] })

    try {
      await diskChain.init({ force: true })
    } catch (err) {
      assert.strictEqual(err.code, 'NOT_SUPPORTED', "Can't init vhd directory with non differencing child disks")
      return
    }
    assert.strictEqual(true, false, "Can't init vhd directory with non differencing child disks")
  })
})

/**
 * RemoteVhdDiskChain read while a merge moves blocks
 */
describe('tests RemoteVhdDiskChain reading blocks moved by a merge', { concurrency: 1 }, () => {
  const FULL_BLOCK_SIZE = 2 * 1024 * 1024 + 512

  // ancestor [0, 1] <- child_1 [2, 5] <- child_2 [3, 5], all VHD directories behind aliases, as backups are stored
  // block 5 of child_2 is filled with 0xff: a stale copy, filled with 5, stays in child_1
  async function generateAliasChain() {
    const ancestor = await generateVhd(`${basePath}/ancestor.vhd`, {
      blocks: [0, 1],
      mode: 'directory',
      useAlias: true,
    })
    const child1 = await generateVhd(`${basePath}/child_1.vhd`, {
      header: { parentUnicodeName: 'ancestor.vhd.alias.vhd', parentUuid: ancestor.footer.uuid },
      blocks: [2, 5],
      mode: 'directory',
      useAlias: true,
    })
    await generateVhd(`${basePath}/child_2.vhd`, {
      header: { parentUnicodeName: 'child_1.vhd.alias.vhd', parentUuid: child1.footer.uuid },
      blocks: [3, 5],
      mode: 'directory',
      useAlias: true,
    })
    await handler.writeFile(`${basePath}/data/child_2.vhd/blocks/0/5`, Buffer.alloc(FULL_BLOCK_SIZE, 0xff), {
      flags: 'w',
    })
  }

  // what MergeRemoteDisk leaves on the remote while it moves the blocks of [ancestor, ...children]
  async function writeRunningMergeState(children) {
    const statePath = `${basePath}/.ancestor.vhd.alias.vhd.merge.json`
    const chain = [`${basePath}/ancestor.vhd.alias.vhd`, ...children.map(child => `${basePath}/${child}.alias.vhd`)]
    await handler.writeFile(
      statePath,
      JSON.stringify({
        step: 'mergeBlocks',
        currentBlock: 0,
        mergedDataSize: 0,
        child: {},
        parent: {},
        chain: chain.map(path => relativeFromFile(statePath, path)),
      })
    )
  }

  function moveBlockToAncestor(child, blockId) {
    return handler.rename(
      `${basePath}/data/${child}/blocks/0/${blockId}`,
      `${basePath}/data/ancestor.vhd/blocks/0/${blockId}`
    )
  }

  async function assertBlockFilledWith(chain, blockId, fill) {
    const { data } = await chain.readBlock(blockId)
    assert.equal(data.length, 2 * 1024 * 1024)
    assert.equal(data[0], fill, `block ${blockId} should be filled with ${fill}`)
    assert.equal(data[data.length - 1], fill, `block ${blockId} should be filled with ${fill}`)
  }

  test('reads the blocks a running merge moved to its ancestor, not a stale copy of an intermediate disk', async () => {
    await generateAliasChain()
    const chain = await openDiskChain({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    try {
      await assertBlockFilledWith(chain, 5, 0xff)

      await writeRunningMergeState(['child_1.vhd', 'child_2.vhd'])
      await moveBlockToAncestor('child_2.vhd', 3)
      await moveBlockToAncestor('child_2.vhd', 5)

      await assertBlockFilledWith(chain, 3, 3)
      await assertBlockFilledWith(chain, 5, 0xff)
      // not moved yet
      await assertBlockFilledWith(chain, 2, 2)
      await assertBlockFilledWith(chain, 0, 0)
    } finally {
      await chain.close()
    }
  })

  test('finds the ancestor of a running merge above the root of the chain', async () => {
    await generateAliasChain()
    const chain = await openDiskChain({
      handler,
      path: `${basePath}/child_2.vhd.alias.vhd`,
      until: normalize(`${basePath}/ancestor.vhd.alias.vhd`),
    })
    try {
      await writeRunningMergeState(['child_1.vhd', 'child_2.vhd'])
      await moveBlockToAncestor('child_2.vhd', 3)
      await moveBlockToAncestor('child_1.vhd', 2)

      await assertBlockFilledWith(chain, 3, 3)
      await assertBlockFilledWith(chain, 2, 2)
    } finally {
      await chain.close()
    }
  })

  test('reads the blocks from the disk a finished merge left', async () => {
    await generateAliasChain()
    const chain = await openDiskChain({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    try {
      await assertBlockFilledWith(chain, 3, 3)

      const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
      const child1 = new RemoteVhdDisk({ handler, path: `${basePath}/child_1.vhd.alias.vhd` })
      const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
      const childDiskChain = new RemoteVhdDiskChain({ handler, disks: [child1, child2] })
      await parent.init({ force: false })
      await childDiskChain.init({ force: false })
      await new MergeRemoteDisk(handler, { removeUnused: true }).merge(parent, childDiskChain)
      await parent.close()
      await childDiskChain.close()
      assert.deepEqual(await handler.list(basePath), ['child_2.vhd.alias.vhd', 'data'])
      assert.deepEqual(await handler.list(`${basePath}/data`), ['ancestor.vhd'])

      // child_1 is gone with its alias, child_2's alias now points to the merged disk
      await assertBlockFilledWith(chain, 2, 2)
      await assertBlockFilledWith(chain, 3, 3)
      await assertBlockFilledWith(chain, 5, 0xff)
      await assertBlockFilledWith(chain, 0, 0)
    } finally {
      await chain.close()
    }
  })

  test('RemoteVhdDisk alone reads its blocks moved by a running merge, then from the disk the merge left', async () => {
    await generateAliasChain()
    const disk = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    await disk.init({ force: false })
    try {
      await writeRunningMergeState(['child_1.vhd', 'child_2.vhd'])
      await moveBlockToAncestor('child_2.vhd', 5)
      await assertBlockFilledWith(disk, 5, 0xff)
      await assertBlockFilledWith(disk, 3, 3)

      // the merge ends: child_2 keeps only its alias, pointing to the merged ancestor
      await moveBlockToAncestor('child_2.vhd', 3)
      await handler.unlink(`${basePath}/.ancestor.vhd.alias.vhd.merge.json`)
      await handler.rmtree(`${basePath}/data/child_2.vhd`)
      await handler.unlink(`${basePath}/child_2.vhd.alias.vhd`)
      await VhdAbstract.createAlias(handler, `${basePath}/child_2.vhd.alias.vhd`, `${basePath}/data/ancestor.vhd`)
      await assertBlockFilledWith(disk, 3, 3)
      await assertBlockFilledWith(disk, 5, 0xff)
    } finally {
      await disk.close()
    }
  })

  // the cleanup of a merge removes the children (data and aliases), recreates the alias of the last one towards the
  // ancestor's data, removes the ancestor's alias, then the state file
  async function moveEveryBlockToAncestor() {
    for (const [child, blockIds] of [
      ['child_1.vhd', [2, 5]],
      ['child_2.vhd', [3, 5]],
    ]) {
      for (const blockId of blockIds) {
        await moveBlockToAncestor(child, blockId)
      }
    }
  }

  test('reads from the ancestor while the children are removed and their alias not yet recreated', async () => {
    await generateAliasChain()
    const chain = await openDiskChain({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    try {
      await writeRunningMergeState(['child_1.vhd', 'child_2.vhd'])
      await moveEveryBlockToAncestor()
      for (const child of ['child_1.vhd', 'child_2.vhd']) {
        await handler.rmtree(`${basePath}/data/${child}`)
        await handler.unlink(`${basePath}/${child}.alias.vhd`)
      }

      // the last disk of the chain has no alias anymore: the ancestor comes from the state file
      await assertBlockFilledWith(chain, 3, 3)
      await assertBlockFilledWith(chain, 5, 0xff)
      // an intermediate one too
      await assertBlockFilledWith(chain, 2, 2)
    } finally {
      await chain.close()
    }
  })

  test('reads from the retargeted alias while the ancestor alias is removed and the state file not yet', async () => {
    await generateAliasChain()
    const chain = await openDiskChain({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    try {
      await writeRunningMergeState(['child_1.vhd', 'child_2.vhd'])
      await moveEveryBlockToAncestor()
      for (const child of ['child_1.vhd', 'child_2.vhd']) {
        await handler.rmtree(`${basePath}/data/${child}`)
        await handler.unlink(`${basePath}/${child}.alias.vhd`)
      }
      await VhdAbstract.createAlias(handler, `${basePath}/child_2.vhd.alias.vhd`, `${basePath}/data/ancestor.vhd`)
      await handler.unlink(`${basePath}/ancestor.vhd.alias.vhd`)

      // the ancestor named by the state file cannot be opened: the retargeted alias of the last disk is enough
      await assertBlockFilledWith(chain, 3, 3)
      await assertBlockFilledWith(chain, 5, 0xff)
      // an intermediate one has neither: its survivor reads through its retargeted alias
      await assertBlockFilledWith(chain, 2, 2)
    } finally {
      await chain.close()
    }
  })

  test('fails on a block missing without a merge', async () => {
    await generateAliasChain()
    const chain = await openDiskChain({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    try {
      await handler.unlink(`${basePath}/data/child_2.vhd/blocks/0/3`)
      // the error of the read itself, not one of the lookups of a merge
      await assert.rejects(chain.readBlock(3), error => {
        assert.equal(error.code, 'ENOENT')
        assert.ok(error.path.endsWith('/data/child_2.vhd/blocks/0/3'), error.path)
        assert.equal(error.cause, undefined)
        return true
      })
      // still readable, the chain does not swallow the error
      await assertBlockFilledWith(chain, 2, 2)
    } finally {
      await chain.close()
    }
  })
})

/**
 * MergeRemoteDisk
 */
describe('tests MergeRemoteDisk', { concurrency: 1 }, () => {
  test('MergeRemoteDisk merges a simple ancestor VHD + child VHD', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1] })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3] })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.equal(result.finalSizeOnDisk, await handler.getSizeOnDisk(`${basePath}/child.vhd`))

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')
    assert.equal(result.isDifferencing, false, 'the merged disk should not be differencing, like its parent')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child.vhd'])

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('MergeRemoteDisk merges into a differencing parent a disk which stays differencing', async () => {
    // the parent has its own parent: merging its child into it does not make it a full disk
    await generateVhd(`${basePath}/ancestor.vhd`, {
      header: { parentUnicodeName: 'grandAncestor.vhd', parentUuid: uniqueIdBuffer() },
      blocks: [0, 1],
    })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3] })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

    await parent.init()
    await child.init()

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.equal(result.isDifferencing, true)
  })

  test('MergeRemoteDisk merges a simple ancestor VHD + child VHD chain', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor and children VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1] })
    const chainChild1 = await generateVhd(`${basePath}/child_1.vhd`, { blocks: [2] })
    const chainChild2 = await generateVhd(`${basePath}/child_2.vhd`, {
      header: {
        parentUnicodeName: 'child_1.vhd',
        parentUuid: chainChild1.footer.uuid,
      },
      blocks: [3],
    })
    await generateVhd(`${basePath}/child_3.vhd`, {
      header: {
        parentUnicodeName: 'child_2.vhd',
        parentUuid: chainChild2.footer.uuid,
      },
      blocks: [4],
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child1 = new RemoteVhdDisk({ handler, path: `${basePath}/child_1.vhd` })
    const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd` })
    const child3 = new RemoteVhdDisk({ handler, path: `${basePath}/child_3.vhd` })
    const childDiskChain = new RemoteVhdDiskChain({ handler, disks: [child1, child2, child3] })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child1.init({ force: isResumingMerge })
    await child2.init({ force: isResumingMerge })
    await child3.init({ force: isResumingMerge })
    await childDiskChain.init({ force: isResumingMerge })

    const expectedIndexes = parent
      .getBlockIndexes()
      .concat(child1.getBlockIndexes())
      .concat(child2.getBlockIndexes())
      .concat(child3.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, childDiskChain)

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child_3.vhd']) // TODO: Check that it's the correct child that is remaining.

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('MergeRemoteDisk merges an alias ancestor VHD + alias child VHD', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: true })
    await child.init({ force: true })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child.vhd.alias.vhd', 'data'])

    const remainingDatas = await handler.list(basePath + '/data')
    assert.deepEqual(remainingDatas, ['ancestor.vhd'])

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('MergeRemoteDisk merges an alias ancestor VHD + alias child VHD chain', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor VHD
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], useAlias: true })

    // Create child VHD chain
    const chainParent = await generateVhd(`${basePath}/child_1.vhd`, { blocks: [2], useAlias: true })
    await generateVhd(`${basePath}/child_2.vhd`, {
      header: {
        parentUnicodeName: 'child_1.vhd',
        parentUuid: chainParent.footer.uuid,
      },
      blocks: [3],
      useAlias: true,
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child1 = new RemoteVhdDisk({ handler, path: `${basePath}/child_1.vhd.alias.vhd` })
    const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd.alias.vhd` })
    const childDiskChain = new RemoteVhdDiskChain({ handler, disks: [child1, child2] })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child1.init({ force: isResumingMerge })
    await child2.init({ force: isResumingMerge })
    await childDiskChain.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child1.getBlockIndexes()).concat(child2.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, childDiskChain)

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child_2.vhd.alias.vhd', 'data'])

    const remainingDatas = await handler.list(basePath + '/data')
    assert.deepEqual(remainingDatas, ['ancestor.vhd'])

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('MergeRemoteDisk merges an alias ancestor VHD + child VHD', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3] })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child.vhd', 'data'])

    const remainingDatas = await handler.list(basePath + '/data')
    assert.deepEqual(remainingDatas, ['ancestor.vhd'])

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('MergeRemoteDisk merges an ancestor VHD + alias child VHD', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1] })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child.vhd.alias.vhd', 'data'])

    // the ancestor is a plain file: it has been moved under `data` to be the target of the alias
    const remainingDatas = await handler.list(basePath + '/data')
    assert.deepEqual(remainingDatas, ['ancestor.vhd'])

    const aliasPath = `${basePath}/child.vhd.alias.vhd`
    const dataPath = `${basePath}/data/ancestor.vhd`
    assert.equal(normalize(await resolveVhdAlias(handler, aliasPath)), normalize(dataPath))
    assert.equal(
      result.finalSizeOnDisk,
      (await handler.getSizeOnDisk(dataPath)) + (await handler.getSizeOnDisk(aliasPath))
    )

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')

    // the merged data are readable through the alias
    const merged = new RemoteVhdDisk({ handler, path: aliasPath })
    await merged.init()
    try {
      const { data } = await merged.readBlock(2)
      assert.ok(
        data.every(byte => byte === 2),
        'block 2 should come from the child'
      )
    } finally {
      await merged.close()
    }
  })

  test('MergeRemoteDisk merges a alias ancestor VHD directory + alias child VHD directory', async () => {
    let progressCalls = 0
    const onProgress = () => {
      progressCalls++
    }

    // Create ancestor and child VHD directories
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], mode: 'directory', useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { onProgress, removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.ok(result.finalSizeOnDisk > 0, 'merged disks should have non-zero size')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')
    assert.ok(progressCalls > 0, 'onProgress should have been called')

    // Check that ancestor was renamed to child
    const remainingDisks = await handler.list(basePath)
    assert.deepEqual(remainingDisks, ['child.vhd.alias.vhd', 'data'])

    const remainingDatas = await handler.list(basePath + '/data')
    assert.deepEqual(remainingDatas, ['ancestor.vhd'])

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')

    const ancestorData = await handler.list(`${basePath}/data/ancestor.vhd`)
    assert.ok(ancestorData.length > 0, 'ancestor.vhd directory should contain blocks')
  })

  test('MergeRemoteDisk closes disks on error', async () => {
    // Create parent and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0] })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [1] })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    // Override the disks close method to monitor their execution
    let parentClosed = false
    let childClosed = false
    const originalParentClose = parent.close.bind(parent)
    parent.close = async () => {
      parentClosed = true
      await originalParentClose()
    }
    const originalChildClose = child.close.bind(child)
    child.close = async () => {
      childClosed = true
      await originalChildClose()
    }

    // Make writeBlock throw an error to simulate failure
    parent.writeBlock = async () => {
      throw new Error('simulated write error')
    }

    // Run merge and expect it to throw
    let threw = false
    try {
      await mergeRemoteDisk.merge(parent, child)
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated write error')
    }

    assert.equal(threw, true, 'merge should throw')
    assert.equal(parentClosed, true, 'parent disk should be closed on error')
    assert.equal(childClosed, true, 'child disk should be closed on error')
  })

  // A block still in flight once the merge has failed would move its data and rewrite the merge state while the next
  // merge reads it
  test('MergeRemoteDisk waits for the blocks in flight before failing', async () => {
    // two VHD directories: their blocks are merged concurrently
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [1, 2], mode: 'directory', useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    await parent.init()
    await child.init()

    let releaseFirstBlock
    const firstBlockReleased = new Promise(resolve => {
      releaseFirstBlock = resolve
    })
    let blockInFlight = false
    let calls = 0
    const originalMergeBlock = parent.mergeBlock.bind(parent)
    parent.mergeBlock = async (childDisk, index, isResumingMerge) => {
      if (++calls === 2) {
        // released after the microtasks of the failure: `merge()` would close the disks in between if it did not
        // wait for the first block
        setImmediate(releaseFirstBlock)
        throw new Error('simulated write error')
      }
      blockInFlight = true
      try {
        await firstBlockReleased
        return await originalMergeBlock(childDisk, index, isResumingMerge)
      } finally {
        blockInFlight = false
      }
    }

    let blockInFlightAtClose
    const originalParentClose = parent.close.bind(parent)
    parent.close = async () => {
      blockInFlightAtClose = blockInFlight
      await originalParentClose()
    }

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })
    await assert.rejects(mergeRemoteDisk.merge(parent, child), { message: 'simulated write error' })

    assert.equal(calls, 2)
    assert.equal(blockInFlightAtClose, false, 'the disks are closed once the block in flight has settled')
  })

  test('mergeRemoteDisk resumes after interruption', async () => {
    // Create parent and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1] })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3, 4, 5, 6, 7, 8, 9, 10] })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true, writeStateDelay: 0 })

    let isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    // Track write progress
    let blocksWritten = 0
    const originalWriteBlock = parent.writeBlock.bind(parent)

    // Make writeBlock fail on the second block
    parent.writeBlock = async diskBlock => {
      if (blocksWritten === 5) {
        throw new Error('simulated interruption')
      }
      blocksWritten++
      return originalWriteBlock(diskBlock)
    }

    // First merge attempt should throw
    let threw = false
    try {
      await mergeRemoteDisk.merge(parent, child)
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated interruption')
    }
    assert.equal(threw, true, 'merge should throw on simulated interruption')

    // Verify that state file exists
    assert.ok(
      (await handler.list(dirname(parent.getPath()))).includes(`.${basename(parent.getPath())}.merge.json`),
      'merge state file should exist after failure'
    )

    // Recreate new remoteDisks to simulate a new operation
    const parent2 = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(isResumingMerge, 'merge is resuming')

    await parent2.init({ force: isResumingMerge })
    await child2.init({ force: isResumingMerge })

    const originalWriteBlock2 = parent2.writeBlock.bind(parent2)

    // Make writeBlock fail on the second block
    parent2.writeBlock = async diskBlock => {
      blocksWritten++
      return originalWriteBlock2(diskBlock)
    }

    // Resume merge
    const result = await mergeRemoteDisk.merge(parent2, child2)

    // Verify merge completed
    assert.ok(result.finalSizeOnDisk > 0, 'final disk size should be > 0')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')

    // Verify state file removed after successful resume
    assert.equal(
      (await handler.list(dirname(parent2.getPath()))).includes(`.${basename(parent2.getPath())}.merge.json`),
      false,
      'merge state file should be removed after successful resume'
    )

    // Verify all blocks present in parent
    const parentIndexes = parent2.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('mergeRemoteDisk resumes after interruption with VHD directory', async () => {
    // Track write progress
    let blocksWritten = 0

    // Create parent and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], useAlias: true, mode: 'directory' })
    await generateVhd(`${basePath}/child.vhd`, {
      blocks: [2, 3, 4, 5, 6, 7, 8, 9, 10],
      useAlias: true,
      mode: 'directory',
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, {
      removeUnused: true,
      writeStateDelay: 0,
      mergeBlockConcurrency: 4,
    })

    let isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResumingMerge, 'merge is not resuming')

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const expectedIndexes = parent.getBlockIndexes().concat(child.getBlockIndexes())

    const originalMergeBlock = parent.mergeBlock.bind(parent)

    // Make writeBlock fail on the second block
    parent.mergeBlock = async (disk, index, isResumingMerge) => {
      if (blocksWritten === 4) {
        throw new Error('simulated interruption')
      }
      blocksWritten++

      return originalMergeBlock(disk, index, isResumingMerge)
    }

    // First merge attempt should throw
    let threw = false
    try {
      await mergeRemoteDisk.merge(parent, child)
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated interruption')
    }
    assert.equal(threw, true, 'merge should throw on simulated interruption')

    // Verify that state file exists
    assert.ok(
      (await handler.list(dirname(parent.getPath()))).includes(`.${basename(parent.getPath())}.merge.json`),
      'merge state file should exist after failure'
    )

    // Recreate new remoteDisks to simulate a new operation
    const parent2 = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    assert.ok(isResumingMerge, 'merge is resuming')

    await parent2.init({ force: isResumingMerge })
    await child2.init({ force: isResumingMerge })

    const originalWriteBlock2 = parent2.writeBlock.bind(parent2)

    // Make writeBlock fail on the second block
    parent2.writeBlock = async diskBlock => {
      blocksWritten++
      return originalWriteBlock2(diskBlock)
    }

    // Resume merge
    const result = await mergeRemoteDisk.merge(parent2, child2)

    // Verify merge completed
    assert.strictEqual(result.finalSizeOnDisk, undefined, 'the size of a resumed merge is unknown')
    assert.ok(result.mergedDataSize > 0, 'merged data size should be > 0')

    // Verify state file removed after successful resume
    assert.equal(
      (await handler.list(dirname(parent2.getPath()))).includes(`.${basename(parent2.getPath())}.merge.json`),
      false,
      'merge state file should be removed after successful resume'
    )

    // Verify all blocks present in parent BAT
    const parentIndexes = parent2.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')

    // Verify all blocks actually present in parent
    for (const index of expectedIndexes) {
      const parentBlockPath = parent2.getBlockPath(index)

      let size
      try {
        size = await handler.getSize(parentBlockPath)
      } catch {
        assert.fail(`block ${index} is missing from parent directory`)
      }

      assert.ok(size >= parent2.getBlockSize(), `block ${index} complete`)
    }
  })

  test('mergeRemoteDisk writes chain to state file and resumes when child is a disk chain', async () => {
    const ancestorVhd = await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1] })
    const child1Vhd = await generateVhd(`${basePath}/child_1.vhd`, {
      header: { parentUnicodeName: 'ancestor.vhd', parentUuid: ancestorVhd.footer.uuid },
      blocks: [2],
    })
    await generateVhd(`${basePath}/child_2.vhd`, {
      header: { parentUnicodeName: 'child_1.vhd', parentUuid: child1Vhd.footer.uuid },
      blocks: [3],
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child1 = new RemoteVhdDisk({ handler, path: `${basePath}/child_1.vhd` })
    const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd` })
    const childDiskChain = new RemoteVhdDiskChain({ handler, disks: [child1, child2] })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true, writeStateDelay: 0 })

    assert.ok(!(await mergeRemoteDisk.isResuming(parent)), 'merge is not resuming')

    await parent.init({ force: false })
    await child1.init({ force: false })
    await child2.init({ force: false })
    await childDiskChain.init({ force: false })

    // Make writeBlock fail, the state file is already written
    parent.writeBlock = async () => {
      throw new Error('simulated interruption')
    }

    let threw = false
    try {
      await mergeRemoteDisk.merge(parent, childDiskChain)
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated interruption')
    }
    assert.equal(threw, true, 'merge should throw on simulated interruption')

    // State file must exist with full chain: parent first, then children, all as relative paths
    const stateFileName = `.ancestor.vhd.merge.json`
    assert.ok((await handler.list(basePath)).includes(stateFileName), 'merge state file should exist after failure')

    const stateContent = JSON.parse(await handler.readFile(`${basePath}/${stateFileName}`))
    assert.deepEqual(
      stateContent.chain,
      ['ancestor.vhd', 'child_1.vhd', 'child_2.vhd'],
      'state file must contain the full chain'
    )

    // Recreate new remoteDisks to simulate a new operation
    const parent2 = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child1b = new RemoteVhdDisk({ handler, path: `${basePath}/child_1.vhd` })
    const child2b = new RemoteVhdDisk({ handler, path: `${basePath}/child_2.vhd` })
    const childDiskChain2 = new RemoteVhdDiskChain({ handler, disks: [child1b, child2b] })

    assert.ok(await mergeRemoteDisk.isResuming(parent2), 'merge should be resuming')

    await parent2.init({ force: true })
    await child1b.init({ force: true })
    await child2b.init({ force: true })
    await childDiskChain2.init({ force: true })

    const result = await mergeRemoteDisk.merge(parent2, childDiskChain2)

    assert.ok(result.finalSizeOnDisk > 0, 'final disk size should be > 0')

    assert.equal(
      (await handler.list(basePath)).includes(stateFileName),
      false,
      'merge state file should be removed after successful resume'
    )

    // ancestor renamed to child_2.vhd (replacing it), child_1.vhd deleted
    assert.deepEqual(await handler.list(basePath), ['child_2.vhd'])

    // All blocks from the full chain must be present in the result
    assert.deepEqual(parent2.getBlockIndexes(), [0, 1, 2, 3], 'all blocks from the chain should be merged')
  })

  test('mergeRemoteDisk resumes when state has currentBlock = -1', async () => {
    // If the merge fails it will try to resume the merge at the lowest merging block - 1,
    // if block 0 was being merged at this time, the state file currentBlock will be set to -1
    // which is not a valid block id.

    const parentVhdPath = `${basePath}/parent.vhd`
    await generateVhd(parentVhdPath, { blocks: [1] })
    const parent = new RemoteVhdDisk({ handler, path: parentVhdPath })
    await parent.init({ force: false })

    const childVhdPath = `${basePath}/child.vhd`
    await generateVhd(childVhdPath, { blocks: [0] })
    const child = new RemoteVhdDisk({ handler, path: childVhdPath })
    await child.init({ force: false })

    // Fail after asyncEach completes
    parent.flushMetadata = async () => {
      throw new Error('simulated interruption')
    }

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { writeStateDelay: 0 })
    let threw = false
    try {
      await mergeRemoteDisk.merge(parent, child)
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated interruption')
    }
    assert.ok(threw, 'first merge attempt should throw on simulated interruption')

    const stateFileName = `.parent.vhd.merge.json`
    assert.ok((await handler.list(basePath)).includes(stateFileName), 'state file should exist after failure')

    // Resume with fresh instances
    const parent2 = new RemoteVhdDisk({ handler, path: parentVhdPath })
    await parent2.init({ force: true })
    const child2 = new RemoteVhdDisk({ handler, path: childVhdPath })
    await child2.init({ force: true })

    const mergeRemoteDisk2 = new MergeRemoteDisk(handler, { removeUnused: false })
    await mergeRemoteDisk2.merge(parent2, child2)

    const indexes = parent2.getBlockIndexes()
    assert.ok(indexes.includes(0), 'block 0 from child should be merged into parent')
    assert.ok(indexes.includes(1), 'block 1 from parent should remain')
  })

  test('mergeRemoteDisk merge a bigger child into a parent', async () => {
    const parentVhdPath = `${basePath}/parent.vhd`
    await generateVhd(parentVhdPath, { blocks: [0, 1] })
    const parent = new RemoteVhdDisk({ handler, path: parentVhdPath })
    await parent.init({ force: false })

    const childVhdPath = `${basePath}/child.vhd`
    await generateVhd(childVhdPath, {
      blocks: [0, 1, parent.getMaxBlockCount()],
      header: {
        maxTableEntries: parent.getMaxBlockCount() + 1,
      },
      footer: {
        originalSize: (parent.getMaxBlockCount() + 1) * parent.getBlockSize(),
        currentSize: (parent.getMaxBlockCount() + 1) * parent.getBlockSize(),
      },
    })
    const child = new RemoteVhdDisk({ handler, path: childVhdPath })
    await child.init({ force: false })

    const expectedIndexes = [...new Set([...parent.getBlockIndexes(), ...child.getBlockIndexes()])]

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })
    await mergeRemoteDisk.merge(parent, child)

    const parentIndexes = parent.getBlockIndexes()
    assert.deepEqual(parentIndexes, expectedIndexes, 'all child blocks should be merged into parent')
  })

  test('mergeRemoteDisk merge on a parent with a size computes the correct size', async () => {
    // Create ancestor and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], mode: 'directory', useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    assert.strictEqual(typeof (await parent.readSizeOnDisk()), 'number')

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.equal(
      result.finalSizeOnDisk,
      (await getFullSize(handler, `${basePath}/data/ancestor.vhd`)) +
        (await handler.getSizeOnDisk(`${basePath}/child.vhd.alias.vhd`))
    )

    const resultingDisk = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    await resultingDisk.init()

    assert.strictEqual(
      await resultingDisk.readSizeOnDisk(),
      await getFullSize(handler, `${basePath}/data/ancestor.vhd`)
    )
  })

  test('mergeRemoteDisk merge on a parent without a size has undefined size', async () => {
    // Create ancestor and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, {
      blocks: [0, 1],
      mode: 'directory',
      useAlias: true,
      writeSize: false,
    })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], mode: 'directory', useAlias: true, writeSize: false })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    assert.strictEqual(await parent.readSizeOnDisk(), undefined)

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.equal(result.finalSizeOnDisk, undefined)

    const resultingDisk = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    await resultingDisk.init()

    assert.strictEqual(await resultingDisk.readSizeOnDisk(), undefined)
  })

  test('mergeRemoteDisk merge on a parent with a size does not recompute it', async t => {
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [1, 2], mode: 'directory', useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    // listing and stating every block is what the stored size avoids
    const list = t.mock.method(handler, 'list')

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.equal(list.mock.callCount(), 0, 'the size should be updated, not recomputed')
    assert.equal(
      result.finalSizeOnDisk,
      (await getFullSize(handler, `${basePath}/data/ancestor.vhd`)) +
        (await handler.getSizeOnDisk(`${basePath}/child.vhd.alias.vhd`))
    )
  })

  // the size on disk is only informative: failing to measure it must not fail the merge
  for (const [failure, mockFailure] of [
    [
      'reading the size',
      (t, parent) =>
        t.mock.method(parent, 'readSizeOnDisk', async () => {
          throw new Error('read failure')
        }),
    ],
    [
      'saving the size',
      (t, parent) =>
        t.mock.method(parent, 'saveSizeOnDisk', async () => {
          throw new Error('save failure')
        }),
    ],
    [
      'measuring the alias',
      t => {
        const getSizeOnDisk = handler.getSizeOnDisk.bind(handler)
        t.mock.method(handler, 'getSizeOnDisk', async path => {
          if (path.endsWith('child.vhd.alias.vhd')) {
            throw new Error('stat failure')
          }
          return getSizeOnDisk(path)
        })
      },
    ],
  ]) {
    test(`mergeRemoteDisk merges and has undefined size when ${failure} fails`, async t => {
      await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
      await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], mode: 'directory', useAlias: true })

      const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
      const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

      const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

      await parent.init()
      await child.init()

      mockFailure(t, parent)

      const result = await mergeRemoteDisk.merge(parent, child)

      if (failure === 'saving the size') {
        // the size known in memory is still returned, but it is not stored
        assert.equal(typeof result.finalSizeOnDisk, 'number')
      } else {
        assert.equal(result.finalSizeOnDisk, undefined)
      }

      t.mock.restoreAll()

      const resultingDisk = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
      await resultingDisk.init()
      try {
        for (const blockId of [0, 1, 2, 3]) {
          assert.ok(resultingDisk.hasBlock(blockId), `block ${blockId} should be merged`)
        }
        if (failure !== 'measuring the alias') {
          assert.equal(await resultingDisk.readSizeOnDisk(), undefined, 'no valid size.json should be stored')
        }
      } finally {
        await resultingDisk.close()
      }
    })
  }

  test('mergeRemoteDisk merge on a parent with a stale size has undefined size', async () => {
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: [2, 3], mode: 'directory', useAlias: true })

    // like a merge done by a version which does not know size.json: a block is added and the footer takes the UUID
    // of the merged child, but size.json is not updated
    const { value: ancestor, dispose } = await VhdDirectory.open(handler, `${basePath}/data/ancestor.vhd`, {
      flags: 'r+',
    })
    try {
      await ancestor.readBlockAllocationTable()
      await ancestor.writeEntireBlock({ id: 4, buffer: Buffer.alloc(2 * 1024 * 1024 + 512, 4) })
      await ancestor.writeBlockAllocationTable()
      ancestor.footer.uuid = uniqueIdBuffer()
      await ancestor.writeFooter()
    } finally {
      await dispose()
    }

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })

    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)

    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    assert.strictEqual(await parent.readSizeOnDisk(), undefined, 'a stale size must not be trusted')

    const result = await mergeRemoteDisk.merge(parent, child)

    assert.equal(result.finalSizeOnDisk, undefined)

    const resultingDisk = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    await resultingDisk.init()

    assert.strictEqual(await resultingDisk.readSizeOnDisk(), undefined)
  })

  test('mergeRemoteDisk resumes after interruption has undefined size', async () => {
    // Create parent and child VHDs
    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, {
      blocks: [2, 3, 4, 5, 6, 7, 8, 9, 10],
      mode: 'directory',
      useAlias: true,
    })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true, writeStateDelay: 0 })

    let isResuming = await mergeRemoteDisk.isResuming(parent)

    assert.ok(!isResuming, 'merge is not resuming')

    await parent.init({ force: isResuming })
    await child.init({ force: isResuming })

    // Track merge progress
    let blocksMerged = 0
    const originalMergeBlock = parent.mergeBlock.bind(parent)

    // Make mergeBlock fail on the second block
    parent.mergeBlock = async (childDisk, index, isResumingMerge) => {
      if (blocksMerged === 5) {
        throw new Error('simulated interruption')
      }
      blocksMerged++
      return originalMergeBlock(childDisk, index, isResumingMerge)
    }

    // First merge attempt should throw
    let threw = false
    try {
      await mergeRemoteDisk.merge(parent, child)
    } catch (err) {
      threw = true
      assert.equal(err.message, 'simulated interruption')
    }
    assert.equal(threw, true, 'merge should throw on simulated interruption')

    // Verify that state file exists
    assert.ok(
      (await handler.list(dirname(parent.getPath()))).includes(`.${basename(parent.getPath())}.merge.json`),
      'merge state file should exist after failure'
    )

    // Recreate new remoteDisks to simulate a new operation
    const parent2 = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child2 = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    isResuming = await mergeRemoteDisk.isResuming(parent)

    assert.ok(isResuming, 'merge is resuming')

    await parent2.init({ force: isResuming })
    await child2.init({ force: isResuming })

    // Resume merge
    const result = await mergeRemoteDisk.merge(parent2, child2)

    assert.equal(result.finalSizeOnDisk, undefined)

    const resultingDisk = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    await resultingDisk.init()

    assert.strictEqual(await resultingDisk.readSizeOnDisk(), undefined)
  })
})

/**
 * Benchmarks
 *
 * These tests always pass. They log merge throughput so regressions are visible.
 * Warning emitted when throughput drops below threshold.
 *
 * Block count can be overriden via BENCH_MERGE_BLOCKS env var (1 block = 2 MB):
 * BENCH_MERGE_BLOCKS=2560 node --test RemoteDisk.test.mjs
 */
describe('benchmark MergeRemoteDisk', { concurrency: 1 }, () => {
  // Block size as written by generateVhd: 2 MB of data + 512 B bitmap
  const BLOCK_DATA_BYTES = 2 * 1024 * 1024
  const BENCH_BLOCKS = process.env.BENCH_MERGE_BLOCKS ?? 500
  const WARN_THRESHOLD_FILE_MB_S = 500
  const WARN_THRESHOLD_DIRECTORY_MB_S = 5000

  test('mergeRemoteDisk throughput - VHD file mode', async t => {
    const childBlocks = Array.from({ length: BENCH_BLOCKS }, (_, i) => i + 2)

    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1] })
    await generateVhd(`${basePath}/child.vhd`, { blocks: childBlocks })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })
    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)
    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const start = performance.now()
    await mergeRemoteDisk.merge(parent, child)
    const elapsedMs = performance.now() - start

    const totalMB = (BENCH_BLOCKS * BLOCK_DATA_BYTES) / (1024 * 1024)
    const throughputMBs = totalMB / (elapsedMs / 1000)

    t.diagnostic(
      `VHD file merge: ${BENCH_BLOCKS} blocks (${totalMB.toFixed(0)} MB) in ${(elapsedMs / 1000).toFixed(2)}s: ${throughputMBs.toFixed(1)} MB/s`
    )

    if (throughputMBs < WARN_THRESHOLD_FILE_MB_S) {
      t.diagnostic(
        `WARNING: throughput ${throughputMBs.toFixed(1)} MB/s is below the ${WARN_THRESHOLD_FILE_MB_S} MB/s threshold`
      )
    }
  })

  test('mergeRemoteDisk throughput - VHD directory mode (direct disk, reference)', async t => {
    const childBlocks = Array.from({ length: BENCH_BLOCKS }, (_, i) => i + 2)

    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: childBlocks, mode: 'directory', useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    const child = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })
    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)
    await parent.init({ force: isResumingMerge })
    await child.init({ force: isResumingMerge })

    const start = performance.now()
    await mergeRemoteDisk.merge(parent, child)
    const elapsedMs = performance.now() - start

    const totalMB = (BENCH_BLOCKS * BLOCK_DATA_BYTES) / (1024 * 1024)
    const throughputMBs = totalMB / (elapsedMs / 1000)

    t.diagnostic(
      `VHD directory merge (direct disk): ${BENCH_BLOCKS} blocks (${totalMB.toFixed(0)} MB) in ${(elapsedMs / 1000).toFixed(2)}s: ${throughputMBs.toFixed(1)} MB/s`
    )

    if (throughputMBs < WARN_THRESHOLD_DIRECTORY_MB_S) {
      t.diagnostic(
        `WARNING: chain merge throughput ${throughputMBs.toFixed(1)} MB/s is below the ${WARN_THRESHOLD_DIRECTORY_MB_S} MB/s threshold`
      )
    }
  })

  test('mergeRemoteDisk throughput - VHD directory mode (chain, cleanVm path)', async t => {
    const childBlocks = Array.from({ length: BENCH_BLOCKS }, (_, i) => i + 2)

    await generateVhd(`${basePath}/ancestor.vhd`, { blocks: [0, 1], mode: 'directory', useAlias: true })
    await generateVhd(`${basePath}/child.vhd`, { blocks: childBlocks, mode: 'directory', useAlias: true })

    const parent = new RemoteVhdDisk({ handler, path: `${basePath}/ancestor.vhd.alias.vhd` })
    // Replicate _mergeVhdChain exactly: child disks are wrapped in a RemoteVhdDiskChain
    const childDisk = new RemoteVhdDisk({ handler, path: `${basePath}/child.vhd.alias.vhd` })
    const childChain = new RemoteVhdDiskChain({ handler, disks: [childDisk] })

    const mergeRemoteDisk = new MergeRemoteDisk(handler, { removeUnused: true })
    // init pattern matches _mergeVhdChain: parent individually, chain for all children
    const isResumingMerge = await mergeRemoteDisk.isResuming(parent)
    await parent.init({ force: isResumingMerge })
    await childChain.init({ force: isResumingMerge })

    const start = performance.now()
    await mergeRemoteDisk.merge(parent, childChain)
    const elapsedMs = performance.now() - start

    const totalMB = (BENCH_BLOCKS * BLOCK_DATA_BYTES) / (1024 * 1024)
    const throughputMBs = totalMB / (elapsedMs / 1000)

    t.diagnostic(
      `VHD directory merge (chain / cleanVm path): ${BENCH_BLOCKS} blocks (${totalMB.toFixed(0)} MB) in ${(elapsedMs / 1000).toFixed(2)}s: ${throughputMBs.toFixed(1)} MB/s`
    )

    if (throughputMBs < WARN_THRESHOLD_DIRECTORY_MB_S) {
      t.diagnostic(
        `WARNING: chain merge throughput ${throughputMBs.toFixed(1)} MB/s is below the ${WARN_THRESHOLD_DIRECTORY_MB_S} MB/s threshold`
      )
    }
  })
})
