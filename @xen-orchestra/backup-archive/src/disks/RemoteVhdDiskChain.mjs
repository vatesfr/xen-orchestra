// @ts-check

/**
 * @typedef {import('./RemoteVhdDisk.mjs').VhdFooter} VhdFooter
 * @typedef {import('./RemoteVhdDisk.mjs').RemoteVhdDisk} RemoteVhdDisk
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('@xen-orchestra/fs').RemoteHandlerAbstract} RemoteHandlerAbstract
 */

import { createLogger } from '@xen-orchestra/log'
import { resolveVhdAlias } from 'vhd-lib/aliases.js'

import { RemoteDisk } from './RemoteDisk.mjs'

// @ts-ignore
const { info } = createLogger('remote-disk:chain')

export class RemoteVhdDiskChain extends RemoteDisk {
  /**
   * @type {RemoteVhdDisk[]}
   */
  #disks

  /**
   * @type {RemoteHandlerAbstract}
   */
  #handler

  /**
   * For a disk removed by a merge, by index: the index of the descendant its blocks are read from, see
   * #readFromSurvivor()
   *
   * @type {Map<number, number>}
   */
  #survivors = new Map()

  /**
   * @type {number}
   */
  #blockSize = 2 * 1024 * 1024

  /**
   * @type {number}
   */
  #headerSize = 1024

  /**
   * @type {number}
   */
  #footerSize = 512

  /**
   * @type {number}
   */
  #bitmapSize = 512

  /**
   * @param {Object} params
   * @param {RemoteVhdDisk[]} params.disks
   * @param {RemoteHandlerAbstract} params.handler
   */
  constructor({ disks, handler }) {
    super()
    this.#disks = disks
    this.#handler = handler
  }

