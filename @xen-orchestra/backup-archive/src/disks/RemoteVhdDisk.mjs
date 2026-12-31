// @ts-check

/**
 * @typedef {import('vhd-lib/Vhd/VhdDirectory.js').VhdDirectory} VhdDirectory
 * @typedef {import('vhd-lib/Vhd/VhdFile.js').VhdFile} VhdFile
 * @typedef {import('vhd-lib/_createFooterHeader.js').VhdFooter} VhdFooter
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('vhd-lib/disk-consumer/compressedBlock.mjs').CompressedDiskBlock} CompressedDiskBlock
 * @typedef {import('@xen-orchestra/fs').RemoteHandlerAbstract} RemoteHandlerAbstract
 * @typedef {import('@xen-orchestra/fs').DiskFormat} DiskFormat
 *

 */

import { openVhd, VhdAbstract, VhdDirectory } from 'vhd-lib'
import { RemoteDisk } from './RemoteDisk.mjs'
import { DISK_TYPES } from 'vhd-lib/_constants.js'
import { isVhdAlias, resolveVhdAlias } from 'vhd-lib/aliases.js'
import { stringify } from 'uuid'
import { dirname, join, basename } from 'node:path'
import { createLogger } from '@xen-orchestra/log'
import { MergeRemoteDisk } from './MergeRemoteDisk.mjs'
import { RemoteVhdDiskChain } from './RemoteVhdDiskChain.mjs'
import { isInDir, normalize } from '@xen-orchestra/fs/path'

// @ts-ignore
const { info } = createLogger('remote-disk:vhd')

export class RemoteVhdDisk extends RemoteDisk {
  /**
   * @type {string}
   */
  #path

  /**
   * @type {RemoteHandlerAbstract}
   */
  #handler

  /**
   * @type {VhdFile | VhdDirectory | undefined}
   */
  #vhd

  /**
   * @type {boolean | undefined}
   */
  #isDifferencing

  /**
   * @type {number}
   */
  #blockSize = 2 * 1024 * 1024

  /**
   * @type {() => any}
   */
  #dispose = () => {}

  /**
   * @type {string | undefined}
   */
  #rawBlocksCompression

  /**
   * set in init(): this disk is a VHD directory using #rawBlocksCompression
   * @type {boolean}
   */
  #rawBlocks = false

  /**
   * set in init(): the path #path resolved to (the data of an alias)
   * @type {string | undefined}
   */
  #dataPath

  /**
   * Where the blocks are read once a merge moved them out of the VHD directory opened by init(), see
   * #findMovedBlocksSources()
   * @type {Promise<RemoteVhdDisk[]> | undefined}
   */
  #movedBlocksSources

  /**
   * disks opened by #findMovedBlocksSources(), closed with this one
   * @type {RemoteVhdDisk[]}
   */
  #openedSources = []

  /**
   * @param {Object} params
   * @param {RemoteHandlerAbstract} params.handler
   * @param {string} params.path
   * @param {string} [params.rawBlocksCompression] if this disk is a VHD directory using this compression, its blocks
   *   are read as stored (see CompressedDiskBlock), to be written as is in a VHD directory using the same compression.
   *   Otherwise (plain VHD, other compression), they are read normally
   */
  constructor({ handler, path, rawBlocksCompression }) {
    super()
    // @todo : ensure this is the full path from the root of the remote
    this.#path = path
    this.#handler = handler
    this.#rawBlocksCompression = rawBlocksCompression
  }

