// @ts-check

/**
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('@xen-orchestra/disk-transform').FileAccessor} FileAccessor
 * @typedef {import('../Vhd/_utils.js').Footer} Footer
 * @typedef {import('../Vhd/_utils.js').Header} Header
 */

import { RandomAccessDisk } from '@xen-orchestra/disk-transform'

import { BLOCK_UNUSED, DISK_TYPES, FOOTER_SIZE, HEADER_SIZE, SECTOR_SIZE } from '../_constants.js'
import { computeSectorOfBitmap, unpackFooter, unpackHeader } from '../Vhd/_utils.js'

/**
 * Reads a dynamic VHD file, whatever the order of its blocks in the file.
 *
 * Can be used in a browser, if a global `Buffer` is available.
 */
export class VhdDisk extends RandomAccessDisk {
  /** @type {FileAccessor} */
  #accessor

  /** @type {string} */
  #path

  /** @type {number | undefined} */
  #descriptor

  /** @type {{ bat: Buffer, footer: Footer, header: Header } | undefined} */
  #vhd

  /**
   * @param {FileAccessor} accessor
   * @param {string} path
   */
  constructor(accessor, path) {
    super()
    this.#accessor = accessor
    this.#path = path
  }

  get #loaded() {
    if (this.#vhd === undefined) {
      throw new Error('VhdDisk.init() has not been called')
    }
    return this.#vhd
  }

  /**
   * @param {number} offset
   * @param {number} length
   * @returns {Promise<Buffer>}
   */
  async #read(offset, length) {
    if (this.#descriptor === undefined) {
      throw new Error(`VHD file ${this.#path} is not opened`)
    }
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await this.#accessor.read(this.#descriptor, buffer, offset)
    if (bytesRead !== length) {
      throw new Error(`VHD file ${this.#path} is truncated: got ${bytesRead} of ${length} bytes at offset ${offset}`)
    }
    return buffer
  }

  async init() {
    if (this.#vhd !== undefined) {
      return
    }
    this.#descriptor = await this.#accessor.openFile(this.#path)
    try {
      const buffer = await this.#read(0, FOOTER_SIZE + HEADER_SIZE)
      const footer = unpackFooter(buffer.subarray(0, FOOTER_SIZE))
      const header = unpackHeader(buffer.subarray(FOOTER_SIZE), footer)
      if (footer.diskType === DISK_TYPES.DIFFERENCING) {
        throw new Error('differencing VHD files are not supported')
      }
      const bat = await this.#read(header.tableOffset, header.maxTableEntries * 4)
      this.#vhd = { bat, footer, header }
    } catch (error) {
      await this.close()
      throw error
    }
  }

  async close() {
    const descriptor = this.#descriptor
    this.#descriptor = undefined
    this.#vhd = undefined
    if (descriptor !== undefined) {
      await this.#accessor.closeFile(descriptor)
    }
  }

  /** @returns {number} */
  getVirtualSize() {
    return this.#loaded.footer.currentSize
  }

  /** @returns {number} */
  getBlockSize() {
    return this.#loaded.header.blockSize
  }

  /** @returns {boolean} */
  isDifferencing() {
    // refused by init()
    return false
  }

  /**
   * @param {number} index
   * @returns {boolean}
   */
  hasBlock(index) {
    // the block allocation table can have more entries than the disk has blocks
    return (
      index * this.getBlockSize() < this.getVirtualSize() && this.#loaded.bat.readUInt32BE(index * 4) !== BLOCK_UNUSED
    )
  }

  /** @returns {Array<number>} */
  getBlockIndexes() {
    const nbBlocks = Math.ceil(this.getVirtualSize() / this.getBlockSize())
    const indexes = []
    for (let index = 0; index < nbBlocks; index++) {
      if (this.hasBlock(index)) {
        indexes.push(index)
      }
    }
    return indexes
  }

  /**
   * @param {number} index
   * @returns {Promise<DiskBlock>}
   */
  async readBlock(index) {
    if (!this.hasBlock(index)) {
      throw new Error(`Can't read unallocated block, index:${index}`)
    }
    const blockSize = this.getBlockSize()
    const dataSector = this.#loaded.bat.readUInt32BE(index * 4) + computeSectorOfBitmap(blockSize)
    return { index, data: await this.#read(dataSector * SECTOR_SIZE, blockSize) }
  }
}
