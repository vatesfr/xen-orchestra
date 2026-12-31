// @ts-check

/**
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('@xen-orchestra/fs').DiskFormat} DiskFormat
 */

import { RandomAccessDisk } from '@xen-orchestra/disk-transform'
export class RemoteDisk extends RandomAccessDisk {
  /**
   * Abstract
   * @param {Object} [options]
   * @param {boolean} [options.force]
   * @param {boolean} [options.ignoreBlockIndexes] skip reading the block index when the format allows it
   * @returns {Promise<void>}
   */
  async init(options = { force: false }) {
    throw new Error(`init must be implemented`)
  }

  /**
   * Abstract
   * @returns {Promise<void>}
   */
  async close() {
    throw new Error(`close must be implemented`)
  }

  /**
   * Abstract
   * @returns {number}
   */
  getVirtualSize() {
    throw new Error(`getVirtualSize must be implemented`)
  }

  /**
   * Abstract
   * @returns {number} size
   */
  getStreamSize() {
    throw new Error(`getStreamSize must be implemented`)
  }

  /**
   * @returns {number}
   */
  getBlockSize() {
    throw new Error(`getBlockSize must be implemented`)
  }

  /**
   * Abstract
   * @returns {string}
   */
  getPath() {
    throw new Error(`getPath must be implemented`)
  }

  /**
   * Abstract
   * Returns an array of disk paths.
   *
   * @returns {string[]}
   */
  getPaths() {
    throw new Error(`getPaths must be implemented`)
  }

  /**
   * Abstract
   * @returns {string}
   */
  getUuid() {
    throw new Error(`getUuid must be implemented`)
  }

  /**
   * Abstract
   * @returns {string}
   */
  getParentUuid() {
    throw new Error(`getParentUuid must be implemented`)
  }

  /**
   * Abstract
   * @returns {string}
   */
  getParentPath() {
    throw new Error(`getParentPath must be implemented`)
  }

  /**
   * Abstract
   * @returns {object}
   */
  getMetadata() {
    throw new Error(`getMetadata must be implemented`)
  }

  /**
   * Abstract
   * @returns {Promise<boolean>} canMergeConcurently
   */
  async canMergeConcurently() {
    throw new Error(`canMergeConcurently must be implemented`)
  }

  /**
   * @returns {number} getMaxBlockCount
   */
  getMaxBlockCount() {
    return Math.ceil(this.getVirtualSize() / this.getBlockSize())
  }

  /**
   * Returns true if every block present in `other` is also present in this disk.
   * @param {RemoteDisk} other
   * @returns {boolean}
   */
  containsAllDataOf(other) {
    for (const blockIndex of other.getBlockIndexes()) {
      if (!this.hasBlock(blockIndex)) return false
    }
    return true
  }

  /**
   * Checks if the VHD contains a specific block.
   * @param {number} index
   * @returns {boolean}
   */
  hasBlock(index) {
    throw new Error(`hasBlock must be implemented`)
  }

  /**
   * Abstract
   * Gets the indexes of all blocks in the VHD.
   * @returns {Array<number>}
   */
  getBlockIndexes() {
    throw new Error(`getBlockIndexes must be implemented`)
  }

  /**
   * Abstract
   * Returns the parent non inizialized instance
   * @returns {RemoteDisk}
   */
  instantiateParent() {
    throw new Error(`instantiateParent must be implemented`)
  }

  /**
   * Abstract
   * Writes a full block.
   * @param {DiskBlock} diskBlock
   * @return {Promise<number>} blockSize
   */
  async writeBlock(diskBlock) {
    throw new Error(`writeBlock must be implemented`)
  }

  /**
   * Abstract
   * Reads a specific block from the VHD.
   * @param {number} index
   * @returns {Promise<DiskBlock>} diskBlock
   */
  async readBlock(index) {
    throw new Error(`readBlock must be implemented`)
  }