  /**
   * Initializes the VHD chain
   * @param {Object} options
   * @param {boolean} options.force
   * @returns {Promise<void>}
   */
  async init(options) {
    try {
      await Promise.all(this.#disks.map(disk => disk.init(options)))
      let parentUuid = ''
      for (const [index, disk] of this.#disks.entries()) {
        if (index !== 0) {
          if (!disk.isDifferencing()) {
            throw Object.assign(new Error("Can't init vhd directory with non differencing child disks"), {
              code: 'NOT_SUPPORTED',
            })
          }
          if (disk.getParentUuid() !== parentUuid) {
            throw Object.assign(new Error("Can't init vhd directory with incorrect parentage"), {
              code: 'NOT_SUPPORTED',
            })
          }
        }

        parentUuid = disk.getUuid()
      }
    } catch (error) {
      await this.close()
      throw error
    }
  }

  /**
   * Closes the VHD.
   * @returns {Promise<void>}
   */
  async close() {
    await Promise.all(this.#disks.map(disk => disk.close()))
  }

  /**
   * @returns {number}
   */
  getVirtualSize() {
    return this.#disks[this.#disks.length - 1].getVirtualSize()
  }

  /**
   * @returns {number} size
   */
  getStreamSize() {
    const batEntrySize = 4
    const sectorSize = 512
    const batSize = Math.ceil((this.getMaxBlockCount() * batEntrySize) / sectorSize) * sectorSize

    return (
      this.#footerSize +
      this.#headerSize +
      batSize +
      this.getBlockIndexes().length * (this.#blockSize + this.#bitmapSize) +
      this.#footerSize
    )
  }

  /**
   * @returns {number}
   */
  getBlockSize() {
    return this.#disks[this.#disks.length - 1].getBlockSize()
  }

  /**
   * @returns {string}
   */
  getPath() {
    return this.#disks[this.#disks.length - 1].getPath()
  }

  /**
   * Disk chains return an array of disk paths.
   *
   * @returns {string[]}
   */
  getPaths() {
    return this.#disks.map(disk => disk.getPath())
  }

  /**
   * @returns {string}
   */
  getUuid() {
    return this.#disks[this.#disks.length - 1].getUuid()
  }

  /**
   * @returns {Promise<boolean>} canMergeConcurently
   */
  async canMergeConcurently() {
    return this.isDirectory()
  }

  /**
   * @returns {number} getMaxBlockCount
   */
  getMaxBlockCount() {
    return this.#disks[this.#disks.length - 1].getMaxBlockCount()
  }

  /**
   * Checks if the VHD contains a specific block.
   * @param {number} index
   * @returns {boolean}
   */
  hasBlock(index) {
    for (const disk of this.#disks) {
      if (disk.hasBlock(index)) {
        return true
      }
    }

    return false
  }

  /**
   * Gets the indexes of all blocks in the VHD.
   * @returns {Array<number>}
   */
  getBlockIndexes() {
    const indexes = new Set()
    for (const disk of this.#disks) {
      for (const index of disk.getBlockIndexes()) {
        indexes.add(index)
      }
    }
    return [...indexes]
  }

  /**
   * Returns the parent non inizialized instance
   * @returns {RemoteDisk}
   */
  instantiateParent() {
    return this.#disks[0].instantiateParent()
  }

  /**
   * Writes a full block into this VHD.
   * @param {DiskBlock} diskBlock
   * @return {Promise<number>} blockSize
   */
  async writeBlock(diskBlock) {
    throw new Error(`Can't write blocks into a disk chain`)
  }

  /**
   * Reads a specific block from the VHD.
   * @param {number} index
   * @returns {Promise<DiskBlock>} diskBlock
   */
  async readBlock(index) {
    for (let diskIndex = this.#disks.length - 1; diskIndex >= 0; diskIndex--) {
      const disk = this.#disks[diskIndex]
      if (disk.hasBlock(index)) {
        try {
          return await disk.readBlock(index)
        } catch (error) {
          if (error.code !== 'ENOENT') {
            throw error
          }
          return await this.#readFromSurvivor(diskIndex, index, error)
        }
      }
    }
    throw new Error(`Block ${index} not found in chain `)
  }

  /**
   * A finished merge removed the intermediate disks of its chain, alias included: their blocks are in the disk
   * its last one became, the nearest descendant still on the remote, which reads them without its block
   * allocation table (RemoteVhdDisk#readBlock reads by path and looks for the blocks a merge moved).
   *
   * A disk still on the remote already looked for its moved blocks: its ENOENT is final.
   *
   * @param {number} diskIndex index in #disks of the disk missing the block
   * @param {number} index
   * @param {Error} error the ENOENT
   * @returns {Promise<DiskBlock>}
   */
  async #readFromSurvivor(diskIndex, index, error) {
    let survivorIndex = this.#survivors.get(diskIndex)
    if (survivorIndex === undefined) {
      if (await this.#isOnRemote(diskIndex)) {
        throw error
      }
      survivorIndex = diskIndex + 1
      while (survivorIndex < this.#disks.length && !(await this.#isOnRemote(survivorIndex))) {
        survivorIndex++
      }
      if (survivorIndex === this.#disks.length) {
        throw error
      }
      this.#survivors.set(diskIndex, survivorIndex)
      info('disk removed by a merge, reading its blocks from its descendant', {
        disk: this.#disks[diskIndex].getPath(),
        survivor: this.#disks[survivorIndex].getPath(),
      })
    }

    try {
      return await this.#disks[survivorIndex].readBlock(index)
    } catch (survivorError) {
      if (survivorError.code !== 'ENOENT') {
        throw survivorError
      }
      // the survivor may be gone too (a later merge): look for it again on the next block
      this.#survivors.delete(diskIndex)
      error.cause = survivorError
      throw error
    }
  }

  /**
   * @param {number} diskIndex
   * @returns {Promise<boolean>}
   */
  async #isOnRemote(diskIndex) {
    try {
      await resolveVhdAlias(this.#handler, this.#disks[diskIndex].getPath())
      return true
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
      return false
    }
  }

  /**
   * Reads a specific block from the child disk to copy/move it to this disk.
   * @param {RemoteDisk} childDisk
   * @param {number} index
   * @param {boolean} isResumingMerge
   * @returns {Promise<number>} blockSize
   */
  async mergeBlock(childDisk, index, isResumingMerge) {
    throw new Error(`Can't merge block into a disk chain`)
  }

  /**
   * @param {RemoteDisk} childDisk
   * @returns {Promise<boolean>} mergeMovesBlocks
   */
  async mergeMovesBlocks(childDisk) {
    throw new Error(`Can't merge block into a disk chain`)
  }

  /**
   * Gets a specific block path from the VHD directory disk.
   * @param {number} index
   * @returns {string} blockPath
   */
  getBlockPath(index) {
    for (const disk of [...this.#disks].reverse()) {
      if (disk.hasBlock(index)) {
        return disk.getBlockPath(index)
      }
    }

    throw new Error(`Block ${index} not found in chain`)
  }

  /**
   * @returns {VhdFooter}
   */
  getMetadata() {
    return this.#disks[this.#disks.length - 1].getMetadata()
  }

  /**
   * @param {RemoteDisk} childDisk
   * @returns {Promise<void>}
   */
  async flushMetadata(childDisk) {
    throw new Error(`Can't flush metadata on a disk chain`)
  }

  /**
   * Write the disk size to its size.json metadata file, if it is known.
   *
   * @returns  {Promise<void>}
   */
  async saveSizeOnDisk() {
    throw new Error(`Can't save size on disk on a disk chain`)
  }

  /**
   * Returns the space used by the data and undefined if unknown
   *
   * @returns  {Promise<number|undefined>}
   */
  async readSizeOnDisk() {
    throw new Error(`Can't get size on disk on a disk chain`)
  }

  /**
   * @param {RemoteDisk} childDisk
   * @returns {Promise<void>}
   */
  mergeMetadata(childDisk) {
    throw new Error(`Can't merge metadata on a disk chain`)
  }

  /**
   * Checks if the VHD is a differencing disk.
   * @returns {boolean}
   */
  isDifferencing() {
    return this.#disks[0].isDifferencing()
  }

  /**
   * Abstract
   * Rename alias/disk
   * @param {string} newPath
   */
  async rename(newPath) {
    throw new Error(`Can't rename a disk chain`)
  }

  /**
   * Deletes all the disks
   * @param {Object} options
   */
  async unlink({ force = false } = {}) {
    for (const disk of this.#disks) {
      await disk.unlink({ force })
    }
  }

  /**
   * Check if all the disks in the chain are VHD directories.
   * @returns {Promise<boolean>}
   */
  async isDirectory() {
    for (const disk of this.#disks) {
      if (!(await disk.isDirectory())) {
        return false
      }
    }
    return true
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
    throw new Error(`Can't clean a disk chain`)
  }

  /**
   *
   * @returns {RemoteVhdDisk|undefined}
   */
  getRootDisk() {
    return this.#disks[0]
  }
}
