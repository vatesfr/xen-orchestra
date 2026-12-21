import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NegativeDisk } from '@xen-orchestra/disk-transform'
import { VHD_MAX_SIZE } from '@xen-orchestra/xapi'

import { estimateDiskTransferSize } from './_restoreSize.mjs'

const KiB = 1024
const MiB = 1024 * KiB
// the block size of the disks of a backup repository
const VHD_BLOCK_SIZE = 2 * MiB
// the cluster size of the qcow2 streams sent to XAPI
const QCOW2_CLUSTER_SIZE = 64 * KiB

// only what is needed to count the blocks of a disk: no data is ever read
function fakeDisk({ blocks, virtualSize = 10 * VHD_BLOCK_SIZE }) {
  const indexes = new Set(blocks)
  return {
    getBlockIndexes: () => [...indexes],
    getBlockIndexesCount: () => indexes.size,
    getBlockSize: () => VHD_BLOCK_SIZE,
    getVirtualSize: () => virtualSize,
    hasBlock: index => indexes.has(index),
    isDifferencing: () => false,
  }
}

// the record of the VDI as stored in the backup: the restore picks the format from its size
const vdiOf = disk => ({ virtual_size: disk.getVirtualSize() })

// only the data blocks are counted, not the headers and block tables of the stream
describe('estimateDiskTransferSize()', () => {
  it('counts the blocks with data in 2 MiB blocks when restored as a VHD', () => {
    const disk = fakeDisk({ blocks: [0, 3, 7] })

    assert.equal(estimateDiskTransferSize(disk, vdiOf(disk)), 3 * VHD_BLOCK_SIZE)
  })

  it('is 0 for a disk without data', () => {
    const disk = fakeDisk({ blocks: [] })

    assert.equal(estimateDiskTransferSize(disk, vdiOf(disk)), 0)
  })

  // above the VHD limit, the disk is sent as qcow2, in 64 KiB clusters: those past the end of the
  // disk are not sent, so the last block may count less than 2 MiB
  it('counts in 64 KiB clusters, up to the end of the disk, when restored as qcow2', () => {
    const lastBlock = Math.ceil(VHD_MAX_SIZE / VHD_BLOCK_SIZE)
    // the disk ends 3 clusters into its last block
    const virtualSize = lastBlock * VHD_BLOCK_SIZE + 3 * QCOW2_CLUSTER_SIZE
    assert.ok(virtualSize > VHD_MAX_SIZE)
    const disk = fakeDisk({ blocks: [0, lastBlock], virtualSize })

    assert.equal(estimateDiskTransferSize(disk, vdiOf(disk)), VHD_BLOCK_SIZE + 3 * QCOW2_CLUSTER_SIZE)
  })

  it('picks the format from the size of the VDI, like the restore does', () => {
    const disk = fakeDisk({ blocks: [0], virtualSize: VHD_BLOCK_SIZE / 2 })

    // a whole VHD block, even past the end of the disk
    assert.equal(estimateDiskTransferSize(disk, { virtual_size: VHD_MAX_SIZE }), VHD_BLOCK_SIZE)
    // only the clusters before the end of the disk
    assert.equal(estimateDiskTransferSize(disk, { virtual_size: VHD_MAX_SIZE + 1 }), VHD_BLOCK_SIZE / 2)
  })

  // a differential restore sends, for each block changed since the reused snapshot, the content
  // the block had in the backup: the blocks of the descendants, whatever the backup holds
  it('counts the blocks changed since the reused snapshot for a differential restore', () => {
    const backup = fakeDisk({ blocks: [0, 1, 2, 3, 4] })
    const changedSinceBackup = fakeDisk({ blocks: [1, 8] })
    const disk = new NegativeDisk(backup, changedSinceBackup)

    assert.equal(estimateDiskTransferSize(disk, vdiOf(backup)), 2 * VHD_BLOCK_SIZE)
  })
})
