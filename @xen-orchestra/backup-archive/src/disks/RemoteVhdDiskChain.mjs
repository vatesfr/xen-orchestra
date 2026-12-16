// @ts-check

/**
 * @typedef {import('./RemoteVhdDisk.mjs').VhdFooter} VhdFooter
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('@xen-orchestra/fs').RemoteHandlerAbstract} RemoteHandlerAbstract
 */

import { createLogger } from '@xen-orchestra/log'
import { dirname, normalize } from '@xen-orchestra/fs/path'
import { resolveVhdAlias } from 'vhd-lib/aliases.js'

import { MergeRemoteDisk } from './MergeRemoteDisk.mjs'
import { RemoteDisk } from './RemoteDisk.mjs'
import { RemoteVhdDisk } from './RemoteVhdDisk.mjs'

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
   * Where the blocks of a disk of the chain are read once a merge moved them out of it, by disk index: the disks
   * that may hold them, to be read in order. See #findMovedBlocksSources().
   *
   * @type {Map<number, Promise<RemoteVhdDisk[]>>}
   */
  #movedBlocksSources = new Map()

  /**
   * Disks opened by #findMovedBlocksSources(), closed with the chain
   *
   * @type {RemoteVhdDisk[]}
   */
  #openedSources = []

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
    await Promise.all([...this.#disks, ...this.#openedSources].map(disk => disk.close()))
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
          return await this.#readMovedBlock(diskIndex, index, error)
        }
      }
    }
    throw new Error(`Block ${index} not found in chain `)
  }

  /**
   * A merge running while the chain is read moves the blocks of its children (VHD directories) to its ancestor,
   * then removes the children and retargets the alias of the last one to the ancestor: the block allocation tables
   * read by init() stay right (the merged disk holds, for each block, the copy the chain would have read) but a
   * block file is missing from the disk it was read from.
   *
   * @param {number} diskIndex index in #disks of the disk missing the block
   * @param {number} index
   * @param {Error} error the ENOENT
   * @returns {Promise<DiskBlock>}
   */
  async #readMovedBlock(diskIndex, index, error) {
    let pSources = this.#movedBlocksSources.get(diskIndex)
    if (pSources === undefined) {
      pSources = this.#findMovedBlocksSources(diskIndex)
      this.#movedBlocksSources.set(diskIndex, pSources)
      pSources.catch(() => this.#movedBlocksSources.delete(diskIndex))
    }

    for (const source of await pSources) {
      try {
        return await source.readBlock(index)
      } catch (sourceError) {
        if (sourceError.code !== 'ENOENT') {
          throw sourceError
        }
      }
    }
    // the sources may be outdated (a later merge moved the blocks again): look for them again on the next block
    this.#movedBlocksSources.delete(diskIndex)
    throw error
  }

  /**
   * The disks that may hold the blocks moved out of #disks[diskIndex], newest copy first
   *
   * - its alias, or the alias of the nearest descendant still existing, points to the disk a finished merge left:
   *   the intermediate disks of a merge are removed, their blocks are in the disk the last one became
   * - while a merge runs, its state file lists its chain: the moved blocks are in its ancestor (the first entry),
   *   which may be above the root of this chain
   *
   * @param {number} diskIndex
   * @returns {Promise<RemoteVhdDisk[]>}
   */
  async #findMovedBlocksSources(diskIndex) {
    const handler = this.#handler
    const diskPath = this.#disks[diskIndex].getPath()

    let survivorIndex = diskIndex
    while (true) {
      if (survivorIndex === this.#disks.length) {
        throw new Error(`no disk of the chain left after ${diskPath}`)
      }
      try {
        await resolveVhdAlias(handler, this.#disks[survivorIndex].getPath())
        break
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error
        }
        survivorIndex++
      }
    }
    const survivorPath = this.#disks[survivorIndex].getPath()

    const vdiDir = dirname(survivorPath)
    const files = await handler.list(vdiDir, { prependDir: true })
    const merges = await MergeRemoteDisk.findInterruptedMerges(handler, vdiDir, files, new Map(), new Map())
    let mergeAncestorPath
    for (const { chain } of merges.values()) {
      if (chain?.includes(normalize(survivorPath))) {
        mergeAncestorPath = chain[0]
        break
      }
    }

    /** @type {string[]} */
    const sourcePaths = []
    // a disk left by a finished merge: it holds the newest copy of the block, read it before the ancestor of a
    // merge now running on it
    if (survivorIndex !== diskIndex || mergeAncestorPath === undefined) {
      sourcePaths.push(survivorPath)
    }
    if (mergeAncestorPath !== undefined) {
      sourcePaths.push(mergeAncestorPath)
    }

    const sources = []
    for (const path of sourcePaths) {
      const normalizedPath = normalize(path)
      let source = this.#disks.find(disk => normalize(disk.getPath()) === normalizedPath)
      // the alias of a disk of the chain may have been retargeted since init(): open it again
      if (source === undefined || normalizedPath === normalize(survivorPath)) {
        source = new RemoteVhdDisk({ handler, path })
        // the footer of an ancestor is rewritten at the end of the merge, the block indexes are not needed: the
        // blocks are read by path
        await source.init({ force: true, ignoreBlockIndexes: true })
        this.#openedSources.push(source)
      }
      sources.push(source)
    }
    info('blocks moved by a merge, reading them from the merged disks', { disk: diskPath, sources: sourcePaths })
    return sources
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
