// @ts-check

/**
 * @typedef {import('./RemoteVhdDisk.mjs').VhdFooter} VhdFooter
 * @typedef {import('./RemoteVhdDisk.mjs').RemoteVhdDisk} RemoteVhdDisk
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('@xen-orchestra/fs').RemoteHandlerAbstract} RemoteHandlerAbstract
 */

import { createLogger } from '@xen-orchestra/log'
import { resolveVhdAlias } from 'vhd-lib/aliases.js'

import { RemoteDiskChain } from './RemoteDiskChain.mjs'

// @ts-ignore
const { info } = createLogger('remote-disk:chain')

export class RemoteVhdDiskChain extends RemoteDiskChain {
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
    super({ disks })
    this.#handler = handler
  }

  /**
   * The VHD disks of the chain, oldest first
   * @returns {RemoteVhdDisk[]}
   */
  get disks() {
    return /** @type {RemoteVhdDisk[]} */ (super.disks)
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
   * Reads a specific block from the VHD.
   * @param {number} index
   * @returns {Promise<DiskBlock>} diskBlock
   */
  async readBlock(index) {
    const disks = this.disks
    for (let diskIndex = disks.length - 1; diskIndex >= 0; diskIndex--) {
      const disk = disks[diskIndex]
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
   * @param {number} diskIndex index in disks of the disk missing the block
   * @param {number} index
   * @param {Error} error the ENOENT
   * @returns {Promise<DiskBlock>}
   */
  async #readFromSurvivor(diskIndex, index, error) {
    const disks = this.disks
    let survivorIndex = this.#survivors.get(diskIndex)
    if (survivorIndex === undefined) {
      if (await this.#isOnRemote(diskIndex)) {
        throw error
      }
      survivorIndex = diskIndex + 1
      while (survivorIndex < disks.length && !(await this.#isOnRemote(survivorIndex))) {
        survivorIndex++
      }
      if (survivorIndex === disks.length) {
        throw error
      }
      this.#survivors.set(diskIndex, survivorIndex)
      info('disk removed by a merge, reading its blocks from its descendant', {
        disk: disks[diskIndex].getPath(),
        survivor: disks[survivorIndex].getPath(),
      })
    }

    try {
      return await disks[survivorIndex].readBlock(index)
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
      await resolveVhdAlias(this.#handler, this.disks[diskIndex].getPath())
      return true
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
      return false
    }
  }

  /**
   * @returns {Promise<boolean>} canMergeConcurently
   */
  async canMergeConcurently() {
    return this.isDirectory()
  }

  /**
   * Gets a specific block path from the VHD directory disk.
   * @param {number} index
   * @returns {string} blockPath
   */
  getBlockPath(index) {
    const disk = /** @type {RemoteVhdDisk | undefined} */ (this.newestDiskWith(index))
    if (disk === undefined) {
      throw new Error(`Block ${index} not found in chain`)
    }
    return disk.getBlockPath(index)
  }

  /**
   * @returns {VhdFooter}
   */
  getMetadata() {
    return /** @type {VhdFooter} */ (super.getMetadata())
  }

  /**
   * Check if all the disks in the chain are VHD directories.
   * @returns {Promise<boolean>}
   */
  async isDirectory() {
    for (const disk of this.disks) {
      if (!(await disk.isDirectory())) {
        return false
      }
    }
    return true
  }

  /**
   *
   * @returns {RemoteVhdDisk|undefined}
   */
  getRootDisk() {
    return /** @type {RemoteVhdDisk|undefined} */ (super.getRootDisk())
  }
}