  /**
   * Abstract
   * Reads a specific block from the child disk to copy/move it to this disk.
   * @param {RemoteDisk} childDisk
   * @param {number} index
   * @param {boolean} isResumingMerge
   * @returns {Promise<number>} blockSize
   */
  async mergeBlock(childDisk, index, isResumingMerge) {
    throw new Error(`mergeBlock must be implemented`)
  }

  /**
   * Abstract
   * Whether `mergeBlock()` moves the blocks out of the child disk instead of copying them: the child cannot be read
   * until the merge has completed.
   * @param {RemoteDisk} childDisk
   * @returns {Promise<boolean>} mergeMovesBlocks
   */
  async mergeMovesBlocks(childDisk) {
    throw new Error(`mergeMovesBlocks must be implemented`)
  }

  /**
   * Abstract
   * Manually set the disk allocated blocks.
   * @param {Array<number>} blockIds
   * @returns {Promise<void>}
   */
  async setAllocatedBlocks(blockIds) {
    throw new Error(`setAllocatedBlocks must be implemented`)
  }

  /**
   * Abstract
   * @param {number} blockCount
   * @returns {Promise<void>}
   */
  async resize(blockCount) {
    throw new Error(`resize must be implemented`)
  }

  /**
   * Abstract
   * @param {RemoteDisk} childDisk
   * @returns {Promise<void>}
   */
  async flushMetadata(childDisk) {
    throw new Error(`flushMetadata must be implemented`)
  }

  /**
   * Abstract
   * @param {RemoteDisk} childDisk
   * @returns {Promise<void>}
   */
  mergeMetadata(childDisk) {
    throw new Error(`mergeMetadata must be implemented`)
  }

  /**
   * Abstract
   * Checks if the VHD is a differencing disk.
   * @returns {boolean}
   */
  isDifferencing() {
    throw new Error(`isDifferencing must be implemented`)
  }

  /**
   * Checks whether this disk (or chain) can act as the merge-target parent for a disk
   * about to be written with the given reference configuration.
   *
   * Base check: this disk's own uuid matches the expected parent uuid. Subclasses should
   * override to add implementation-specific compatibility checks (storage sub-format,
   * compression, ...) — calling `super.isMergeableParent()` first.
   *
   * @param {string} parentUuid
   * @param {{ diskFormat: DiskFormat }} options format of the disks written to the remote
   * @returns {Promise<boolean>}
   */
  async isMergeableParent(parentUuid, { diskFormat }) {
    return this.getUuid() === parentUuid
  }

  /**
   * Abstract
   * Rename alias/disk
   * @param {string} newPath
   */
  async rename(newPath) {
    throw new Error(`rename must be implemented`)
  }

  /**
   * Abstract
   * Deletes alias/disk/disks
   * @param {Object} options
   */
  async unlink({ force = false } = {}) {
    throw new Error(`unlink must be implemented`)
  }

  /**
   * Checks the integrity of the disk's external reference (e.g. alias target).
   * @param {Object} [opts]
   * @param {boolean} [opts.remove]
   * @param {Function} [opts.logWarn]
   * @param {Function} [opts.logInfo]
   * @returns {Promise<string | undefined>}
   */
  async clean(opts = {}) {
    return undefined
  }

  /**
   * Returns all file paths within dir that this disk claims.
   *
   * @param {string} dir
   * @returns {Promise<string[]>}
   */
  async listAssociatedFiles(dir) {
    throw new Error(`listAssociatedFiles must be implemented`)
  }

  /**
   * @returns  {Promise<RemoteDisk>}
   */
  async openParent() {
    const parent = await super.openParent()
    if (!(parent instanceof RemoteDisk)) {
      throw new Error('parent of a RemoteDisk must be also a RemoteDisk')
    }
    return parent
  }

  /**
   * Write the disk size to its size.json metadata file, if it is known.
   *
   * @returns  {Promise<void>}
   */
  async saveSizeOnDisk() {
    throw new Error(`saveSizeOnDisk must be implemented`)
  }

  /**
   * Returns the space used by the data and undefined if unknown
   *
   * @returns  {Promise<number|undefined>}
   */
  async readSizeOnDisk() {
    throw new Error(`readSizeOnDisk must be implemented`)
  }
}