  /**
   * @param {Object} [options]
   * @param {boolean} [options.force=false]
   * @param {boolean} [options.ignoreBlockIndexes=false]
   * @returns {Promise<void>}
   */
  async init(options = {}) {
    if (this.#vhd === undefined) {
      try {
        const dataPath = await resolveVhdAlias(this.#handler, this.#path)
        const { value, dispose } = await openVhd(this.#handler, dataPath, {
          checkSecondFooter: !options.force,
        })
        this.#vhd = value
        this.#dataPath = dataPath

        this.#dispose = dispose

        if ((await this.isDirectory()) && !isVhdAlias(this.#path)) {
          this.#vhd = undefined
          throw Object.assign(new Error("Can't init vhd directory without using alias"), { code: 'NOT_SUPPORTED' })
        }
        // the disk may predate a change of the remote configuration: only use its raw blocks if they match
        this.#rawBlocks =
          this.#rawBlocksCompression !== undefined && this.#getCompressionType() === this.#rawBlocksCompression

        if (!options.ignoreBlockIndexes) {
          await this.#vhd.readBlockAllocationTable()
        }
        this.#isDifferencing = value.footer.diskType === DISK_TYPES.DIFFERENCING
      } catch (error) {
        await this.close()
        throw error
      }
    }
  }

  /**
   * Closes the VHD.
   * We replace the dispose function call so the disk can only be closed once.
   *
   * @returns {Promise<void>}
   */
  async close() {
    const dispose = this.#dispose
    this.#dispose = () => Promise.resolve()
    await dispose()
    const openedSources = this.#openedSources
    this.#openedSources = []
    await Promise.all(openedSources.map(source => source.close()))
  }

  /**
   * @returns {number}
   */
  getVirtualSize() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getVirtualSize of a RemoteVhdDisk before init`)
    }
    return this.#vhd.footer.currentSize
  }

  /**
   * @returns {number} size
   */
  getStreamSize() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getStreamSize of a RemoteVhdDisk before init`)
    }

    return this.#vhd.streamSize()
  }

  /**
   * @returns {number}
   */
  getBlockSize() {
    return this.#blockSize
  }

  /**
   * @returns {string}
   */
  getPath() {
    return this.#path
  }

  /**
   * Returns the disk path in an array.
   *
   * @returns {string[]}
   */
  getPaths() {
    return [this.getPath()]
  }

  /**
   * @returns {string}
   */
  getUuid() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getUid of a RemoteVhdDisk before init`)
    }

    return stringify(this.#vhd.footer.uuid)
  }

  /**
   * @returns {string}
   */
  getParentUuid() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getParentUid of a RemoteVhdDisk before init`)
    }

    return stringify(this.#vhd.header.parentUuid)
  }

  /**
   * Returns the parent path
   *
   * @returns {string}
   */
  getParentPath() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getParentPath of a RemoteVhdDisk before init`)
    }

    const parentPath = this.#vhd.header.parentUnicodeName
    return normalize(join(dirname(this.#path), parentPath))
  }

  /**
   * @returns {Promise<boolean>} canMergeConcurently
   */
  async canMergeConcurently() {
    return await this.isDirectory()
  }

  /**
   * Checks if the VHD contains a specific block.
   * @param {number} index
   * @returns {boolean}
   */
  hasBlock(index) {
    if (this.#vhd === undefined) {
      throw new Error(`can't call hasblock of a RemoteVhdDisk before init`)
    }
    return this.#vhd.containsBlock(index)
  }

  /**
   * Gets the indexes of all blocks in the VHD.
   * @returns {Array<number>}
   */
  getBlockIndexes() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getBlockIndexes of a RemoteVhdDisk before init`)
    }
    const indexes = []
    for (let blockIndex = 0; blockIndex < this.#vhd.header.maxTableEntries; blockIndex++) {
      if (this.hasBlock(blockIndex)) {
        indexes.push(blockIndex)
      }
    }
    return indexes
  }

  /**
   * Returns the parent non inizialized instance
   * @returns {RemoteDisk}
   */
  instantiateParent() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call instantiateParent of a RemoteVhdDisk before init`)
    }

    const parentPath = this.#vhd.header.parentUnicodeName
    const fullParentPath = normalize(join(dirname(this.#path), parentPath))

    if (!parentPath) {
      throw new Error(`disk ${this.#path} doesn't have parents`)
    }

    const parent = new RemoteVhdDisk({ handler: this.#handler, path: fullParentPath })
    return parent
  }
  /**
   * Parent of a RemoteVhdDisk is a RemoteVhdDisk
   * @returns {Promise<RemoteVhdDisk>}
   */
  async openParent() {
    return /** @type {Promise<RemoteVhdDisk>} */ (super.openParent())
  }

  /**
   * Writes a full block into this VHD.
   * @param {DiskBlock} diskBlock
   * @return {Promise<number>} blockSize
   */
  async writeBlock(diskBlock) {
    if (this.#vhd === undefined) {
      throw new Error(`can't call readBlock of a RemoteVhdDisk before init`)
    }
    await this.#vhd.writeBlockData(diskBlock.index, diskBlock.data)

    return this.getBlockSize()
  }

  /**
   * Reads a specific block from the VHD.
   * @param {number} index
   * @returns {Promise<DiskBlock | CompressedDiskBlock>} diskBlock
   */
  async readBlock(index) {
    if (this.#vhd === undefined) {
      throw new Error(`can't call readBlock of a RemoteVhdDisk before init`)
    }
    try {
      return await this.#readBlockOf(this.#vhd, index)
    } catch (error) {
      // only the blocks of a VHD directory are moved by a merge
      if (error.code !== 'ENOENT' || !(this.#vhd instanceof VhdDirectory)) {
        throw error
      }
      return await this.#readMovedBlock(index, error)
    }
  }

  /**
   * @param {VhdFile | VhdDirectory} vhd
   * @param {number} index
   * @returns {Promise<DiskBlock | CompressedDiskBlock>} diskBlock
   */
  async #readBlockOf(vhd, index) {
    if (this.#rawBlocks) {
      /** @type {CompressedDiskBlock} */
      const block = {
        index,
        // only a VHD directory has a compression, checked in init()
        data: await /** @type {VhdDirectory} */ (vhd).readCompressedBlock(index),
        compression: /** @type {string} */ (this.#rawBlocksCompression),
      }
      return block
    }
    const { data } = await vhd.readBlock(index)
    return {
      index,
      data,
    }
  }

  /**
   * A merge running while this disk is read moves the blocks of its children (VHD directories) to its ancestor,
   * then removes the children and retargets the alias of the last one to the ancestor: the block allocation table
   * read by init() stays right (the merged disk holds every block this disk had) but a block file is missing.
   *
   * @param {number} index
   * @param {Error} error the ENOENT
   * @returns {Promise<DiskBlock | CompressedDiskBlock>}
   */
  async #readMovedBlock(index, error) {
    if (this.#movedBlocksSources === undefined) {
      this.#movedBlocksSources = this.#findMovedBlocksSources()
      this.#movedBlocksSources.catch(() => {
        this.#movedBlocksSources = undefined
      })
    }

    let lastSourceError
    for (const source of await this.#movedBlocksSources) {
      try {
        // the sources are read as this disk is, without their own fallback
        return await source.#readBlockOf(/** @type {VhdDirectory} */ (source.#vhd), index)
      } catch (sourceError) {
        if (sourceError.code !== 'ENOENT') {
          throw sourceError
        }
        lastSourceError = sourceError
      }
    }
    // the sources may be outdated (a later merge moved the blocks again): look for them again on the next block
    this.#movedBlocksSources = undefined
    if (lastSourceError !== undefined) {
      error.cause = lastSourceError
    }
    throw error
  }

  /**
   * The disks that may hold the blocks moved out of the VHD directory opened by init(), newest copy first:
   *
   * - the disk its alias now points to, if a finished merge retargeted it (this disk was the last of the chain)
   * - the ancestor of a merge now running on this disk, the first entry of the chain in its state file
   *
   * During the cleanup of a merge, the aliases are removed before the state file (the children's first, the
   * ancestor's last): a missing alias is not a source. Empty if this disk was an intermediate of a finished merge:
   * its blocks are in the disk the last one became (see RemoteVhdDiskChain).
   *
   * @returns {Promise<RemoteVhdDisk[]>}
   */
  async #findMovedBlocksSources() {
    const handler = this.#handler
    const path = this.#path

    /** @type {string[]} */
    const sourcePaths = []
    let aliasTarget
    try {
      aliasTarget = await resolveVhdAlias(handler, path)
    } catch (error) {
      // the alias is removed during the cleanup of a merge, then recreated if this disk was the last of its chain
      if (error.code !== 'ENOENT') {
        throw error
      }
    }
    if (aliasTarget !== undefined && aliasTarget !== this.#dataPath) {
      sourcePaths.push(path)
    }

    const vdiDir = dirname(path)
    const files = await handler.list(vdiDir, { prependDir: true })
    const merges = await MergeRemoteDisk.findInterruptedMerges(handler, vdiDir, files, new Map(), new Map())
    const normalizedPath = normalize(path)
    for (const { chain } of merges.values()) {
      // the ancestor of a merge (first entry) keeps its blocks: nothing to look for elsewhere
      if (chain !== undefined && chain.indexOf(normalizedPath) > 0) {
        sourcePaths.push(chain[0])
        break
      }
    }

    const sources = []
    for (const sourcePath of sourcePaths) {
      const source = new RemoteVhdDisk({ handler, path: sourcePath, rawBlocksCompression: this.#rawBlocksCompression })
      // the footer of an ancestor is rewritten at the end of the merge, the block indexes are not needed: the
      // blocks are read by path
      try {
        await source.init({ force: true, ignoreBlockIndexes: true })
      } catch (error) {
        // the ancestor's alias is removed at the end of the cleanup, before the state file: its data is then reached
        // through the retargeted alias of the last child
        if (error.code !== 'ENOENT') {
          throw error
        }
        continue
      }
      this.#openedSources.push(source)
      sources.push(source)
    }
    if (sources.length !== 0) {
      info('blocks moved by a merge, reading them from the merged disks', {
        disk: path,
        sources: sources.map(source => source.#path),
      })
    }
    return sources
  }

  /**
   * Between two VHD directories, a block is moved (renamed) out of the child: the child cannot be read until the merge
   * has completed.
   * @param {RemoteDisk} childDisk
   * @returns {Promise<boolean>} mergeMovesBlocks
   */
  async mergeMovesBlocks(childDisk) {
    return (
      (childDisk instanceof RemoteVhdDisk || childDisk instanceof RemoteVhdDiskChain) &&
      (await this.isDirectory()) &&
      (await childDisk.isDirectory())
    )
  }

  /**
   * Reads a specific block from the child disk to copy/move it to this disk.
   * @param {RemoteDisk} childDisk
   * @param {number} index
   * @param {boolean} isResumingMerge
   * @returns {Promise<number>} blockSize
   */
  async mergeBlock(childDisk, index, isResumingMerge) {
    if (await this.mergeMovesBlocks(childDisk)) {
      // checked by mergeMovesBlocks()
      const childVhd = /** @type {RemoteVhdDisk | RemoteVhdDiskChain} */ (childDisk)
      try {
        await /** @type {VhdDirectory} */ (this.#vhd).moveBlockFrom(index, childVhd.getBlockPath(index))
      } catch (error) {
        // @ts-ignore
        if (error.code === 'ENOENT' && isResumingMerge === true) {
          // when resuming, the blocks moved since the last merge state write are
          // not in the child anymore but it should be ok

          // it will throw an error if block is missing in parent
          // won't detect if the block was already in parent and is broken/missing in child
          const { data } = await this.readBlock(index)
          if (data.length !== this.getBlockSize()) {
            throw error
          } else {
            this.setAllocatedBlocks([index])
          }
        } else {
          throw error
        }
      }

      return this.getBlockSize()
    } else {
      return this.writeBlock(await childDisk.readBlock(index))
    }
  }

  /**
   * Gets a specific block path from the VHD directory.
   * @param {number} index
   * @returns {string} blockPath
   */
  getBlockPath(index) {
    if (this.#vhd === undefined) {
      throw new Error(`can't call readBlock of a RemoteVhdDisk before init`)
    }

    if (this.#vhd instanceof VhdDirectory) {
      return this.#vhd.getFullBlockPath(index)
    } else {
      throw new Error(`can't call getBlockPath of non directory VHD`)
    }
  }

  /**
   * Manually set the disk allocated blocks.
   * @param {Array<number>} blockIds
   * @returns {Promise<void>}
   */
  async setAllocatedBlocks(blockIds) {
    if (this.#vhd instanceof VhdDirectory) {
      this.#vhd.setAllocatedBlocks(blockIds)
    }
  }

  /**
   * Ensure that the disk can handle at least the new block count.
   * @param {number} blockCount
   * @returns {Promise<void>}
   */
  async resize(blockCount) {
    if (this.#vhd === undefined) {
      throw new Error(`can't call resize of a RemoteVhdDisk before init`)
    }

    // Checks that the BAT is at least as big as the provided block count, if not, increases it and shift the blocks position
    await this.#vhd.ensureBatSize(blockCount)
  }

  /**
   * Write the disk size to its size.json metadata file, if it is known.
   * Does nothing to a VHD file
   *
   * @returns  {Promise<void>}
   */
  async saveSizeOnDisk() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call saveSizeOnDisk of a RemoteVhdDisk before init`)
    }

    if (this.#vhd instanceof VhdDirectory) {
      await this.#vhd.saveSize()
    }
  }

  /**
   * Returns the space used by the data and undefined if unknown
   *
   * @returns  {Promise<number|undefined>}
   */
  async readSizeOnDisk() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call readSizeOnDisk of a RemoteVhdDisk before init`)
    }

    if (this.#vhd instanceof VhdDirectory) {
      return this.#vhd.readSizeOnDisk()
    } else {
      return this.#handler.getSizeOnDisk(await resolveVhdAlias(this.#handler, this.#path))
    }
  }

  /**
   * Writes Block Allocation Table
   * @param {RemoteDisk} childDisk
   * @returns {Promise<void>}
   */
  async flushMetadata(childDisk) {
    if (this.#vhd === undefined) {
      throw new Error(`can't call flushMetadata of a RemoteVhdDisk before init`)
    }

    await this.#vhd.writeBlockAllocationTable()
  }

  /**
   * @returns {VhdFooter}
   */
  getMetadata() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call getMetadata of a RemoteVhdDisk before init`)
    }

    return this.#vhd.footer
  }

  /**
   * @param {RemoteDisk} childDisk
   * @returns {Promise<void>}
   */
  async mergeMetadata(childDisk) {
    const childDiskMetadata = childDisk.getMetadata()

    if (this.#vhd === undefined) {
      throw new Error(`can't call mergeMetadata of a RemoteVhdDisk before init`)
    }

    // @ts-ignore
    this.#vhd.footer.currentSize = childDiskMetadata.currentSize
    // @ts-ignore
    this.#vhd.footer.diskGeometry = { ...childDiskMetadata.diskGeometry }
    // @ts-ignore
    this.#vhd.footer.originalSize = childDiskMetadata.originalSize
    // @ts-ignore
    this.#vhd.footer.timestamp = childDiskMetadata.timestamp
    // @ts-ignore
    this.#vhd.footer.uuid = childDiskMetadata.uuid

    await this.#vhd.writeFooter()
  }

  /**
   * Checks if the VHD is a differencing disk.
   * @returns {boolean}
   */
  isDifferencing() {
    if (this.#isDifferencing === undefined) {
      throw new Error(`can't call isDifferencing of a RemoteVhdDisk before init`)
    }
    return this.#isDifferencing
  }

  /**
   * Returns the compression codec id. Only meaningful for VHD directories;
   * undefined for plain VHDs.
   * @returns {string | undefined}
   */
  #getCompressionType() {
    if (this.#vhd === undefined) {
      throw new Error(`can't check compressionType of a RemoteVhdDisk before init`)
    }
    return this.#vhd instanceof VhdDirectory ? this.#vhd.compressionType : undefined
  }

  /**
   * Adds VHD-specific compatibility checks on top of the uuid check: the storage
   * sub-format (VHD directory vs plain) and, for directories, the compression codec
   * must match what this remote would write for a new disk.
   * @param {string} parentUuid
   * @param {{ diskFormat: DiskFormat }} options format of the disks written to the remote
   * @returns {Promise<boolean>}
   */
  async isMergeableParent(parentUuid, { diskFormat }) {
    if (!(await super.isMergeableParent(parentUuid, { diskFormat }))) {
      return false
    }
    const compressionType = this.#handler.getConfig('compressionType') ?? 'brotli'
    const isDirectory = await this.isDirectory()
    return isDirectory
      ? diskFormat === 'vhdDirectory' && this.#getCompressionType() === compressionType
      : diskFormat === 'vhd'
  }

  /**
   * Rename alias/disk
   *
   * A plain VHD file renamed to an alias is moved to the `data` directory next to the alias, which then points to it.
   * @param {string} newPath
   */
  async rename(newPath) {
    if (isVhdAlias(newPath)) {
      if (isVhdAlias(this.#path)) {
        const dataPath = await resolveVhdAlias(this.#handler, this.#path)

        await this.#handler.unlink(newPath)
        await VhdAbstract.createAlias(this.#handler, newPath, dataPath)
        await this.#handler.unlink(this.#path)
      } else {
        // the file is the data itself: keep it, under `data` to be claimed by the alias
        //
        // if interrupted before the alias is created, the data stays in `data` without any alias, like when
        // interrupted after `newPath` has been removed in the other case
        const dataPath = join(dirname(newPath), 'data', basename(this.#path))
        await this.#handler.rename(this.#path, dataPath)

        await this.#handler.unlink(newPath)
        await VhdAbstract.createAlias(this.#handler, newPath, dataPath)
      }

      this.#path = newPath
    } else {
      try {
        await this.#handler.unlink(newPath)
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && err.code === 'EISDIR') {
          await this.#handler.rmtree(newPath).catch(() => {})
        }
      }

      await this.#handler.rename(this.#path, newPath)

      this.#path = newPath
    }
  }

  /**
   * Deletes disk
   * @param {Object} options
   */
  async unlink({ force = false } = {}) {
    if (this.#vhd === undefined) {
      if (force) {
        let resolved = this.#path
        try {
          resolved = await resolveVhdAlias(this.#handler, this.#path)
        } catch (err) {
          // broken vhd directory must be unlinkable
          if (err.code !== 'EISDIR') {
            throw err
          }
          // warn('Deleting directly a VhdDirectory', { this.#path, err })
        }
        try {
          await this.#handler.unlink(resolved)
        } catch (err) {
          if (err.code === 'EISDIR') {
            await this.#handler.rmtree(resolved)
          } else {
            throw err
          }
        }

        // also delete the alias file
        if (this.#path !== resolved) {
          await this.#handler.unlink(this.#path)
        }
      } else {
        throw new Error(`can't call unlink of a RemoteVhdDisk before init`)
      }
    } else {
      await this.close()

      if (isVhdAlias(this.#path)) {
        try {
          await this.#handler.unlink(await resolveVhdAlias(this.#handler, this.#path))
        } catch (err) {
          if (err && typeof err === 'object' && 'code' in err && err.code === 'EISDIR') {
            await this.#handler.rmtree(await resolveVhdAlias(this.#handler, this.#path)).catch(() => {})
          }
        }
      }

      try {
        await this.#handler.unlink(this.#path)
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && err.code === 'EISDIR') {
          await this.#handler.rmtree(this.#path).catch(() => {})
        }
      }
    }
  }

  /**
   * Check if the disk is a VHD directory.
   * @returns {Promise<boolean>}
   */
  async isDirectory() {
    if (this.#vhd === undefined) {
      throw new Error(`can't call isDirectory of a RemoteVhdDisk before init`)
    }

    return this.#vhd instanceof VhdDirectory
  }

  /**
   * Returns all file paths within dir that this disk claims.
   * For a plain VHD or VHD directory: [path]
   * For a VHD alias: [aliasPath, resolvedDataPath]
   * If the alias target cannot be resolved, only the alias path is returned.
   *
   * @param {string} dir
   * @returns {Promise<string[]>}
   */
  async listAssociatedFiles(dir) {
    const files = []
    if (isInDir(this.#path, dir)) {
      files.push(this.#path)
    }

    if (isVhdAlias(this.#path)) {
      try {
        const resolved = await resolveVhdAlias(this.#handler, this.#path)
        if (isInDir(resolved, dir)) {
          files.push(resolved)
        }
      } catch {
        // broken alias, no data file to claim
      }
    }

    return files
  }

  /**
   * Checks the integrity of this disk's alias reference.
   * Only meaningful for alias files (.alias.vhd); no-op for plain VHDs.
   * Returns the resolved target path when the alias is valid, undefined otherwise.
   *
   * @param {Object} [opts]
   * @param {boolean} [opts.remove]
   * @param {Function} [opts.logWarn]
   * @param {Function} [opts.logInfo]
   * @returns {Promise<string | undefined>}
   */
  async clean({ remove = false, logWarn = () => {}, logInfo = () => {} } = {}) {
    if (!isVhdAlias(this.#path)) {
      return undefined
    }

    let target
    try {
      target = await resolveVhdAlias(this.#handler, this.#path)
    } catch (err) {
      if (err.code === 'ENOENT') {
        logWarn('missing target of alias', { alias: this.#path })
        if (remove) {
          logInfo('removing alias with missing target', { alias: this.#path })
          await this.#handler.unlink(this.#path)
        }
        return undefined
      }
      if (err.code === 'EISDIR') {
        logWarn('alias is a vhd directory', { alias: this.#path })
        if (remove) {
          logInfo('removing vhd directory named as alias', { alias: this.#path })
          await VhdAbstract.unlink(this.#handler, this.#path)
        }
        return undefined
      }
      logWarn('unhandled error while checking alias', { alias: this.#path, err })
      return undefined
    }

    if (target === '') {
      logWarn('empty target for alias', { alias: this.#path })
      if (remove) {
        logInfo('removing alias with empty target', { alias: this.#path })
        await this.#handler.unlink(this.#path)
      }
      return undefined
    }

    if (!isVhdAlias(target) && !target.endsWith('.vhd')) {
      logWarn('alias references non VHD target', { alias: this.#path, target })
      if (remove) {
        logInfo('removing alias and non VHD target', { alias: this.#path, target })
        await this.#handler.unlink(target)
        await this.#handler.unlink(this.#path)
      }
      return undefined
    }

    try {
      const { dispose } = await openVhd(this.#handler, target)
      try {
        await dispose()
      } catch (_) {
        // errors during dispose should not trigger deletion
      }
      return target
    } catch (error) {
      logWarn('missing or broken alias target', { alias: this.#path, target, error })
      if (remove) {
        try {
          await VhdAbstract.unlink(this.#handler, this.#path)
        } catch (/** @type {any} */ err) {
          if (err.code !== 'ENOENT') {
            logWarn('error deleting broken alias', { alias: this.#path, target, err })
          }
        }
      }
      return undefined
    }
  }
}
